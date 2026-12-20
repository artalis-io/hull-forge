// SPDX-License-Identifier: AGPL-3.0-or-later
// Executable contract for a single broker-owned grant. No I/O, native authority or provider code.
import { decode, reference } from "./wire.ts";
import type { Outcome } from "./wire.ts";

export type Grant = Readonly<{
    revision: 1
    purpose: "terminal-status"
    grant: string
    operation: string
    principal: string
    source: string
    job: string
    destination: string
    deployment: string
    issuedAt: number
    expiresAt: number
}>

// Only trusted channel authentication and an independent job record can supply these fields.
export type TerminalRecord = Readonly<{
    source: string, principal: string, job: string, status: "completed" | "failed" | "cancelled"
}>
export type State = Readonly<{
    grant: string, operation: string, revoked: boolean, outcome: Exclude<Outcome, "denied">
}>
export type Proposal = Readonly<{
    destination: string, deployment: string, content: string, maxTokens: 64
}>
type Decision = { outcome: Outcome, state: State, proposal?: Proposal }

function valid(input: Grant): boolean {
    if (!input || input.revision !== 1 || input.purpose !== "terminal-status" ||
        ![input.grant, input.operation, input.principal, input.source, input.job,
            input.destination, input.deployment].every(reference) ||
        !Number.isSafeInteger(input.issuedAt) || !Number.isSafeInteger(input.expiresAt) ||
        input.issuedAt < 0 || input.expiresAt <= input.issuedAt || input.expiresAt - input.issuedAt > 600000)
        return false;
    return true;
}

export function provision(input: Grant): Grant {
    if (!valid(input)) throw new Error("invalid_grant");
    return Object.freeze({ ...input });
}

// Only use at first provisioning. A missing ledger row on recovery must deny admission.
export function initial(grant: Grant): State {
    return Object.freeze({ grant: grant.grant, operation: grant.operation, revoked: false, outcome: "unused" });
}

export function revoke(state: State): State {
    return Object.freeze({ ...state, revoked: true });
}

export function confirm(state: State): State {
    if (state.outcome !== "unconfirmed") throw new Error("no_attempt");
    return Object.freeze({ ...state, outcome: "confirmed" });
}

// Evaluate against current state at the broker's atomic admission point. Only the broker sees proposal.
// A storage implementation must commit the state and receipt before acting on the proposal.
export function decide(grant: Grant, state: State, principal: string | undefined, now: number,
    raw: unknown, evidence?: TerminalRecord): Decision {
    const denied: Decision = { outcome: "denied", state };
    const intent = decode(raw);
    if (!intent || !valid(grant) || !state || state.grant !== grant.grant || state.operation !== grant.operation ||
        !principal || principal !== grant.principal ||
        intent.grant !== grant.grant || intent.operation !== grant.operation) return denied;
    // An authenticated owner can reconcile an existing attempt even after expiry or revocation.
    if (state.outcome === "confirmed" || state.outcome === "unconfirmed")
        return { outcome: state.outcome, state };
    if (state.outcome !== "unused" || state.revoked !== false || !Number.isSafeInteger(now) ||
        now < grant.issuedAt || now >= grant.expiresAt) return denied;
    if (intent.action === "inspect") return { outcome: "unused", state };
    if (!evidence || evidence.source !== grant.source || evidence.job !== grant.job ||
        evidence.principal !== principal) return denied;
    const status = evidence.status;
    if (status !== "completed" && status !== "failed" && status !== "cancelled") return denied;
    const proposal = Object.freeze({ destination: grant.destination, deployment: grant.deployment,
        content: JSON.stringify({ status }), maxTokens: 64 as const });
    return { outcome: "unconfirmed", state: Object.freeze({ ...state, outcome: "unconfirmed" }), proposal };
}
