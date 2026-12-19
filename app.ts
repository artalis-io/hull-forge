// SPDX-License-Identifier: AGPL-3.0-or-later
import { app } from "hull:app";
import { time } from "hull:time";
import { uuid } from "hull:uuid";
import { Agent } from "./lib/agent/engine.ts";
import { Stop } from "./lib/protocol/cancel.ts";
import { Scripted, reply, playback } from "./lib/providers/mock.ts";
import { decode } from "./lib/providers/gateway.ts";
import { Dispatcher } from "./lib/tools/dispatch.ts";
import { Policy, fixture } from "./lib/policy/read.ts";
import { nativeRead } from "./lib/execution/native.ts";
import { MemoryJournal } from "./lib/sessions/journal.ts";

app.manifest({
    modules: ["hull/fs@1", "hull/encoding@1", "hull/time@1", "hull/uuid@1"],
    fs: { read: ["fixtures/read.txt"] }
});

app.main(async ctx => {
    const flags = ctx.args;
    if (flags.some(x => !["--approve-read", "--slow"].includes(x))) {
        ctx.stderr.write("usage: app [--approve-read] [--slow]\n");
        return 2;
    }
    const stop = new Stop();
    ctx.signal.onabort = () => stop.cancel();
    const journal = new MemoryJournal(uuid.v4(), () => time.nowMs(), event => {
        ctx.stdout.write(JSON.stringify(event) + "\n");
        ctx.stdout.flush();
    });
    let approval = flags.includes("--approve-read");
    const policy = new Policy(() => time.nowMs(), async request => {
        if (!approval || request.path !== fixture) return "deny";
        approval = false;
        return { scope: "once", expiresAt: time.nowMs() + 30000 };
    });
    const args = JSON.stringify({ path: fixture });
    const fragments = [
        { index: 0, id: "read-1", type: "function", function: { name: "read", arguments: args.slice(0, 9) } },
        { index: 0, function: { arguments: args.slice(9) } }
    ];
    const provider = new Scripted([
        () => playback([
            { kind: "delta", text: "Checking " },
            { kind: "delta", text: "fixture." },
            ...fragments.flatMap(fragment => decode(JSON.stringify({
                choices: [{ index: 0, delta: { tool_calls: [fragment] } }]
            }))),
            { kind: "finish", reason: "tool_calls" },
            { kind: "done" }
        ], async i => { if (i === 1 && flags.includes("--slow")) await hull.sleep(1500); }),
        request => {
            const result = request.messages.at(-1);
            if (result?.role !== "tool") throw new Error("expected result");
            return playback(reply(result.error ? "Read refused: " + result.content : "Observed: " + result.content.trim()));
        },
        reply("Session complete.")
    ]);
    const agent = new Agent({ provider, dispatch: new Dispatcher(nativeRead, policy), journal, sleep: ms => hull.sleep(ms) });
    let state = await agent.run("Read the fixture.", "scripted", stop);
    if (state === "completed") state = await agent.run("Finish.", "scripted", stop);
    return state === "completed" ? 0 : state === "cancelled" ? 130 : 1;
});
