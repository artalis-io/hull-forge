// SPDX-License-Identifier: AGPL-3.0-or-later
import { parseReview, reviewFailure } from "./review.ts";
import { finalizeProposal } from "./completion.ts";
import type { Candidate } from "./completion.ts";
import { brief, parseCompletion } from "./summary.ts";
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

export interface EditProgress {
    suspend(): string | undefined
    candidate(): Candidate
    obligations: readonly string[]
}

// One controller per delivery. Only the successful claimant may launch a worker.
export function delegation(job: Task, ledger: Ledger, launch: (meter: InferenceMeter) => StartSession,
    stop = new Stop(), observe?: (event: Progress) => void, edits?: EditProgress) {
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
        let interrupted = false, expired = false, active = true;
        void hull.sleep(job.budget.timeoutMs).then(() => {
            if (active) { expired = true; stop.cancel(); }
        });
        let result: Report, artifact: Artifact | undefined;
        try {
            stop.check();
            turn = openTurn(launch(meter), job.model, job.request, job.writable, stop);
            if (observe || edits) turn.subscribe(0, e => {
                if (e.type === "operation" && e.phase === "interrupted") interrupted = true;
                if (e.type !== "result" && e.type !== "error") observe?.(e);
            });
            const outcome = await turn.run();
            expired ||= meter.expired;
            check(!expired, "deadline_exceeded");
            stop.check();
            if (outcome.type === "error") throw new Fault(outcome.error);
            const { answer, patch, digest, operations } = outcome.result;
            check(meter.report().requests > 0, "usage_missing");
            if (!edits) check(patch.every(c => job.writable.includes(c.path)), "outside_scope");
            const failedTools = operations.filter(o => o.phase !== "completed").map(o => o.name);
            const toolFailures = failedTools.length;
            if (job.taskClass === "review") {
                check(!outcome.result.omitted.length, "incomplete_context");
                check(!toolFailures, "review_tool_failed");
                const review = parseReview(answer, job.request.files);
                result = review.kind === "complete" ? { taskId: job.id, status: "completed", review } :
                    { taskId: job.id, status: "failed", error: review.kind, review };
            } else {
                const candidate = edits?.candidate();
                const finalized = candidate ? finalizeProposal(candidate, digest, failedTools, interrupted) : undefined;
                const proposal = finalized ? finalized.artifact : { patch, digest };
                const response = edits ? parseCompletion(answer) : { failures: [], summary: brief(answer) };
                const failures = [...(finalized?.failures ?? []), ...response.failures];
                if (candidate && failures.length) {
                    result = { taskId: job.id, status: "failed", error: failures[0], completionFailures: failures,
                        privateProposal: proposal ? { digest: proposal.digest, files: proposal.patch.length } : undefined,
                        checkpoint: candidate.checkpoint, toolFailures };
                } else {
                    const summary = response.summary;
                    check(summary, "invalid_completion_response");
                    check(proposal && proposal.patch.every(c => job.writable.includes(c.path)), "outside_scope");
                    result = { taskId: job.id, status: "completed", ...summary, toolFailures,
                        // A clipped span or digest must never become a different, shorter claim.
                        citations: summary.truncated ? undefined : turn.citations(summary.summary),
                        proposal: { digest: proposal.digest, files: proposal.patch.length } };
                    artifact = proposal;
                }
            }
        } catch (e) {
            result = { taskId: job.id, status: stop.cancelled && !expired ? "cancelled" : "failed",
                error: expired ? "deadline_exceeded" : e instanceof Fault ? e.message : "worker_failed" };
        } finally {
            active = false;
            turn = undefined;
        }
        if (edits) {
            result.obligations = edits.obligations;
            if (result.status === "failed" && !interrupted && !stop.cancelled && !meter.expired &&
                meter.report().reserved === 0 && ["token_budget_exhausted", "request_budget_exhausted",
                    "output_exhausted", "round_limit", "call_limit"].includes(result.error ?? "")) {
                try {
                    const checkpoint = edits.suspend();
                    if (checkpoint) result = { ...result, status: "suspended_budget", checkpoint };
                } catch { result.error = "checkpoint_failed"; }
            }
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
