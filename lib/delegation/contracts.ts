// SPDX-License-Identifier: AGPL-3.0-or-later
export type WorkerUsage = { requests: number, input: number, output: number, total: number, reserved: number }
export type Artifact = { patch: { path: string, before: string | null, after: string }[], digest: string }
export type Identity = { id: string, key: string, fingerprint: string }
export type Report = {
    taskId: string, status: "running" | "completed" | "failed" | "cancelled",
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
