// SPDX-License-Identifier: AGPL-3.0-or-later
import { time } from "hull:time";
import { uuid } from "hull:uuid";
import { HerdingSparks } from "./providers/herding.ts";
import { Stop, waiting } from "./protocol/cancel.ts";
import { Fault, check } from "./protocol/types.ts";
import { Agent } from "./agent/engine.ts";
import { MemoryJournal } from "./sessions/journal.ts";
import { Policy } from "./policy/read.ts";
import { Dispatcher } from "./tools/dispatch.ts";
import { nativeRead } from "./execution/native.ts";

function options(args: string[]) {
    const turns: { model: string, text: string }[] = [];
    let tools = false, approve = false, session = false, list = false;
    let maxOutput = 512, maxContext: number | undefined, duration = 180000;
    function positive(s: string, ceiling: number) {
        const n = Number(s);
        check(Number.isSafeInteger(n) && n > 0 && n <= ceiling, "invalid_limit");
        return n;
    }
    for (let i = 1; i < args.length; i++) {
        switch (args[i]) {
        case "--models": list = true; break;
        case "--tools": tools = true; break;
        case "--approve-read": approve = true; break;
        case "--approve-session-read": session = true; break;
        case "--max-output": maxOutput = positive(args[++i], 4096); break;
        case "--max-context": maxContext = positive(args[++i], 10000000); break;
        case "--timeout-ms": duration = positive(args[++i], 600000); break;
        case "--turn": {
            const model = args[++i], text = args[++i];
            check(model && text && text.length <= 8192, "invalid_turn");
            turns.push({ model, text });
            break;
        }
        default: throw new Fault("invalid_option");
        }
    }
    check((list ? !turns.length : turns.length > 0 && turns.length <= 16) &&
        !(approve && session) && (!(approve || session) || tools), "invalid_options");
    return { turns, list, tools, approve, session, maxOutput, maxContext, duration };
}

export async function live(ctx: Hull.MainContext) {
    const stop = new Stop();
    const start = time.clock();
    let expired = false;
    const log = (event: string, fields: Record<string, unknown>) => {
        ctx.stdout.write(JSON.stringify({ event, at: time.nowMs(), ms: time.clock() - start, ...fields }) + "\n");
        ctx.stdout.flush();
    };
    ctx.signal.onabort = reason => {
        log("cancel_requested", { reason });
        stop.cancel();
    };
    try {
        const opts = options(ctx.args);
        const gateway = new HerdingSparks(ctx.env.HSCLI_API_HOST ?? "", ctx.stdin.readSecret()?.trim() ?? "",
            opts.tools, log, undefined, { maxOutput: opts.maxOutput, maxContext: opts.maxContext });
        void hull.sleep(opts.duration).then(() => {
            expired = true;
            log("deadline", {});
            stop.cancel();
        });
        if (opts.list) {
            await waiting(stop, gateway.discover(stop));
            return 0;
        }
        const journal = new MemoryJournal(uuid.v4(), () => time.nowMs(), data => log("agent", { data }));
        let available = opts.approve;
        const policy = new Policy(() => time.nowMs(), async () => {
            if (!available && !opts.session) return "deny";
            available = false;
            return { scope: opts.session ? "session" : "once", expiresAt: time.nowMs() + opts.duration };
        });
        const agent = new Agent({ provider: gateway, journal, dispatch: new Dispatcher(nativeRead, policy),
            sleep: ms => hull.sleep(ms), maxContext: opts.maxContext, maxOutput: opts.maxOutput });
        for (const turn of opts.turns) {
            const state = await agent.run(turn.text, turn.model, stop);
            if (state !== "completed") return expired ? 124 : stop.cancelled ? 130 : 1;
        }
        return 0;
    } catch (e) {
        log("failure", { code: e instanceof Fault ? e.message : "provider_failed" });
        return expired ? 124 : stop.cancelled ? 130 : 1;
    }
}
