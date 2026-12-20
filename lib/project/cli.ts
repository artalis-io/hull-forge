// SPDX-License-Identifier: AGPL-3.0-or-later
import { run } from "../standalone/cli.ts";
import { operator, standalone } from "../egress/profiles.ts";
import type { Open } from "../providers/herding.ts";
import { browse } from "./navigation.ts";
import { ProjectStore } from "./store.ts";
import { Stop } from "../protocol/cancel.ts";
import { check, Fault, record } from "../protocol/types.ts";
import type { LiveTurn } from "./interactive.ts";
import { interactiveProject } from "./interactive.ts";
import { printable } from "../interactive.ts";
import { projectLauncher, projectTurn } from "./gateway.ts";
import { readInput, projectOptions } from "./input.ts";
import { bytes } from "./snapshot.ts";
import { openTurn, proposal } from "./client.ts";

// Both CLI profiles compose the same mandatory transport here.
export function standaloneCli(ctx: Hull.MainContext, sql: Hull.DbConnection, live: LiveTurn) {
    return run(ctx, sql, live, standalone);
}

export async function projectCli(ctx: Hull.MainContext, open?: Open, sql?: Hull.DbConnection, live?: LiveTurn) {
    const stop = new Stop();
    const streaming = ctx.args[0] === "--send-snapshot" && ctx.args[2] === "--events";
    ctx.signal.onabort = () => stop.cancel();
    try {
        const [flag, model, ...args] = ctx.args;
        const host = ctx.env.HSCLI_API_HOST ?? "";
        if (sql && (flag === "--sessions" || flag === "--tree")) {
            check(host && model, "invalid_options");
            const directory = new ProjectStore(sql, "catalog", host, model);
            const result = browse(directory, flag.slice(2), args, true);
            ctx.stdout.write(JSON.stringify(result) + "\n");
            return 0;
        }
        check(flag === "--send-snapshot" && model, "invalid_options");
        const interactive = args[0] === "--interactive";
        const resume = args[1] === "--resume";
        if (sql) check(interactive && (resume || args[1] === "--new"), "invalid_options");
        const store = sql ? new ProjectStore(sql, args[2], host, model) : undefined;
        const options = projectOptions(args.slice(sql ? 3 : interactive || streaming ? 1 : 0), true);
        const { writable } = options;
        const key = ctx.stdin.readSecret(live ? "Gateway key> " : undefined)?.trim();
        check(key, "missing_key");
        const transport = operator("project", host, key, [model], open);
        if (interactive) {
            if (live && !resume) { ctx.stderr.write("Snapshot JSON> "); ctx.stderr.flush(); }
            const line = resume ? "{}" : ctx.stdin.read();
            check(line && bytes(line) <= 1048576, "invalid_input");
            const input = JSON.parse(line);
            check(record(input), "invalid_input");
            const { result, rc } = await interactiveProject(projectLauncher(host, model, transport, options), model,
                input, writable, stop, {
                    live,
                    read() {
                        ctx.stderr.write("> ");
                        ctx.stderr.flush();
                        try { return ctx.stdin.read(); }
                        catch (e) {
                            if (!ctx.signal.aborted) throw e;
                            stop.cancel();
                            return null;
                        }
                    },
                    show(label, value) {
                        ctx.stderr.write(label + " " + printable(JSON.stringify(value)) + "\n");
                        ctx.stderr.flush();
                    }
                }, store, resume);
            ctx.stdout.write(JSON.stringify(result) + "\n");
            return rc;
        }
        const input = readInput(ctx);
        void hull.sleep(180000).then(() => stop.cancel());
        if (streaming) {
            const turn = openTurn(projectLauncher(host, model, transport, options), model, input, writable, stop);
            let outputFailed = false;
            turn.subscribe(0, event => {
                try {
                    ctx.stdout.write(JSON.stringify(event) + "\n");
                    ctx.stdout.flush();
                } catch {
                    outputFailed = true;
                    stop.cancel();
                }
            });
            const outcome = await turn.run();
            if (outputFailed) return 1;
            return outcome.type === "result" ? 0 : stop.cancelled ? 130 : 1;
        }
        const result = await projectTurn(host, model, input, writable, stop, transport, options);
        ctx.stdout.write(JSON.stringify(proposal(result)) + "\n");
        return 0;
    } catch (e) {
        const error = e instanceof Fault ? e.message : "invalid_input";
        ctx.stdout.write(JSON.stringify(streaming ? { version: 1, sequence: 1, type: "error", error } : { error }) + "\n");
        return stop.cancelled ? 130 : 1;
    }
}
