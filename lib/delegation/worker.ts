// SPDX-License-Identifier: AGPL-3.0-or-later
import { parseReview, reviewFailure } from "./review.ts";
import { brief } from "./summary.ts";
import { Stop } from "../protocol/cancel.ts";
import { check, Fault } from "../protocol/types.ts";
import type { InferenceMeter } from "../protocol/types.ts";
import { openTurn } from "../project/client.ts";
import type { Command } from "../project/client.ts";
import type { StartSession } from "../project/ports.ts";
import type { Progress } from "../project/events.ts";
import type { Task } from "./task.ts";
import { WorkerBudget } from "./budget.ts";
import type { Artifact, Ledger, Report } from "./contracts.ts";

// One controller per delivery. Only the successful claimant may launch a worker.
export function delegation(job: Task, ledger: Ledger, launch: (meter: InferenceMeter) => StartSession,
    stop = new Stop(), observe?: (event: Progress) => void) {
    let turn: ReturnType<typeof openTurn> | undefined;
    function send(command: Command) {
        check(turn, "turn_inactive");
        turn.send(command);
    }
    async function run(): Promise<Report> {
        const previous = ledger.claim(job);
        if (previous) return previous;
        const startedAt = Date.now();
        const meter = new WorkerBudget(job.budget);
        let expired = false, active = true;
        void hull.sleep(job.budget.timeoutMs).then(() => {
            if (active) { expired = true; stop.cancel(); }
        });
        let result: Report, artifact: Artifact | undefined;
        try {
            stop.check();
            turn = openTurn(launch(meter), job.model, job.request, job.writable, stop);
            if (observe) turn.subscribe(0, e => {
                if (e.type !== "result" && e.type !== "error") observe(e);
            });
            const outcome = await turn.run();
            expired ||= meter.expired;
            check(!expired, "deadline_exceeded");
            stop.check();
            if (outcome.type === "error") throw new Fault(outcome.error);
            const { answer, patch, digest, operations } = outcome.result;
            check(meter.report().requests > 0, "usage_missing");
            check(patch.every(c => job.writable.includes(c.path)), "outside_scope");
            const toolFailures = operations.filter(o => o.phase !== "completed").length;
            if (job.taskClass === "review") {
                check(!outcome.result.omitted.length, "incomplete_context");
                check(!toolFailures, "review_tool_failed");
                const review = parseReview(answer, job.request.files);
                result = review.kind === "complete" ? { taskId: job.id, status: "completed", review } :
                    { taskId: job.id, status: "failed", error: review.kind, review };
            } else {
                result = { taskId: job.id, status: "completed", ...brief(answer), toolFailures,
                    proposal: { digest, files: patch.length } };
                artifact = { patch, digest };
            }
        } catch (e) {
            result = { taskId: job.id, status: stop.cancelled && !expired ? "cancelled" : "failed",
                error: expired ? "deadline_exceeded" : e instanceof Fault ? e.message : "worker_failed" };
        } finally {
            active = false;
            turn = undefined;
        }
        if (job.taskClass === "review" && !result.review)
            result.review = reviewFailure(result.error ?? "worker_failed", result.status === "cancelled");
        result.startedAt = startedAt;
        result.elapsedMs = Date.now() - startedAt;
        result.usage = { supervisor: job.supervisor, worker: meter.report() };
        ledger.finish(job, result, artifact);
        return result;
    }
    return { run, send };
}
