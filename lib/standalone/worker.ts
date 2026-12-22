// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, Fault } from "../protocol/types.ts";
import { Stop } from "../protocol/cancel.ts";
import { queue } from "../delegation/queue.ts";
import { grants } from "../delegation/grants.ts";
import { identifier, task } from "../delegation/task.ts";
import { runJob } from "../delegation/cli.ts";
import type { Open } from "../providers/herding.ts";
import { capture } from "./workspace.ts";

// Separate operator process. Neither the key nor the endpoint comes from a client.
export async function listen(ctx: Hull.MainContext, sql: Hull.DbConnection, open?: Open) {
    try {
        const [action, name, model, count, release, ...flags] = ctx.args;
        check(action === "--serve" && (release === "status" || release === "summary" || release === "patch"), "invalid_options");
        identifier(name);
        const policy = { host: ctx.env.HSCLI_API_HOST ?? "", model, ...grants(flags) };
        check(policy.paths.length && policy.paths.length <= 16 && policy.taskClass, "invalid_scope");
        check(release !== "patch" || (policy.taskClass === "edit" && policy.writable.length), "invalid_release");
        const { baseline, files } = capture(policy.paths, []);
        function prepare(id: string, prompt: string) {
            return task({ taskId: id, idempotencyKey: id, prompt, files }, policy);
        }
        prepare("validation", "Validate operator settings");
        const key = ctx.stdin.readSecret()?.trim();
        check(key, "missing_key");
        const { store, ledger, take } = queue(sql, name, baseline, { name, baseline, policy, limit: Number(count), release });
        ctx.stdout.write(JSON.stringify({ ready: true, baseline, queue: name }) + "\n");
        ctx.stdout.flush();
        let active: Stop | undefined;
        ctx.signal.onabort = () => active?.cancel();
        while (!ctx.signal.aborted) {
            const row = take();
            if (!row) {
                await hull.sleep(250);
                continue;
            }
            const job = prepare(row.id, row.prompt);
            const stop = new Stop();
            active = stop;
            async function monitor() {
                while (active === stop && !stop.cancelled) {
                    if (store.get(row.id).state === "stopping") stop.cancel();
                    else await hull.sleep(100);
                }
            }
            void monitor().catch(() => stop.cancel());
            const report = await runJob(sql, job, key, ledger, stop, open);
            active = undefined;
            ctx.stdout.write(JSON.stringify({ id: row.id, status: report.status }) + "\n");
            ctx.stdout.flush();
        }
        return 0;
    } catch (e) {
        ctx.stderr.write((e instanceof Fault ? e.message : "worker_unavailable") + "\n");
        return 1;
    }
}
