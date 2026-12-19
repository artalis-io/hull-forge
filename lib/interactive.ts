// SPDX-License-Identifier: AGPL-3.0-or-later
import { time } from "hull:time";
import type { Agent } from "./agent/engine.ts";
import type { Stop } from "./protocol/cancel.ts";
import { Fault } from "./protocol/types.ts";
import type { SessionEvent } from "./protocol/types.ts";

// Never interpret terminal controls or bidi overrides supplied by a model.
export function printable(text: string) {
    return text.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
        c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

export function terminal(ctx: Hull.MainContext) {
    const status = (text: string) => {
        ctx.stderr.write(printable(text) + "\n");
        ctx.stderr.flush();
    };
    let streaming = false;
    function observe(e: SessionEvent) {
        if (e.type === "text") {
            ctx.stdout.write(printable(e.delta));
            ctx.stdout.flush();
            streaming = true;
        } else if (e.type === "state" && streaming) {
            ctx.stdout.write("\n");
            ctx.stdout.flush();
            streaming = false;
        }
        if (e.type === "operation" && ["started", "denied", "failed", "interrupted"].includes(e.phase))
            status("Tool " + e.name + " " + e.phase);
        if (e.type === "state" && e.state === "failed") status("Turn failed (" + e.code + ")");
        if (e.type === "compaction") status("Compacted through message " + e.through + " (" + e.reason + ")");
    }
    async function loop(agent: Agent, stop: Stop, sessionId: string, model: string,
        deadline: number, tools: boolean, approve: (value: boolean) => void) {
        let pendingRead = false;
        status("Forge · " + model + " · /help for commands");
        while (!stop.cancelled) {
            ctx.stderr.write("> ");
            ctx.stderr.flush();
            const line = ctx.stdin.read();
            if (ctx.signal.aborted || stop.cancelled) return 130;
            if (time.clock() >= deadline) { stop.cancel(); return 124; }
            if (line === null) return 0;
            const input = line.trim();
            if (!input) continue;
            if (input.length > 8192) { status("Input exceeds 8192 characters."); continue; }
            switch (input) {
            case "/quit": case "/q": case ":quit": case ":q": return 0;
            case "/help": case "/h":
                status("/session  /model  /compact  /quit" + (tools ? "  /approve-read" : ""));
                continue;
            case "/session":
                status(sessionId + " · " + agent.remainingTurns + " turns left");
                continue;
            case "/model": status(model); continue;
            case "/compact":
                try {
                    if (!await agent.compact(model, stop)) status("Nothing to compact.");
                } catch (e) {
                    if (stop.cancelled) return 130;
                    status("Compaction failed (" + (e instanceof Fault ? e.message : "provider_failed") + ")");
                }
                continue;
            case "/approve-read":
                if (!tools) status("Use --tools to enable fixture reads.");
                else { pendingRead = true; status("One read of fixtures/read.txt approved for the next turn."); }
                continue;
            }
            if (input.startsWith("/")) { status("Unknown command. Try /help."); continue; }
            if (!agent.remainingTurns) { status("Turn limit reached."); return 1; }
            approve(pendingRead);
            pendingRead = false;
            const result = await agent.run(input, model, stop);
            if (result !== "completed") return stop.cancelled ? 130 : 1;
        }
        return 130;
    }
    return { status, observe, loop };
}
