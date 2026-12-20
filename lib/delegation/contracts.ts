// SPDX-License-Identifier: AGPL-3.0-or-later
export type Finding = {
    code: string, path: string, line: number, severity: "low" | "medium" | "high" | "critical", message: string
}
export type ReviewResult =
    | { kind: "complete", findings: Finding[] }
    | { kind: "budget_exhausted" }
    | { kind: "invalid_output" }
    | { kind: "cancelled" }
    | { kind: "failed", reason: string }
export type WorkerUsage = { requests: number, input: number, output: number, total: number, reserved: number }
export type Artifact = { patch: { path: string, before: string | null, after: string }[], digest: string }
export type Identity = { id: string, key: string, fingerprint: string }
export type Report = {
    taskId: string, status: "running" | "completed" | "failed" | "cancelled",
    review?: ReviewResult,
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
