// SPDX-License-Identifier: AGPL-3.0-or-later
import { operator } from "./egress/profiles.ts";
import { time } from "hull:time";
import { uuid } from "hull:uuid";
import type { Open } from "./providers/herding.ts";
import type { Journal } from "./sessions/journal.ts";
import type { SessionEvent } from "./protocol/types.ts";
import { HerdingSparks } from "./providers/herding.ts";
import { Stop, waiting } from "./protocol/cancel.ts";
import { Fault, check } from "./protocol/types.ts";
import { terminal } from "./interactive.ts";
import { Agent } from "./agent/engine.ts";
import { MemoryJournal } from "./sessions/journal.ts";
import { Policy } from "./policy/read.ts";
import { Dispatcher } from "./tools/dispatch.ts";
import { nativeRead } from "./execution/native.ts";

function options(args: string[]) {
    const turns: { model: string, text: string }[] = [];
    let tools = false, approve = false, session = false, list = false;
    let interactive: string | undefined, autoCompact = false;
    let maxOutput = 512, maxContext: number | undefined, duration = 180000;
    function positive(s: string, ceiling: number) {
        const n = Number(s);
        check(Number.isSafeInteger(n) && n > 0 && n <= ceiling, "invalid_limit");
        return n;
    }
    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
        case "--interactive":
            check(!interactive && /^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(args[++i] ?? ""), "invalid_model");
            interactive = args[i];
            break;
        case "--auto-compact": autoCompact = true; break;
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
    check(!(interactive && (list || turns.length || approve || session)) && !(list && autoCompact), "invalid_options");
    check((list || interactive ? !turns.length : turns.length > 0 && turns.length <= 16) &&
        !(approve && session) && (!(approve || session) || tools), "invalid_options");
    return { turns, interactive, autoCompact, list, tools, approve, session, maxOutput, maxContext, duration };
}

type Persistent = (host: string, models: string[], notify: (event: SessionEvent) => void) =>
    Journal & { confirmTarget(served: string): void };

export async function live(ctx: Hull.MainContext, persistent?: Persistent, open?: Open) {
    const stop = new Stop();
    const start = time.clock();
    let expired = false;
    let ui: ReturnType<typeof terminal> | undefined;
    const log = (event: string, fields: Record<string, unknown>) => {
        if (ui) return;
        ctx.stdout.write(JSON.stringify({ event, at: time.nowMs(), ms: time.clock() - start, ...fields }) + "\n");
        ctx.stdout.flush();
    };
    ctx.signal.onabort = reason => {
        log("cancel_requested", { reason });
        stop.cancel();
    };
    try {
        const opts = options(ctx.args.slice(persistent ? 2 : 1));
        check(!persistent || !opts.list, "invalid_options");
        if (opts.interactive) ui = terminal(ctx);
        const host = ctx.env.HSCLI_API_HOST ?? "";
        let saved: ReturnType<Persistent> | undefined;
        const key = ctx.stdin.readSecret(ui ? "Gateway key: " : undefined)?.trim() ?? "";
        const models = opts.interactive ? [opts.interactive] : opts.turns.map(t => t.model);
        const transport = operator("conversation", host, key, models, open);
        const gateway = new HerdingSparks(host, opts.tools, log, transport, { maxOutput: opts.maxOutput, maxContext: opts.maxContext,
                confirmTarget: served => saved?.confirmTarget(served) });
        const deadline = time.clock() + opts.duration;
        void hull.sleep(opts.duration).then(() => {
            expired = true;
            log("deadline", {});
            stop.cancel();
        });
        if (opts.list) {
            await waiting(stop, gateway.discover(stop));
            return 0;
        }
        const notify = ui?.observe ?? ((data: SessionEvent) => log("agent", { data }));
        saved = persistent?.(host, opts.interactive ? [opts.interactive] : opts.turns.map(t => t.model), notify);
        const journal = saved ?? new MemoryJournal(uuid.v4(), () => time.nowMs(), notify);
        let available = opts.approve;
        const policy = new Policy(() => time.nowMs(), async () => {
            if (!available && !opts.session) return "deny";
            available = false;
            return { scope: opts.session ? "session" : "once", expiresAt: time.nowMs() + opts.duration };
        });
        const agent = new Agent({ provider: gateway, journal, autoCompact: opts.autoCompact, dispatch: new Dispatcher(nativeRead, policy),
            sleep: ms => hull.sleep(ms), maxContext: opts.maxContext, maxOutput: opts.maxOutput });
        if (ui && opts.interactive) {
            const rc = await ui.loop(agent, stop, journal.sessionId, opts.interactive, deadline, opts.tools,
                approved => { available = approved; });
            return expired ? 124 : rc;
        }
        check(opts.turns.length <= agent.remainingTurns, "turn_limit");
        for (const turn of opts.turns) {
            const state = await agent.run(turn.text, turn.model, stop);
            if (state !== "completed") return expired ? 124 : stop.cancelled || ctx.signal.aborted ? 130 : 1;
        }
        return 0;
    } catch (e) {
        const code = e instanceof Fault ? e.message : "provider_failed";
        if (ui) ui.status("Session failed (" + code + ")");
        else log("failure", { code });
        return expired ? 124 : stop.cancelled || ctx.signal.aborted ? 130 : 1;
    }
}
