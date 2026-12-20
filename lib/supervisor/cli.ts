// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, Fault } from "../protocol/types.ts";
import { history } from "./history.ts";
import { receipts } from "../disclosure/receipts.ts";
import { scoped } from "../egress/profiles.ts";
import { Stop } from "../protocol/cancel.ts";
import { command, count } from "../workflow/commands.ts";
import { identifier } from "../workflow/plan.ts";
import { workflows } from "../workflow/store.ts";
import { TaskLedger } from "../delegation/ledger.ts";
import { grants } from "../delegation/grants.ts";
import { task } from "../delegation/task.ts";
import { delegation } from "../delegation/worker.ts";
import { readInput } from "../project/input.ts";
import { projectLauncher } from "../project/gateway.ts";
import type { Open } from "../providers/herding.ts";
import { bindings } from "./binding.ts";
import { consume } from "./context.ts";
import { query, summary } from "./evidence.ts";

export async function supervise(ctx: Hull.MainContext, sql: Hull.DbConnection, open?: Open) {
    const stop = new Stop();
    ctx.signal.onabort = () => stop.cancel();
    try {
        const [action, flow, id, revision, model, ...args] = ctx.args;
        if (action === "--revoke") {
            check(ctx.args.length === 3 && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(flow) &&
                /^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(id), "invalid_destination");
            receipts(sql, "@policy", "revocation").revoke(flow, id, 1);
            ctx.stdout.write(JSON.stringify({ revoked: true, host: flow, model: id, revision: 1 }) + "\n");
            return 0;
        }
        if (action === "--history") {
            check(ctx.args.length === 3, "invalid_options");
            const rows = history(sql, identifier(flow), identifier(id)).list();
            ctx.stdout.write(JSON.stringify({ references: rows }) + "\n");
            return 0;
        }
        if (action === "--receipts") {
            check(ctx.args.length === 3, "invalid_options");
            const rows = receipts(sql, identifier(flow), identifier(id)).list();
            ctx.stdout.write(JSON.stringify({ receipts: rows }) + "\n");
            return 0;
        }
        if (!["--allocate", "--delta", "--delegate", "--result"].includes(action)) {
            const result = command(ctx, sql, (plan, step, worker) => {
                check(bindings(sql, plan, step).owns(worker), "worker_unavailable");
                return new TaskLedger(sql).status(worker);
            });
            ctx.stdout.write(JSON.stringify(result) + "\n");
            return 0;
        }
        const store = workflows(sql);
        const p = store.load(identifier(flow));
        check(p.revision === count(revision), "stale_revision");
        const step = p.steps.find(s => s.id === identifier(id));
        check(step?.state === "running" && step.context, "not_running");
        let value: unknown;
        if (action === "--allocate" || action === "--delta") {
            check(ctx.args.length === 4, "invalid_options");
            value = query(action, readInput(ctx, 2300000));
        } else {
            check(step.worker, "worker_mismatch");
            const ledger = new TaskLedger(sql);
            const binding = bindings(sql, flow, id);
            if (action === "--delegate") {
                const host = ctx.env.HSCLI_API_HOST;
                check(host && model, "invalid_destination");
                const policy = { host, model, ...grants(args) };
                const key = ctx.stdin.readSecret()?.trim();
                check(key, "missing_key");
                const job = task(readInput(ctx), policy);
                check(job.id === step.worker, "worker_mismatch");
                const transport = scoped(job, key, receipts(sql, flow, id), open);
                const worker = delegation(job, binding.bind(ledger, p.revision), meter =>
                    projectLauncher(host, model, transport, { tools: job.tools, maxOutput: job.maxOutput, meter }), stop);
                const report = await worker.run();
                ctx.stdout.write(JSON.stringify({ taskId: report.taskId, status: report.status, error: report.error }) + "\n");
                return report.status === "completed" ? 0 : report.status === "cancelled" ? 130 : 1;
            }
            check(!args.length && binding.owns(step.worker), "worker_unavailable");
            value = summary(ledger.status(step.worker), model);
        }
        const { text, next } = consume(p, id, value);
        const log = history(sql, flow, id);
        sql.batch(() => {
            store.save(next);
            log.append(next.revision, action === "--result" ? "worker" : "capture", value);
        });
        ctx.stdout.write(text + "\n");
        return 0;
    } catch (e) {
        ctx.stdout.write(JSON.stringify({ error: e instanceof Fault ? e.message : "supervision_failed" }) + "\n");
        return stop.cancelled ? 130 : 2;
    }
}
