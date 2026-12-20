// SPDX-License-Identifier: AGPL-3.0-or-later
import { scoped } from "../egress/profiles.ts";
import { receipts } from "../disclosure/receipts.ts";
import { Stop } from "../protocol/cancel.ts";
import { check, Fault } from "../protocol/types.ts";
import { projectLauncher } from "../project/gateway.ts";
import { readInput } from "../project/input.ts";
import type { Open } from "../providers/herding.ts";
import { identifier, task } from "./task.ts";
import { delegation } from "./worker.ts";
import { TaskLedger } from "./ledger.ts";
import { grants } from "./grants.ts";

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
        const transport = scoped(job, key, receipts(db, "@worker", job.id), open);
        const worker = delegation(job, ledger, meter =>
            projectLauncher(host, model, transport, { tools: job.tools, maxOutput: job.maxOutput, meter }), stop);
        const report = await worker.run();
        ctx.stdout.write(JSON.stringify(report) + "\n");
        return report.status === "completed" ? 0 : report.status === "cancelled" ? 130 : 1;
    } catch (e) {
        ctx.stdout.write(JSON.stringify({ error: e instanceof Fault ? e.message : "worker_unavailable" }) + "\n");
        return stop.cancelled ? 130 : 1;
    }
}
