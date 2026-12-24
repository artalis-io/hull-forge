// SPDX-License-Identifier: AGPL-3.0-or-later
import { Agent } from "../lib/agent/engine.ts";
import { cutPoint } from "../lib/context/compact.ts";
import { MockBackend } from "../lib/execution/backend.ts";
import { printable } from "../lib/interactive.ts";
import { Policy } from "../lib/policy/read.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import type { Frame, Message } from "../lib/protocol/types.ts";
import { admission } from "../lib/providers/gateway.ts";
import { Scripted, playback, reply } from "../lib/providers/mock.ts";
import type { Script } from "../lib/providers/mock.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";
import { recover } from "../lib/sessions/recovery.ts";
import { Dispatcher } from "../lib/tools/dispatch.ts";

const overflow = admission(400, "prompt_too_long");
const read: Frame[] = [
    { kind: "delta", calls: [{ index: 0, id: "r", name: "read", args: '{"path":"fixtures/read.txt"}' }] },
    { kind: "finish", reason: "tool_calls" }, { kind: "done" }
];
function setup(scripts: Script[], ceiling = 8192, autoCompact = true, requests = Infinity) {
    const journal = new MemoryJournal("compaction", () => 1);
    const provider = new Scripted(scripts);
    const backend = new MockBackend();
    const dispatch = new Dispatcher(backend, new Policy(() => 1, async () => ({ scope: "once", expiresAt: 50 })));
    const agent = new Agent({ provider, journal, dispatch, autoCompact, maxOutput: 128,
        remainingRequests: () => requests - provider.requests.length,
        maxContext: ceiling, sleep: async () => {} });
    return { journal, provider, agent, backend, run: (s: string) => agent.run(s, "scripted") };
}

test("overflow recovery preserves the last inference for a tool-free answer", async () => {
    const r = setup([reply("previous"), [overflow], reply("brief"), reply("recovered")], 8192, true, 4);
    await r.run("a".repeat(500));
    test.eq(await r.run("next"), "completed");
    test.eq(r.provider.requests.length, 4);
    test.eq(r.provider.requests[3].tools.length, 0);
    test.ok(r.provider.requests[3].messages.at(-1)?.content.includes("existing evidence"));

    const short = setup([reply("previous"), [overflow]], 8192, true, 3);
    await short.run("a".repeat(500));
    test.eq(await short.run("next"), "failed");
    test.eq(short.provider.requests.length, 2);
    test.ok(!short.journal.history().some(e => e.type === "compaction"));
});

test("psi runtime_preflight summarizes old history before the next request", async () => {
    const r = setup([reply("old answer"), reply("brief"), reply("done")], 1024);
    test.eq(await r.run("a".repeat(2200)), "completed");
    test.eq(await r.run("b".repeat(850)), "completed");
    const [, summary, request] = r.provider.requests;
    test.eq(summary.tools.length, 0);
    test.eq(summary.messages[0].role, "system");
    test.ok(!summary.messages[1].content.includes("bbbb"));
    test.ok(request.messages[0].content.endsWith("brief"));
    test.eq(request.messages.at(-1)?.content, "b".repeat(850));
    test.ok(r.journal.history().some(e => e.type === "compaction" && e.reason === "threshold"));
});

test("psi runtime_overflow_retry continues exactly once with the same question", async () => {
    for (const again of [false, true]) {
        const r = setup([reply("previous"), [overflow], reply("brief"), again ? [overflow] : reply("recovered")]);
        await r.run("a".repeat(500));
        test.eq(await r.run("next"), again ? "failed" : "completed");
        test.eq(r.provider.requests.length, 4);
        test.eq(r.provider.requests[3].messages.filter(m => m.content === "next").length, 1);
        test.eq(r.journal.history().filter(e => e.type === "compaction").length, 1);
        test.eq(r.journal.history().filter(e => e.type === "message" && e.message.content === "next").length, 1);
    }
});

test("no continuation on partial output, ambiguous failure, quota, opt-out or empty history", async () => {
    const failures: Frame[][] = [[{ kind: "delta", text: "partial" }, overflow],
        [{ kind: "delta", reasoning: "hidden" }, overflow], [admission(429, "quota_exceeded")],
        [{ ...overflow, category: "transport" }], [admission(500, "prompt_too_long")]];
    for (const frames of failures) {
        const r = setup([reply("prior"), frames]);
        await r.run("a".repeat(500));
        test.eq(await r.run("next"), "failed");
        test.eq(r.provider.requests.length, 2);
    }
    const off = setup([reply("prior"), [overflow]], 8192, false);
    await off.run("a".repeat(500));
    test.eq(await off.run("next"), "failed");
    test.eq(off.provider.requests.length, 2);
    const empty = setup([[overflow]]);
    test.eq(await empty.run("next"), "failed");
    test.eq(empty.provider.requests.length, 1);
});

test("overflow after a tool preserves call and result without dispatching again", async () => {
    const r = setup([reply("previous"), read, [overflow], reply("brief"), reply("done")]);
    await r.run("a".repeat(500));
    test.eq(await r.run("read"), "completed");
    test.eq(r.backend.starts.length, 1);
    test.eq(r.provider.requests[4].messages.map(m => m.role).join(), "user,user,assistant,tool");
    const prior = recover(r.journal.history());
    test.ok(prior.seen.has("r"));
    test.eq(prior.messages.length, 5);
});

test("manual summary cancellation and invalid summaries preserve the completed head", async () => {
    for (const mode of ["cancel", "tool", "empty", "large"]) {
        const stop = new Stop();
        const r = setup([reply("prior"), mode === "cancel" ? () => playback(reply("x"), async () => stop.cancel())
            : mode === "tool" ? read : reply(mode === "large" ? "x".repeat(4097) : "  ")]);
        await r.run("question");
        const before = JSON.stringify(r.journal.history());
        let rejected = false;
        try { await r.agent.compact("scripted", stop); } catch { rejected = true; }
        test.ok(rejected);
        test.eq(JSON.stringify(r.journal.history()), before);
        test.eq(r.backend.starts.length, 0);
    }
});

test("psi tool tail stays paired and terminal control bytes render as text", () => {
    const messages: Message[] = [
        { role: "user", content: "a" }, { role: "assistant", content: "b", calls: [], finish: "stop" },
        { role: "user", content: "c" },
        { role: "assistant", content: "", calls: [{ id: "r", name: "read", arguments: "{}" }], finish: "tool_calls" },
        { role: "tool", content: "result", callId: "r", error: false }
    ];
    test.eq(cutPoint(messages, 1, false), 2);
    test.eq(printable("\x1b[2J\r\u202ehi\n"), "\\u001b[2J\\u000d\\u202ehi\n");
});

test("psi split-turn overflow keeps the last tool group and summarizes earlier results", async () => {
    const second: Frame[] = [
        { kind: "delta", calls: [{ index: 0, id: "s", name: "read", args: '{"path":"fixtures/read.txt"}' }] },
        { kind: "finish", reason: "tool_calls" }, { kind: "done" }
    ];
    const r = setup([read, second, [overflow], reply("two reads"), reply("done")]);
    test.eq(await r.run("read twice"), "completed");
    const [, , , summary, retry] = r.provider.requests;
    test.ok(summary.messages[1].content.includes("read twice"));
    test.ok(summary.messages[1].content.includes('"callId":"r"'));
    test.eq(retry.messages.map(m => m.role).join(), "user,assistant,tool");
    const last = retry.messages.at(-1);
    test.ok(last?.role === "tool" && last.callId === "s");
    test.eq(r.backend.starts.length, 2);
    test.eq(recover(r.journal.history()).through, 3);
});

test("automatic summaries honor hard context ceilings and cannot grow the prompt", async () => {
    const huge = setup([reply("never")], 512);
    test.eq(await huge.run("x".repeat(3000)), "failed");
    test.eq(huge.provider.requests.length, 0);
    const growing = setup([reply("prior"), [overflow], reply("x".repeat(600))]);
    await growing.run("a".repeat(200));
    test.eq(await growing.run("next"), "failed");
    test.eq(growing.provider.requests.length, 3);
    test.ok(!growing.journal.history().some(e => e.type === "compaction"));
});
