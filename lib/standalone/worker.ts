// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, Fault, validBearer } from "../protocol/types.ts";
import { Stop } from "../protocol/cancel.ts";
import { queue } from "../delegation/queue.ts";
import { editOverlay } from "../delegation/overlay.ts";
import { revision } from "../supervision/context.ts";
import { grants } from "../delegation/grants.ts";
import { identifier, task } from "../delegation/task.ts";
import { runJob } from "../delegation/cli.ts";
import { diagnostics } from "../delegation/diagnostics.ts";
import type { Open } from "../providers/herding.ts";
import { capture } from "./workspace.ts";
import { supportedPatchPath } from "../project/export.ts";

// Separate operator process. Neither the key nor the endpoint comes from a client.
export async function listen(ctx: Hull.MainContext, sql: Hull.DbConnection, open?: Open) {
    try {
        const args = ctx.args.slice();
        // Operator label for restart consistency. Only the gateway establishes key policy.
        const profile = args[0] === "--profile" ? identifier(args.splice(0, 2)[1]) : undefined;
        const [action, name, model, count, release, ...flags] = args;
        check(action === "--serve" && (release === "status" || release === "summary" || release === "patch"), "invalid_options");
        identifier(name);
        const incremental = flags[0] === "--incremental" || undefined;
        if (incremental) flags.shift();
        const resume = flags[0] === "--continue" ? flags.splice(0, 3) : undefined;
        check(!resume || (incremental && resume.length === 3 && resume.slice(1).every(v => /^[a-f0-9]{64}$/.test(v))),
            "invalid_continuation");
        const policy = { host: ctx.env.HSCLI_API_HOST ?? "", model, ...grants(flags) };
        check(policy.paths.length && policy.paths.length <= 16 && policy.taskClass, "invalid_scope");
        check(release !== "patch" || (policy.taskClass === "edit" && policy.writable.length), "invalid_release");
        check(!incremental || (release === "patch" && policy.tools.some(t => ["edit","write","edit_batch"].includes(t))),
            "invalid_incremental_grant");
        if (incremental) check(policy.writable.every(supportedPatchPath), "unsupported_patch_path");
        const { baseline, files } = capture(policy.paths, []);
        function prepare(id: string, prompt: string) {
            if (incremental) prompt += "\nUse revision-checked edits. All writable files must change. " +
                "Check consistency across files. Leave independent tests and approval to the operator. " +
                "Include complete:true in the final JSON only when the whole change is ready for review.";
            return task({ taskId: id, idempotencyKey: id, prompt, files }, policy, incremental);
        }
        prepare("validation", "Validate operator settings");
        const key = ctx.stdin.readSecret()?.trim();
        check(validBearer(key), "missing_key");
        const { store, ledger, take, advance } = queue(sql, name, baseline, { name, baseline, policy, limit: Number(count), release, profile, incremental }, !!resume);
        sql.exec("CREATE TABLE IF NOT EXISTS forge_worker_metrics_v1 (id TEXT PRIMARY KEY, samples TEXT NOT NULL)");
        if (!resume) ctx.stdout.write(JSON.stringify({ ready: true, baseline, queue: name, profile }) + "\n");
        ctx.stdout.flush();
        let active: Stop | undefined;
        ctx.signal.onabort = () => active?.cancel();
        while (!ctx.signal.aborted) {
            const row = resume ? store.get(resume[1]) : take();
            if (!row) {
                await hull.sleep(250);
                continue;
            }
            const previous = resume ? store.report(row.id) : undefined;
            check(!resume || (previous?.status === "suspended_budget" && previous.checkpoint === resume[2]),
                "not_suspended");
            const parent = resume && previous ? { id: previous.taskId, checkpoint: resume[2] } : undefined;
            const id = parent ? revision(["continue-v1", row.id, parent]) : row.id;
            const job = prepare(id, row.prompt + (parent ?
                "\nContinue the saved overlay. Inspect current revisions before editing. Do not replay completed changes." : ""));
            const overlay = incremental ? editOverlay(sql, store.grant, row, files, id, parent,
                () => capture(policy.paths, []).baseline === baseline) : undefined;
            if (parent) {
                job.fingerprint = revision(["continued-worker-v1", job.fingerprint, id, parent.checkpoint]);
                advance(row.id, parent.id, parent.checkpoint, id);
            }
            const stop = new Stop();
            active = stop;
            async function monitor() {
                while (active === stop && !stop.cancelled) {
                    if (store.get(row.id).state === "stopping") stop.cancel();
                    else await hull.sleep(100);
                }
            }
            void monitor().catch(() => stop.cancel());
            const trace = diagnostics();
            const report = await runJob(sql, job, key, ledger, stop, open, trace, overlay);
            active = undefined;
            // Optional diagnostics follow the authoritative terminal report. Never re-run a job to repair metrics.
            try {
                sql.exec("INSERT INTO forge_worker_metrics_v1 VALUES (?,?)", [id, JSON.stringify(trace.samples())]);
            } catch { ctx.stderr.write("worker_metrics_unavailable\n"); }
            ctx.stdout.write(JSON.stringify({ id: row.id, status: report.status,
                completionFailures: report.completionFailures, checkpoint: report.checkpoint }) + "\n");
            ctx.stdout.flush();
            if (resume) break;
        }
        return 0;
    } catch (e) {
        ctx.stderr.write((e instanceof Fault ? e.message : "worker_unavailable") + "\n");
        return 1;
    }
}
