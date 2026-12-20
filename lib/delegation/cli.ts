// SPDX-License-Identifier: AGPL-3.0-or-later
import { Stop } from "../protocol/cancel.ts";
import { check, Fault } from "../protocol/types.ts";
import { projectLauncher } from "../project/gateway.ts";
import { readInput, toolNames } from "../project/input.ts";
import type { Open } from "../providers/herding.ts";
import { identifier, task } from "./task.ts";
import { delegation } from "./worker.ts";
import { TaskLedger } from "./ledger.ts";

function grants(args: string[]) {
    const paths: string[] = [], writable: string[] = [];
    const flags = new Map<string, string>();
    for (let i = 0; i < args.length; i += 2) {
        const flag = args[i], value = args[i + 1];
        check(value, "invalid_options");
        if (flag === "--allow-read") paths.push(value);
        else if (flag === "--allow-write") writable.push(value);
        else {
            check(["--tools", "--tokens", "--requests", "--timeout-ms"].includes(flag)
                && !flags.has(flag), "invalid_options");
            flags.set(flag, value);
        }
    }
    const tools = toolNames(flags.get("--tools") ?? "");
    const budget = { tokens: Number(flags.get("--tokens")), requests: Number(flags.get("--requests")),
        timeoutMs: Number(flags.get("--timeout-ms")) };
    return { paths, writable, tools, budget };
}

export async function workerCli(ctx: Hull.MainContext, db: Hull.DbConnection, open?: Open) {
    const stop = new Stop();
    ctx.signal.onabort = () => stop.cancel();
    try {
        const [action, model, ...args] = ctx.args;
        const ledger = new TaskLedger(db);
        if (action === "--status") {
            check(!args.length, "invalid_options");
            ctx.stdout.write(JSON.stringify(ledger.status(identifier(model))) + "\n");
            return 0;
        }
        if (action === "--proposal") {
            check(args.length === 1 && /^[a-f0-9]{64}$/.test(args[0]), "invalid_options");
            ctx.stdout.write(ledger.proposal(identifier(model), args[0]) + "\n");
            return 0;
        }
        check(action === "--send-snapshot" && model, "invalid_options");
        const host = ctx.env.HSCLI_API_HOST ?? "";
        const policy = { host, model, ...grants(args) };
        const key = ctx.stdin.readSecret()?.trim();
        check(key, "missing_key");
        const job = task(readInput(ctx), policy);
        const worker = delegation(job, ledger, meter =>
            projectLauncher(host, key, model, open, { tools: job.tools, meter }), stop);
        const report = await worker.run();
        ctx.stdout.write(JSON.stringify(report) + "\n");
        return report.status === "completed" ? 0 : report.status === "cancelled" ? 130 : 1;
    } catch (e) {
        ctx.stdout.write(JSON.stringify({ error: e instanceof Fault ? e.message : "worker_unavailable" }) + "\n");
        return stop.cancelled ? 130 : 1;
    }
}
