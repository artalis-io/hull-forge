// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Open } from "../providers/herding.ts";
import { browse } from "./navigation.ts";
import { ProjectStore } from "./store.ts";
import { Stop } from "../protocol/cancel.ts";
import { check, Fault, record } from "../protocol/types.ts";
import { interactiveProject } from "./interactive.ts";
import { printable } from "../interactive.ts";
import { projectLauncher, projectTurn } from "./gateway.ts";
import { readInput, projectOptions } from "./input.ts";
import { bytes } from "./snapshot.ts";
import { review } from "./review.ts";

export async function projectCli(ctx: Hull.MainContext, open?: Open, sql?: Hull.DbConnection) {
    const stop = new Stop();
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
        const options = projectOptions(args.slice(sql ? 3 : interactive ? 1 : 0), true);
        const { writable } = options;
        const key = ctx.stdin.readSecret()?.trim();
        check(key, "missing_key");
        if (interactive) {
            const line = resume ? "{}" : ctx.stdin.read();
            check(line && bytes(line) <= 1048576, "invalid_input");
            const input = JSON.parse(line);
            check(record(input), "invalid_input");
            const { result, rc } = await interactiveProject(projectLauncher(host, key, model, open, options), model,
                input, writable, stop, {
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
        const { original, snapshot, context, answer, operations } = await projectTurn(
            ctx.env.HSCLI_API_HOST ?? "", key, model, input, writable, stop, open, options);
        const { mapped, automatic, omitted, advertised, estimatedTokens } = context;
        ctx.stdout.write(JSON.stringify({ answer, operations, mapped, automatic, omitted, advertised, estimatedTokens,
            ...review(original, snapshot) }) + "\n");
        return 0;
    } catch (e) {
        ctx.stdout.write(JSON.stringify({ error: e instanceof Fault ? e.message : "invalid_input" }) + "\n");
        return stop.cancelled ? 130 : 1;
    }
}
