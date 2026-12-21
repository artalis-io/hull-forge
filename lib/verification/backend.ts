// SPDX-License-Identifier: AGPL-3.0-or-later
export type Scope = { session: string, baseline: string, overlay: string }
type Request = Scope & { version: 1, operation: string, recipe: string }
export type Exchange = {
    request: Request
    handedOff?: boolean
    report?: { outcome: "reported_pass" | "reported_failure" | "inconclusive", exit: number | null, diagnostic: string }
}
export type CheckCommand = { kind: "request", recipe: string } | { kind: "report", json: string }
export type CheckStatus = "none" | "stale" | "awaiting_report" | NonNullable<Exchange["report"]>["outcome"]

// Pure session transitions. A backend must never launch a process or send a diagnostic here.
export interface VerificationBackend {
    status(saved: Exchange | undefined, scope: Scope, pending: boolean): CheckStatus
    apply(saved: Exchange | undefined, scope: Scope, pending: boolean, command: CheckCommand): Exchange
    repair(saved: Exchange | undefined, scope: Scope, pending: boolean, operation: string): {
        saved: Exchange, prompt: string
    }
}
