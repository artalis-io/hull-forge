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
import type { Task } from "./task.ts";
import { TaskLedger } from "./ledger.ts";
import { grants } from "./grants.ts";
import type { editOverlay } from "./overlay.ts";
import type { diagnostics } from "./diagnostics.ts";

export function runJob(db: Hull.DbConnection, job: Task, key: string, ledger: TaskLedger, stop: Stop, open?: Open,
    trace?: ReturnType<typeof diagnostics>, overlay?: ReturnType<typeof editOverlay>, expiresAt?: number) {
    const transport = scoped(job, key, receipts(db, "@worker", job.id, expiresAt), open);
    return delegation(job, ledger, meter => {
        const start = projectLauncher(job.host, job.model, transport, { tools: job.tools, overlay,
            batches: job.tools.includes("edit_batch"), maxOutput: job.maxOutput,
            meter: trace ? trace.measure(meter) : meter });
        if (!trace) return start;
        // Public progress omits reasons. Observe terminal facts privately, once, at the journal.
        return (input, writable, notify, prior, switched) => start(input, writable, event => {
            notify(event);
            if (event.type === "operation") trace.operation(event);
        }, prior, switched);
    }, stop, undefined, overlay).run();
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
        const report = await runJob(db, job, key, ledger, stop, open);
        ctx.stdout.write(JSON.stringify(report) + "\n");
        return report.status === "completed" ? 0 : report.status === "cancelled" ? 130 : 1;
    } catch (e) {
        ctx.stdout.write(JSON.stringify({ error: e instanceof Fault ? e.message : "worker_unavailable" }) + "\n");
        return stop.cancelled ? 130 : 1;
    }
}
