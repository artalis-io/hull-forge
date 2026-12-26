// SPDX-License-Identifier: AGPL-3.0-or-later
import { Agent, Queues } from "../lib/agent/engine.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";
import { Dispatcher, read } from "../lib/tools/dispatch.ts";
import { Policy, fixture } from "../lib/policy/read.ts";
import type { Approve } from "../lib/policy/read.ts";
import { MockBackend } from "../lib/execution/backend.ts";
import { Scripted, playback, reply, catalog } from "../lib/providers/mock.ts";
import type { Script } from "../lib/providers/mock.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import type { Frame, SessionEvent } from "../lib/protocol/types.ts";
import { admission, decode, chatBody } from "../lib/providers/gateway.ts";

const args = JSON.stringify({ path: fixture });
const allow: Approve = async () => ({ scope: "once", expiresAt: 50 });
const transport: Frame = { kind: "failure", category: "transport", code: "empty_reply", retryable: true };
function call(id = "a", name = "read", input = args, index = 0): Frame {
    return { kind: "delta", calls: [{ index, id, name, args: input }] };
}
function tools(...frames: Frame[]): Frame[] {
    return [...frames, { kind: "finish", reason: "tool_calls" }, { kind: "done" }];
}
function setup(scripts: Script[], options: {
    limits?: { calls: number, rounds: number, autoOutput: boolean }, output?: number,
    remainingRequests?: () => number,
    approve?: Approve, backend?: MockBackend, on?: (e: SessionEvent) => void,
    registry?: typeof read[], models?: typeof catalog, now?: () => number
} = {}) {
    const now = options.now ?? (() => 10);
    const stop = new Stop();
    const journal = new MemoryJournal("test", now, options.on);
    const backend = options.backend ?? new MockBackend();
    const policy = new Policy(now, options.approve);
    const provider = new Scripted(scripts, options.models);
    const delays: number[] = [];
    const agent = new Agent({ journal, provider, remainingRequests: options.remainingRequests, limits: options.limits, maxOutput: options.output, dispatch: new Dispatcher(backend, policy, options.registry),
        sleep: async ms => { delays.push(ms); } });
    const run = () => agent.run("start", "scripted", stop);
    const operations = () => journal.history().filter(e => e.type === "operation");
    return { run, stop, journal, operations, backend, policy, provider, agent, delays };
}

test("development accepts long fragmented reasoning inside the negotiated output allowance", async () => {
    const frames: Frame[] = Array.from({ length: 3000 }, () => ({ kind: "delta", reasoning: "private" }));
    const r = setup([[...frames, ...reply("answer")]], {
        limits: { calls: 64, rounds: 48, autoOutput: false }, output: 4096,
        models: { models: [{ ...catalog.models[0], max_completion_tokens: 4096 }], limits: {} }
    });
    test.eq(await r.run(), "completed");
    test.ok(!JSON.stringify(r.journal.history()).includes("private"));
});

test("psi control_queues_default_one_at_a_time", () => {
    const q = new Queues();
    q.add("steering", "first");
    q.add("steering", "second");
    const a = q.drain("steering"), n = q.pending, b = q.drain("steering");
    test.eq([a.length, a[0], n, b.length, b[0], q.pending].join("|"), "1|first|1|1|second|0");
});

test("psi provider_loop_queued_steering_continues", async () => {
    const r = setup([() => {
        r.agent.queue.add("steering", "steer now");
        return playback(reply("reply 1"));
    }, reply("reply 2")]);
    const ok = await r.run() === "completed";
    const requests = r.provider.requests;
    const users = requests[1].messages.filter(m => m.role === "user").map(m => m.content);
    test.eq([ok, requests.length, r.agent.queue.pending, users.join(",")].join("|"), "true|2|0|start,steer now");
});

test("psi provider_loop_retries_empty_transport", async () => {
    const r = setup([[transport], reply("reply 2")]);
    const ok = await r.run() === "completed";
    const event = r.journal.history().filter(e => e.type === "message").at(-1);
    test.eq([ok, r.provider.requests.length, event?.message.content].join("|"), "true|2|reply 2");
    test.eq(r.delays.join(), "1000");
    test.eq(JSON.stringify(r.provider.requests[0]), JSON.stringify(r.provider.requests[1]));
});

test("psi provider_loop_does_not_retry_partial_transport", async () => {
    const r = setup([[{ kind: "delta", text: "partial" }, transport]]);
    test.eq(await r.run(), "failed");
    test.eq(r.provider.requests.length, 1);
    test.eq(r.journal.history().filter(e => e.type === "text").length, 1);
    test.eq(r.journal.history().filter(e => e.type === "message").length, 1);
    test.eq(r.backend.starts.length, 0);
});

test("psi provider_loop_concurrent_tool_results", async () => {
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const backend = new MockBackend(async (_, id) => {
        if (id.endsWith("/2")) release();
        else await gate;
        return { ok: true, text: id.slice(-1), bytes: 1 };
    });
    const r = setup([tools(call(), call("b", "read", args, 1), call("c", "read", args, 2)), reply("done")],
        { approve: allow, backend });
    test.eq(await r.run(), "completed");
    test.eq(backend.starts.length, 3);
    const observed = r.operations().filter(o => o.phase === "completed");
    test.eq(observed[0].callId, "c");
    test.eq(observed.length, 3);
    test.eq(r.provider.requests[1].messages.filter(m => m.role === "tool").map(m => m.callId + m.content).join(), "a0,b1,c2");
    r.journal.history();
    test.eq(backend.starts.length, 3);
});

test("sequential barrier, terminate and follow-up priority", async () => {
    const barrier = { ...read, sequential: true, terminate: true };
    const r = setup([tools(call(), call("b", "read", args, 1)), reply("steered"), reply("followed")],
        { approve: allow, registry: [barrier], on: e => {
            if (e.type === "operation" && e.callId === "a" && e.phase === "started") {
                r.agent.queue.add("follow", "later");
                r.agent.queue.add("steering", "first");
            }
        } });
    test.eq(await r.run(), "completed");
    test.eq(r.provider.requests.map(x => x.messages.at(-1)?.content).join(), "start,first,later");
    test.eq(r.operations().map(o => o.phase).join(), "proposed,approval_requested,authorized,started,completed,proposed,approval_requested,authorized,started,completed");
    const terminal = setup([tools(call())], { approve: allow, registry: [barrier] });
    test.eq(await terminal.run(), "completed");
    test.eq(terminal.provider.requests.length, 1);
});

for (const why of ["deny", "reject", "expired", "revoked"]) {
    test("authority " + why + " without execution", async () => {
        const r = setup([tools(call()), reply("done")], {
            approve: async () => {
                if (why === "deny" || why === "reject") return why;
                return { scope: "once", expiresAt: why === "expired" ? 10 : 50 };
            },
            on: e => { if (why === "revoked" && e.type === "operation" && e.phase === "authorized") r.policy.revoke(); }
        });
        test.eq(await r.run(), "completed");
        test.eq(r.backend.starts.length, 0);
        test.eq(r.operations().at(-1)?.reason, why);
        test.eq(r.provider.requests[1].messages.at(-1)?.content, why);
    });
}

test("session grant binds to session, expires, and cannot be replayed after revocation", async () => {
    let count = 0, clock = 1;
    const r = setup([tools(call()), tools(call("b")), reply("done"), tools(call("c")), reply("done"),
        tools(call("d")), reply("done")], { now: () => clock, approve: async () => {
            count++;
            return count === 1 ? { scope: "session", expiresAt: 3 } : "deny";
        } });
    await r.run();
    test.eq(count, 1);
    test.eq(r.backend.starts.length, 2);
    clock = 4;
    await r.run();
    test.eq(r.operations().at(-1)?.reason, "expired");
    r.policy.revoke();
    await r.run();
    test.eq(count, 2);
    test.eq(r.backend.starts.length, 2);
});

test("provider cannot add tools, paths or argument fields", async () => {
    for (const f of [call("a", "bash"), call("a", "read", "{}"), call("a", "read", '{"path":"../other"}'),
        call("a", "read", '{"path":"fixtures/read.txt","extra":true}'), call("a", "read", "{"),
        call("a", "read", '{"path":"x","path":"fixtures/read.txt"}')]) {
        const r = setup([tools(f), reply("done")], { approve: allow });
        test.eq(await r.run(), "completed");
        test.eq(r.operations().map(o => o.phase).join(), "proposed,denied");
        test.eq(r.backend.starts.length, 0);
    }
    let rejected = false;
    try { setup([], { registry: [read, read] }); } catch { rejected = true; }
    test.ok(rejected);
});

test("default denial and single-use grant", async () => {
    const r = setup([tools(call()), reply("done")]);
    await r.run();
    test.eq(r.backend.starts.length, 0);
    const p = new Policy(() => 1, allow);
    const g = await p.authorize({ operationId: "op", sessionId: "s", backend: "mock", path: fixture,
        kind: "read", maxBytes: 4096 }, r.stop);
    if (typeof g === "string") throw Error(g);
    test.eq(g.consume(), undefined);
    test.eq(g.consume(), "already_used");
});

test("cancel before turn, waiting for approval, and during unresponsive backend", async () => {
    const before = setup([tools(call())], { approve: allow });
    before.stop.cancel();
    test.eq(await before.run(), "cancelled");
    test.eq(before.provider.requests.length, 0);
    const pending = setup([tools(call())], { approve: async () => {
        pending.stop.cancel();
        return new Promise<never>(() => {});
    } });
    test.eq(await pending.run(), "cancelled");
    test.eq(pending.backend.starts.length, 0);
    test.eq(pending.operations().at(-1)?.uncertain, false);
    const during = setup([tools(call())], { approve: allow, backend: new MockBackend(async () => {
        during.stop.cancel();
        return new Promise<never>(() => {});
    }) });
    test.eq(await during.run(), "cancelled");
    test.eq(during.operations().at(-1)?.phase, "interrupted");
    test.eq(during.operations().at(-1)?.uncertain, true);
    test.eq(during.backend.starts.length, 1);
    test.eq(during.provider.requests.length, 1);
});

test("cancel closes a stalled stream and prevents retry during backoff", async () => {
    let closed = 0;
    const r = setup([(_, stop) => ({
        async next() {
            r.stop.cancel();
            test.ok(stop.cancelled);
            return new Promise<never>(() => {});
        },
        close() { closed++; }
    })]);
    test.eq(await r.run(), "cancelled");
    test.eq(closed, 1);
    const b = setup([[transport]], { on: e => {
        if (e.type === "state" && e.state === "backoff") b.stop.cancel();
    } });
    test.eq(await b.run(), "cancelled");
    test.eq(b.provider.requests.length, 1);
});

test("indeterminate backend outcome stops continuation, explicit failure feeds model", async () => {
    const r = setup([tools(call())], { approve: allow, backend: new MockBackend(async () => { throw Error("lost"); }) });
    test.eq(await r.run(), "failed");
    test.eq(r.operations().at(-1)?.uncertain, true);
    test.eq(r.provider.requests.length, 1);
    const known = setup([tools(call()), reply("done")], { approve: allow,
        backend: new MockBackend(async () => ({ ok: false, code: "missing" })) });
    test.eq(await known.run(), "completed");
    test.eq(known.operations().at(-1)?.phase, "failed");
    test.eq(known.provider.requests[1].messages.at(-1)?.content, "missing");
});

test("fragmented gateway tool deltas retain usage and call identity", async () => {
    const chunks = [
        { id: "c", model: "scripted", choices: [{ delta: { role: "assistant", reasoning_content: "private" } }] },
        { choices: [{ delta: { content: "Hi 🐬", tool_calls: [
            { index: 0, id: "a", type: "function", function: { name: "read", arguments: args.slice(0, 7) } }
        ] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(7) } }] },
            finish_reason: "tool_calls" }] },
        { choices: [], usage: { prompt_tokens: 31, completion_tokens: 4, total_tokens: 35 } }
    ];
    const frames = [...chunks.flatMap(c => decode(JSON.stringify(c))), ...decode("[DONE]")];
    const r = setup([frames, reply("done")], { approve: allow });
    test.eq(await r.run(), "completed");
    const facts = r.journal.history();
    test.eq(facts.filter(e => e.type === "usage")[0].usage.total_tokens, 35);
    test.eq(facts.filter(e => e.type === "text")[0].delta, "Hi 🐬");
    test.ok(!JSON.stringify(facts).includes("private"));
    test.eq(r.backend.starts.length, 1);
    test.eq(r.provider.requests[1].messages.at(-1)?.content, "ok");
});

test("incomplete and malformed streams never dispatch", async () => {
    const cases: Frame[][] = [
        [call()], [call(), { kind: "done" }], [call(), transport],
        [call(), { kind: "finish", reason: "length" }, { kind: "done" }],
        tools(call(), call("a", "read", args, 1)), tools(call(), call("other")),
        tools(call("a", "read", args, 1)), tools(call("", "read")), tools(call("a", "")),
        tools(call("a", "read", args, -1)), tools(call("a", "read", args, 8)),
        tools(call(), { kind: "finish", reason: "tool_calls" }),
        tools(call(), { kind: "usage", usage: { prompt_tokens: -1 } }),
        tools(call(), { kind: "usage", usage: { completion_tokens: 513 } }),
        tools(call(), { kind: "delta", text: 1 } as unknown as Frame),
        tools(call(), ...decode('{"error":{"code":"upstream_error"}}')),
        tools(call(), { kind: "unknown" } as unknown as Frame)
    ];
    for (const frames of cases) {
        const r = setup([frames, reply("wrong")], { approve: allow });
        test.eq(await r.run(), "failed", JSON.stringify(frames));
        test.eq(r.backend.starts.length, 0);
        test.eq(r.provider.requests.length, 1);
    }
    for (const data of ["{", "null", '{"choices":[1]}', '{"choices":[{"delta":{"content":42}}]}']) {
        let rejected = false;
        try { decode(data); } catch { rejected = true; }
        test.ok(rejected);
    }
});

test("duplicate ID on later request cannot repeat a read", async () => {
    const r = setup([tools(call()), tools(call())], { approve: allow });
    test.eq(await r.run(), "failed");
    test.eq(r.backend.starts.length, 1);
});

test("admission and transport retries are bounded, quota and uncertain work stop", async () => {
    const r = setup([[admission(429, "queue_full", 4000)], [transport], [transport], reply("wrong")]);
    test.eq(await r.run(), "failed");
    test.eq(r.delays.join(), "4000,2000");
    test.eq(r.provider.requests.length, 3);
    for (const frame of [admission(429, "quota_exceeded"), admission(502, "upstream_error"),
        admission(429, "queue_timeout", 70000)]) {
        const b = setup([[frame], reply("wrong")]);
        test.eq(await b.run(), "failed");
        test.eq(b.provider.requests.length, 1);
    }
});

test("context and tool capabilities fail closed, request output uses smaller key ceiling", async () => {
    for (const context_length of [0, 120, undefined]) {
        const r = setup([reply("wrong")], { models: { models: [{ ...catalog.models[0], context_length }], limits: {} } });
        test.eq(await r.run(), "failed");
        test.eq(r.provider.requests.length, 0);
    }
    const r = setup([tools(call())], { models: {
        models: [{ ...catalog.models[0], tools: "unknown" }], limits: { max_tokens: 32 }
    }, approve: allow });
    test.eq(await r.run(), "failed");
    test.eq(r.provider.requests[0].maxTokens, 32);
    test.eq(r.provider.requests[0].tools.length, 0);
    test.eq(r.backend.starts.length, 0);
});

test("frame, response, argument, call and round ceilings", async () => {
    for (const frames of [
        Array<Frame>(2048).fill({ kind: "delta" }), reply("x".repeat(131073)),
        tools(call("a", "read", "x".repeat(4097)))
    ]) {
        const r = setup([frames], { approve: allow });
        test.eq(await r.run(), "failed");
        test.eq(r.backend.starts.length, 0);
    }
    const r = setup(Array.from({ length: 9 }, (_, i) => tools(call("read-" + i))), { approve: allow });
    test.eq(await r.run(), "failed");
    test.eq(r.backend.starts.length, 8);
    const queued = setup(Array.from({ length: 13 }, () => reply("text")));
    for (let i = 0; i < 13; i++) queued.agent.queue.add("follow", "next");
    test.eq(await queued.run(), "failed");
    test.eq(queued.provider.requests.length, 12);
});

test("journal is detached from observers and provider request mutations", async () => {
    const r = setup([request => {
        request.messages[0].content = "changed";
        return playback(tools(call()));
    }, reply("done")], { approve: allow, on: e => { if (e.type === "message") e.message.content = "changed"; } });
    test.eq(await r.run(), "completed");
    test.eq(r.provider.requests[1].messages[0].content, "start");
    const events = r.journal.history();
    events[0].sequence = 123;
    test.ok(r.journal.history().every((e, i) => e.sequence === i + 1));
    test.ok(!JSON.stringify(r.journal.history()).includes("changed"));
    test.eq(events.filter(e => e.type === "state").map(e => e.state).join(),
        "preparing,streaming,dispatching,preparing,streaming,completed");
});

test("real CLI fixture approval and denial", () => {
    for (const approved of [true, false]) {
        const run = test.runMain(approved ? ["--approve-read"] : []);
        test.eq(run.code, 0, run.stderr);
        const events: SessionEvent[] = run.stdout.trim().split("\n").map(line => JSON.parse(line));
        const ops = events.filter(e => e.type === "operation");
        test.eq(ops.map(e => e.phase).join(), approved ?
            "proposed,approval_requested,authorized,started,completed" : "proposed,approval_requested,denied");
        test.eq(run.stdout.includes("Observed: Hull Forge fixture: copper lantern"), approved);
        test.eq(events.filter(e => e.type === "state" && e.state === "completed").length, 2);
    }
});

test("gateway Chat Completions canonical history and measured context tail", async () => {
    const r = setup([[call(), { kind: "finish", reason: "tool_calls" },
        { kind: "usage", usage: { prompt_tokens: 1100, completion_tokens: 20 } }, { kind: "done" }],
        reply("final")], { approve: allow });
    test.eq(await r.run(), "completed");
    const body = chatBody(r.provider.requests[1]);
    test.eq(body.stream_options.include_usage, true);
    test.eq(body.messages[1].tool_calls?.[0].function.arguments, args);
    test.eq(body.messages[2].tool_call_id, "a");
    test.eq(body.messages[2].content, "ok");
    test.eq(body.tools?.[0].function.name, "read");
    test.ok(r.journal.history().filter(e => e.type === "request")[1].estimatedInput > 1120);
});

test("expiry rechecked after approval and before execution", async () => {
    let now = 1;
    const r = setup([tools(call()), reply("done")], { approve: allow, now: () => now,
        on: e => { if (e.type === "operation" && e.phase === "authorized") now = 50; } });
    test.eq(await r.run(), "completed");
    test.eq(r.operations().at(-1)?.reason, "expired");
    test.eq(r.backend.starts.length, 0);
});

test("denied tool never starts and does not suppress other calls in a batch", async () => {
    const r = setup([tools(call("bad", "lua"), call("good", "read", args, 1)), reply("done")],
        { approve: allow });
    test.eq(await r.run(), "completed");
    test.eq(r.backend.starts.length, 1);
    test.eq(r.provider.requests[1].messages.filter(m => m.role === "tool").map(m => m.content).join(), "unavailable,ok");
});
test("malformed call indices do not masquerade as budget exhaustion", async () => {
    for (const index of [-1, 0.5, 8, 999]) {
        const s = setup([tools(call("bad", "read", args, index))]);
        test.eq(await s.run(), "failed");
        const end = s.journal.history().at(-1);
        test.ok(end?.type === "state" && end.code === "invalid_call_index");
        test.eq(s.backend.starts.length, 0);
    }
});

test("development can exceed eight reads and reserves a tool-free final response", async () => {
    const scripts = Array.from({ length: 10 }, (_, i) => tools(call("read-" + i)));
    const r = setup([...scripts, reply("supported by observations")], {
        approve: allow, limits: { calls: 10, rounds: 48, autoOutput: false }
    });
    test.eq(await r.run(), "completed");
    test.eq(r.backend.starts.length, 10);
    test.eq(r.provider.requests.length, 11);
    test.eq(r.provider.requests[10].tools.length, 0);
    test.ok(r.provider.requests[10].messages.at(-1)?.content.includes("existing evidence"));
    test.ok(!r.journal.history().some(e => e.type === "message" && e.message.content.includes("existing evidence")));
});

test("final round removes tools before exhaustion and rejects further calls", async () => {
    const limits = { calls: 64, rounds: 2, autoOutput: false };
    const r = setup([tools(call()), tools(call("again"))], { approve: allow, limits });
    test.eq(await r.run(), "failed");
    test.eq(r.backend.starts.length, 1);
    test.eq(r.provider.requests[1].tools.length, 0);
    const ok = setup([tools(call()), reply("result")], { approve: allow, limits });
    test.eq(await ok.run(), "completed");
    test.eq(ok.provider.requests[1].tools.length, 0);
});

test("oversized tool batches never dispatch a partial prefix", async () => {
    const r = setup([tools(call(), call("b", "read", args, 1)), reply("need more evidence")], {
        approve: allow, limits: { calls: 1, rounds: 3, autoOutput: false }
    });
    test.eq(await r.run(), "completed");
    test.eq(r.backend.starts.length, 0);
    test.eq(r.provider.requests[1].tools.length, 0);
});

test("discovered window and key caps independently bound the development output", async () => {
    for (const [window, key, expected] of [[2048, 4096, 512], [65536, 2000, 2000], [65536, 8192, 4096]]) {
        const r = setup([reply("answer")], {
            limits: { calls: 64, rounds: 48, autoOutput: true }, output: 4096,
            models: { models: [{ id: "scripted", tools: "yes", context_length: 131072, model_context: window,
                max_completion_tokens: 8192 }], limits: { max_tokens: key } }
        });
        test.eq(await r.run(), "completed");
        test.eq(r.provider.requests[0].maxTokens, expected);
    }
});

test("safe retry rechecks request allowance before advertising tools", async () => {
    let left = 2;
    const r = setup([[transport], reply("incomplete")], {
        limits: { calls: 8, rounds: 4, autoOutput: false },
        remainingRequests: () => left,
        on: e => { if (e.type === "request") left--; }
    });
    test.eq(await r.run(), "completed");
    test.eq(left, 0);
    test.ok(r.provider.requests[0].tools.length > 0);
    test.eq(r.provider.requests[1].tools.length, 0);
    test.eq(r.delays.length, 1);
    const empty = setup([], { remainingRequests: () => 0 });
    test.eq(await empty.run(), "failed");
    test.eq(empty.provider.requests.length, 0);
});

test("development drains refused batches for usage without dispatch or credit for a truncated stream", async () => {
    const limits = { calls: 1, rounds: 3, autoOutput: false };
    const batch = tools(call(), call("b", "read", args, 1), call("c", "read", args, 2));
    batch.splice(-1, 0, { kind: "usage", usage: { prompt_tokens: 70, completion_tokens: 33 } });
    const r = setup([batch, reply("incomplete")], { approve: allow, limits });
    test.eq(await r.run(), "completed");
    test.ok(r.journal.history().some(e => e.type === "usage" && e.usage.completion_tokens === 33));
    test.eq(r.backend.starts.length, 0);
    for (const faulty of [batch.slice(0, 3), tools(call(), call("c", "read", args, 2))]) {
        const bad = setup([faulty], { approve: allow, limits });
        test.eq(await bad.run(), "failed");
        test.eq(bad.backend.starts.length, 0);
        test.eq(bad.provider.requests.length, 1);
    }
});
