// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Cancellation } from "../protocol/cancel.ts";

// An operator recipe covers the complete toolchain, child policy, expected checks,
// environment, effects and bounds. Forge never turns selected files into a tree grant.
export type Prepared = Readonly<{
    operation: string, workspace: string, tree: string, overlay: string, recipe: string,
    policy: string, toolchain: string, intent: string, expires: number,
    expected: readonly string[]
}>
export type Terminal = {
    operation: string, intent: string, tree: string, overlay: string, recipe: string,
    reason: "exit" | "cancelled" | "timeout" | "resource" | "launch_error",
    exit: number, signal: string | null, cleaned: boolean, truncated: boolean,
    checks: { id: string, passed: boolean }[]
}
export type Observation = { kind: "running" | "uncertain" } | { kind: "terminal", receipt: Terminal }
export interface DevelopmentJobs {
    // The trusted backend validates the opaque grant and consumes it atomically.
    // Submission is idempotent by operation and exact intent. No automatic retry.
    submit(operation: string, intent: string, grant: string): Promise<Observation>
    reconcile(operation: string, intent: string): Promise<Observation>
    cancel(operation: string, intent: string): Promise<void>
}

export const unavailable = { outcome: "blocked_environment", reason: "hull_development_jobs_unavailable" } as const;

export function assess(plan: Prepared, observation: Observation, current: { tree: string, overlay: string }) {
    const kind = observation?.kind;
    if (kind !== "terminal") return kind === "running" ? "running" : "uncertain";
    const r = observation.receipt;
    if (!r || r.operation !== plan.operation || r.intent !== plan.intent || r.recipe !== plan.recipe ||
        r.tree !== plan.tree || r.overlay !== plan.overlay || r.cleaned !== true) return "uncertain";
    if (current.tree !== plan.tree || current.overlay !== plan.overlay) return "stale";
    if (r.reason === "cancelled") return "cancelled";
    if (r.reason !== "exit" || r.signal !== null || r.truncated !== false ||
        !Number.isSafeInteger(r.exit) || r.exit < 0 || !plan.expected.length ||
        !Array.isArray(r.checks) || r.checks.length !== plan.expected.length) return "inconclusive";
    const pending = new Set(plan.expected);
    if (pending.size !== plan.expected.length) return "inconclusive";
    for (const result of r.checks) {
        if (!result?.id || !pending.delete(result.id) || typeof result.passed !== "boolean") return "inconclusive";
    }
    if (r.checks.some(c => !c.passed)) return "rejected";
    return r.exit === 0 ? "accepted" : "inconclusive";
}

// Observe after a lost response. Reopening an existing job never calls submit.
export async function verifyJob(backend: DevelopmentJobs | undefined, prepared: Prepared,
    current: () => { tree: string, overlay: string }, stop: Cancellation,
    action: { kind: "observe" } | { kind: "start", grant: string }) {
    if (!backend) return unavailable;
    const plan = { ...prepared, expected: [...prepared.expected] };
    const { operation, intent } = plan;
    check(operation && intent && plan.workspace && plan.policy && plan.toolchain &&
        [plan.tree, plan.overlay, plan.recipe].every(x => /^[0-9a-f]{64}$/.test(x)) &&
        plan.expected.length && plan.expected.every(c => c) && new Set(plan.expected).size === plan.expected.length,
        "invalid_build_plan");
    const kind = action?.kind;
    check(kind === "start" || kind === "observe", "invalid_job_action");
    const grant = kind === "start" ? action.grant : "";
    if (kind === "start") {
        const before = current();
        if (before.tree !== plan.tree || before.overlay !== plan.overlay) return { outcome: "stale" as const };
        if (stop.cancelled) return { outcome: "cancelled" as const };
        check(typeof grant === "string" && grant.length > 0 && Number.isSafeInteger(plan.expires) && plan.expires > Date.now(), "approval_required");
    }
    // A read-only observer has no implicit permission to cancel the underlying build.
    if (stop.cancelled) return { outcome: "cancelled" as const };
    const off = kind === "start"
        ? stop.subscribe(() => { void backend.cancel(operation, intent).catch(() => {}); })
        : () => {};
    try {
        const result = await (kind === "observe" ? backend.reconcile(operation, intent) :
            backend.submit(operation, intent, grant));
        const outcome = assess(plan, result, current());
        if (stop.cancelled && outcome !== "cancelled") return { outcome: "uncertain" as const };
        return { outcome };
    } catch { return { outcome: "uncertain" as const }; }
    finally { off(); }
}
