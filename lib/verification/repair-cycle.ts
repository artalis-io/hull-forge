// SPDX-License-Identifier: AGPL-3.0-or-later
// Bounded single-cycle verification-driven repair policy (experimental, opt-in).
// Pure contract: no I/O, no host execution, untrusted diagnostics always sanitized.
import { check } from "../protocol/fault.ts";
import { boundedFailureExcerpt } from "./records.ts";

export type RepairProfile = "none" | "reserved-3+1" | "extended-4+2";
export type QualificationSessionMode = "shared-session" | "two-process";

export type ProfileBudgetBreakdown = {
    profile: RepairProfile
    sessionMode: QualificationSessionMode
    label: string
    implProbeRequests: number
    implTaskRequests: number
    implGrossRequests: number
    implToolCalls: number
    repairProbeRequests: number
    repairTaskRequests: number
    repairGrossRequests: number
    repairToolCalls: number
    maxCumulativeGrossRequests: number
    maxCumulativeTaskRequests: number
    maxCumulativeToolCalls: number
};

export type VerificationOutcome =
    | "accepted"
    | "candidate_rejected"
    | "verifier_infra_failure"
    | "quota_refusal";

export type VmCheckResult = {
    ok: boolean
    passed: boolean
    outcome?: string
    stderr?: string
};

export type CumulativeBudget = {
    maxTotalRequests: number
    maxTotalTokens: number
    maxTotalToolCalls: number
    maxTotalWallMs: number
    usedRequests: number
    usedTokens: number
    usedToolCalls: number
    usedWallMs: number
};

export type RepairDecision =
    | { trigger: false, reason: string }
    | {
        trigger: true
        boundOverlayDigest: string
        sanitizedDiagnostic: string
        clipped: boolean
        repairProbeRequests: number
        repairTaskRequests: number
        repairRequests: number
        repairToolCalls: number
        repairTimeoutMs: number
    };

export type RepairSettlement = {
    accepted: boolean
    status:
        | "repaired_accepted"
        | "repaired_rejected"
        | "repair_infra_failure"
        | "repair_quota_refusal"
        | "stale_overlay_refused"
        | "oracle_tampering_refused"
        | "tests_weakened_refused"
    boundOverlayDigest: string
    repairedOverlayDigest: string
    detail?: string
};

export function profileBudget(
    profile: RepairProfile,
    sessionMode: QualificationSessionMode = "shared-session"
): ProfileBudgetBreakdown {
    const repairProbe = profile === "none" ? 0 : sessionMode === "shared-session" ? 0 : 1;
    if (profile === "reserved-3+1") {
        const implProbe = 1, implTask = 2, repairTask = 1;
        return {
            profile, sessionMode,
            label: sessionMode === "shared-session"
                ? "reserved-3+1 (4 gross = 1 probe + 2 impl + 1 repair)"
                : "reserved-3+1-two-process (5 gross = 2 probes + 2 impl + 1 repair)",
            implProbeRequests: implProbe, implTaskRequests: implTask,
            implGrossRequests: implProbe + implTask, implToolCalls: 6,
            repairProbeRequests: repairProbe, repairTaskRequests: repairTask,
            repairGrossRequests: repairProbe + repairTask, repairToolCalls: 2,
            maxCumulativeGrossRequests: implProbe + implTask + repairProbe + repairTask,
            maxCumulativeTaskRequests: implTask + repairTask,
            maxCumulativeToolCalls: 8
        };
    }
    if (profile === "extended-4+2") {
        const implProbe = 1, implTask = 3, repairTask = 2;
        return {
            profile, sessionMode,
            label: sessionMode === "shared-session"
                ? "extended-4+2 (6 gross = 1 probe + 3 impl + 2 repair)"
                : "extended-4+2-two-process (7 gross = 2 probes + 3 impl + 2 repair)",
            implProbeRequests: implProbe, implTaskRequests: implTask,
            implGrossRequests: implProbe + implTask, implToolCalls: 8,
            repairProbeRequests: repairProbe, repairTaskRequests: repairTask,
            repairGrossRequests: repairProbe + repairTask, repairToolCalls: 4,
            maxCumulativeGrossRequests: implProbe + implTask + repairProbe + repairTask,
            maxCumulativeTaskRequests: implTask + repairTask,
            maxCumulativeToolCalls: 12
        };
    }
    return {
        profile: "none", sessionMode,
        label: "control-4x8 (4 gross = 1 probe + 3 impl + 0 repair)",
        implProbeRequests: 1, implTaskRequests: 3, implGrossRequests: 4, implToolCalls: 8,
        repairProbeRequests: 0, repairTaskRequests: 0, repairGrossRequests: 0, repairToolCalls: 0,
        maxCumulativeGrossRequests: 4, maxCumulativeTaskRequests: 3, maxCumulativeToolCalls: 8
    };
}

export function classifyVerificationOutcome(oracle: VmCheckResult | null, existing: VmCheckResult | null): VerificationOutcome {
    if (!oracle || !existing) return "verifier_infra_failure";
    const errText = (oracle.stderr ?? "") + "\n" + (existing.stderr ?? "");
    if (!oracle.ok || !existing.ok) {
        return errText.includes("over_quota") ? "quota_refusal" : "verifier_infra_failure";
    }
    const oracleAccepted = oracle.passed && oracle.outcome === "accepted";
    const existingAccepted = existing.passed && existing.outcome === "accepted";
    return oracleAccepted && existingAccepted ? "accepted" : "candidate_rejected";
}

export function planBoundedRepair(
    profile: RepairProfile,
    outcome: VerificationOutcome,
    overlayDigest: string,
    untrustedDiagnostic: string,
    budget: CumulativeBudget,
    alreadyRepaired: boolean,
    maxDiagnosticChars = 1024,
    sessionMode: QualificationSessionMode = "two-process",
    expectedOverlayDigest?: string
): RepairDecision {
    if (profile === "none") return { trigger: false, reason: "repair_disabled" };
    if (alreadyRepaired) return { trigger: false, reason: "repair_limit_reached" };
    if (outcome !== "candidate_rejected") return { trigger: false, reason: "not_candidate_rejection:" + outcome };
    if (!/^[a-f0-9]{64}$/.test(overlayDigest)) return { trigger: false, reason: "invalid_overlay_digest" };
    if (expectedOverlayDigest !== undefined && expectedOverlayDigest !== overlayDigest) {
        return { trigger: false, reason: "stale_overlay_digest" };
    }

    for (const [k, v] of Object.entries(budget)) {
        check(typeof v === "number" && Number.isSafeInteger(v) && v >= 0, "invalid_budget_" + k);
    }
    const spec = profileBudget(profile, sessionMode);
    const remReq = budget.maxTotalRequests - budget.usedRequests;
    const remTok = budget.maxTotalTokens - budget.usedTokens;
    const remTools = budget.maxTotalToolCalls - budget.usedToolCalls;
    const remWall = budget.maxTotalWallMs - budget.usedWallMs;
    if (remReq < spec.repairGrossRequests) return { trigger: false, reason: "request_budget_exhausted" };
    if (remTok <= 0) return { trigger: false, reason: "token_budget_exhausted" };
    if (remTools < 1) return { trigger: false, reason: "tool_budget_exhausted" };
    if (remWall < 5000) return { trigger: false, reason: "wall_budget_exhausted" };

    const excerpt = boundedFailureExcerpt(untrustedDiagnostic, maxDiagnosticChars);
    if (!excerpt) return { trigger: false, reason: "unsafe_or_empty_diagnostic" };

    return {
        trigger: true,
        boundOverlayDigest: overlayDigest,
        sanitizedDiagnostic: excerpt.text,
        clipped: excerpt.clipped,
        repairProbeRequests: spec.repairProbeRequests,
        repairTaskRequests: spec.repairTaskRequests,
        repairRequests: spec.repairGrossRequests,
        repairToolCalls: Math.min(spec.repairToolCalls, remTools),
        repairTimeoutMs: remWall
    };
}

export function verifyNoTestWeakening(
    beforeCounts: Readonly<Record<string, number>>,
    afterCounts: Readonly<Record<string, number>>,
    category: string
): { ok: true } | { ok: false, reason: string, path: string } {
    for (const [path, before] of Object.entries(beforeCounts)) {
        const after = afterCounts[path] ?? 0;
        if (after < before) return { ok: false, reason: "tests_weakened", path };
        if (category === "test_creation" && after <= before) return { ok: false, reason: "missing_new_test", path };
    }
    return { ok: true };
}

export function settleRepairAttempt(input: {
    boundOverlayDigest: string
    expectedOverlayDigest: string
    repairedOverlayDigest: string
    modifiedPaths: readonly string[]
    writablePaths: readonly string[]
    oraclePaths: readonly string[]
    beforeTestCounts: Readonly<Record<string, number>>
    afterTestCounts: Readonly<Record<string, number>>
    category: string
    repairedOracle: VmCheckResult | null
    repairedExisting: VmCheckResult | null
}): RepairSettlement {
    const base = {
        boundOverlayDigest: input.boundOverlayDigest,
        repairedOverlayDigest: input.repairedOverlayDigest
    };
    if (input.boundOverlayDigest !== input.expectedOverlayDigest || !/^[a-f0-9]{64}$/.test(input.repairedOverlayDigest)) {
        return { ...base, accepted: false, status: "stale_overlay_refused", detail: "overlay_identity_mismatch" };
    }
    const oracleSet = new Set(input.oraclePaths);
    const writableSet = new Set(input.writablePaths);
    for (const path of input.modifiedPaths) {
        if (oracleSet.has(path) || !writableSet.has(path)) {
            return { ...base, accepted: false, status: "oracle_tampering_refused", detail: path };
        }
    }
    const nonWeak = verifyNoTestWeakening(input.beforeTestCounts, input.afterTestCounts, input.category);
    if (!nonWeak.ok) {
        return { ...base, accepted: false, status: "tests_weakened_refused", detail: nonWeak.reason + ":" + nonWeak.path };
    }
    const outcome = classifyVerificationOutcome(input.repairedOracle, input.repairedExisting);
    if (outcome === "accepted") return { ...base, accepted: true, status: "repaired_accepted" };
    if (outcome === "quota_refusal") return { ...base, accepted: false, status: "repair_quota_refusal" };
    if (outcome === "verifier_infra_failure") return { ...base, accepted: false, status: "repair_infra_failure" };
    return { ...base, accepted: false, status: "repaired_rejected" };
}
