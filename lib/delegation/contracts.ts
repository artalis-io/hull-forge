// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CacheCoverage } from "../protocol/cache.ts";
import type { Citations } from "../protocol/citations.ts";
export type Finding = {
    code: string, path: string, line: number, severity: "low" | "medium" | "high" | "critical", message: string
}
export type ReviewResult =
    | { kind: "complete", findings: Finding[] }
    | { kind: "budget_exhausted" }
    | { kind: "invalid_output" }
    | { kind: "cancelled" }
    | { kind: "failed", reason: string }
export type WorkerUsage = { cache?: CacheCoverage, requests: number, input: number, output: number, total: number, reserved: number }
export type Artifact = { patch: { path: string, before: string | null, after: string }[], digest: string }
export type Identity = { id: string, key: string, fingerprint: string }
export type ResponseFailure = "invalid_completion_json" | "completion_not_object"
    | "missing_summary" | "invalid_summary_type" | "empty_summary"
    | "missing_questions" | "invalid_questions_type" | "invalid_question_item" | "unresolved_questions"
    | "missing_complete" | "invalid_complete_type" | "completion_not_confirmed"
export type CompletionFailure = ResponseFailure | "stale_baseline" | "missing_required_changes" | "unfinished_edit_operations"
    | "failed_non_edit_operations" | "interrupted_operation"
    | "inconsistent_overlay" | "invalid_completion_response"
    | "proposal_digest_missing" | "proposal_digest_mismatch" | "checkpoint_failed"
export type Report = {
    taskId: string, status: "running" | "suspended_budget" | "completed" | "failed" | "cancelled",
    completionFailures?: CompletionFailure[]
    privateProposal?: { digest: string, files: number }
    checkpoint?: string
    obligations?: readonly string[]
    review?: ReviewResult,
    citations?: Citations,
    startedAt?: number, elapsedMs?: number,
    error?: string, summary?: string, questions?: string[] | null,
    toolFailures?: number, truncated?: boolean,
    proposal?: { digest: string, files: number },
    usage?: { supervisor: { input: number, output: number } | null, worker: WorkerUsage }
}

export interface Ledger {
    claim(identity: Identity): Report | undefined
    finish(identity: Identity, report: Report, artifact?: Artifact): void
}
