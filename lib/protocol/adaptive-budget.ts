// SPDX-License-Identifier: AGPL-3.0-or-later
// Experimental opt-in adaptive budget policy (disabled by default).
// Starts from a constrained base budget (e.g. Profile B: 1 probe + 2 impl + 1 reserved repair)
// and grants bounded extensions ONLY on concrete, auditable engineering signals with
// forward-progress and anti-loop guards under hard cumulative ceilings.
import { check } from "./fault.ts";

export type RecoverableToolCode =
    | "stale_revision"
    | "no_match"
    | "ambiguous_match"
    | "overlapping_edits"
    | "invalid_offset"
    | "edit_mismatch"
    | "invalid_arguments";

export const RECOVERABLE_TOOL_CODES: ReadonlySet<string> = new Set<RecoverableToolCode>([
    "stale_revision",
    "no_match",
    "ambiguous_match",
    "overlapping_edits",
    "invalid_offset",
    "edit_mismatch",
    "invalid_arguments"
]);

export type AdaptiveSignal =
    | { kind: "incomplete_source_read", path: string, eof: false, nextOffset?: number, end?: number }
    | { kind: "recoverable_tool_error", code: RecoverableToolCode, tool: string, fingerprint?: string }
    | { kind: "genuine_verification_rejection", overlayDigest: string, verified: true, accepted: false, verificationAttempt?: number }
    | { kind: "authorized_model_escalation", targetModel: string, policyAuthorized: true }
    | { kind: "model_requested_more", reason: string }
    | { kind: "infrastructure_failure", code: string };

export type AdaptiveBudgetConfig = {
    enabled: boolean
    baseRequests: number
    baseImplRequests?: number
    baseRepairRequests?: number
    baseToolCalls: number
    hardMaxRequests: number
    hardMaxImplRequests?: number
    hardMaxRepairRequests?: number
    hardMaxToolCalls: number
    hardMaxTokens: number
    hardMaxWallMs: number
    hardMaxVerifications?: number
};

export type BudgetUsageSnapshot = {
    usedRequests: number
    usedImplRequests?: number
    usedRepairRequests?: number
    usedToolCalls: number
    usedTokens: number
    usedWallMs: number
    usedVerifications?: number
};

export type ExtensionRecord = {
    seq: number
    atMs: number
    signal: AdaptiveSignal["kind"]
    evidence: string
    reason: string
    granted: boolean
    addedRequests: number
    addedImplRequests: number
    addedRepairRequests: number
    addedToolCalls: number
    newRequestCap: number
    newImplCap: number
    newRepairCap: number
    newToolCap: number
    usageAtDecision: BudgetUsageSnapshot
    consumedAfter?: BudgetUsageSnapshot
    incrementalTokens?: number
    outcome: "pending" | "accepted" | "unused" | "rejected" | "exhausted" | "cancelled" | "failed"
};

export type AdaptiveBudgetSummary = {
    enabled: boolean
    baseRequests: number
    baseImplRequests: number
    baseRepairRequests: number
    baseToolCalls: number
    currentRequestCap: number
    currentImplCap: number
    currentRepairCap: number
    currentToolCap: number
    hardMaxRequests: number
    hardMaxImplRequests: number
    hardMaxRepairRequests: number
    hardMaxToolCalls: number
    hardMaxTokens: number
    hardMaxWallMs: number
    hardMaxVerifications: number
    extensionsEvaluated: number
    extensionsGranted: number
    unusedGrants: number
    reclaimedRequests: number
    totalAddedRequests: number
    totalAddedImplRequests: number
    totalAddedRepairRequests: number
    totalAddedToolCalls: number
    totalIncrementalTokens: number
    bySignal: Record<string, { evaluated: number, granted: number, unused: number }>
    records: readonly ExtensionRecord[]
};

const SIGNAL_ALLOWANCE = {
    incomplete_source_read: { impl: 1, repair: 0, toolCalls: 2, maxGrants: 2 },
    recoverable_tool_error: { impl: 1, repair: 0, toolCalls: 2, maxGrants: 1 },
    genuine_verification_rejection: { impl: 0, repair: 1, toolCalls: 2, maxGrants: 1 },
    authorized_model_escalation: { impl: 2, repair: 0, toolCalls: 4, maxGrants: 1 }
} as const;

export function extractAdaptiveSignals(
    observations: readonly { name: string, content: string, ok: boolean }[]
): AdaptiveSignal[] {
    const signals: AdaptiveSignal[] = [];
    for (const obs of observations) {
        if (!obs.ok) {
            const code = obs.content.trim();
            if (RECOVERABLE_TOOL_CODES.has(code)) {
                signals.push({
                    kind: "recoverable_tool_error",
                    code: code as RecoverableToolCode,
                    tool: obs.name,
                    fingerprint: obs.name + ":" + code
                });
            }
            continue;
        }
        if (obs.name !== "read" && obs.name !== "read_batch") continue;
        try {
            const parsed = JSON.parse(obs.content) as unknown;
            const pages = Array.isArray(parsed) ? parsed : [parsed];
            for (const item of pages) {
                if (!item || typeof item !== "object") continue;
                const p = item as Record<string, unknown>;
                if (typeof p.path === "string" && p.eof === false &&
                    typeof p.next_offset === "number" && Number.isSafeInteger(p.next_offset) && p.next_offset > 1) {
                    const end = typeof p.end === "number" && Number.isSafeInteger(p.end) ? p.end : p.next_offset - 1;
                    signals.push({
                        kind: "incomplete_source_read",
                        path: p.path,
                        eof: false,
                        nextOffset: p.next_offset,
                        end
                    });
                }
            }
        } catch {
            // Non-JSON tool output is never treated as an extension signal.
        }
    }
    return signals;
}

export class AdaptiveBudgetController {
    readonly config: Readonly<Required<AdaptiveBudgetConfig>>;
    private currentRequestCap: number;
    private currentImplCap: number;
    private currentRepairCap: number;
    private currentToolCap: number;
    private readonly grantCounts = new Map<string, number>();
    private readonly readProgress = new Map<string, number>();
    private readonly seenToolErrors = new Set<string>();
    private readonly seenRejectedOverlays = new Set<string>();
    private readonly records: ExtensionRecord[] = [];
    private reclaimedRequests = 0;
    private readonly now: () => number;

    constructor(config: AdaptiveBudgetConfig, now: () => number = () => Date.now()) {
        const baseImpl = config.baseImplRequests ?? Math.max(1, config.baseRequests - 1);
        const baseRepair = config.baseRepairRequests ?? 0;
        const hardImpl = config.hardMaxImplRequests ?? Math.max(baseImpl, config.hardMaxRequests - 1);
        const hardRepair = config.hardMaxRepairRequests ?? Math.max(baseRepair, 2);
        const hardVerifications = config.hardMaxVerifications ?? 2;

        const full: Required<AdaptiveBudgetConfig> = {
            enabled: config.enabled,
            baseRequests: config.baseRequests,
            baseImplRequests: baseImpl,
            baseRepairRequests: baseRepair,
            baseToolCalls: config.baseToolCalls,
            hardMaxRequests: config.hardMaxRequests,
            hardMaxImplRequests: hardImpl,
            hardMaxRepairRequests: hardRepair,
            hardMaxToolCalls: config.hardMaxToolCalls,
            hardMaxTokens: config.hardMaxTokens,
            hardMaxWallMs: config.hardMaxWallMs,
            hardMaxVerifications: hardVerifications
        };

        for (const [k, v] of Object.entries(full)) {
            if (k === "enabled") continue;
            const min = (k === "baseRepairRequests" || k === "hardMaxRepairRequests") ? 0 : 1;
            check(typeof v === "number" && Number.isSafeInteger(v) && v >= min, "invalid_adaptive_budget_" + k);
        }
        check(full.hardMaxRequests >= full.baseRequests, "hard_max_requests_below_base");
        check(full.hardMaxImplRequests >= full.baseImplRequests, "hard_max_impl_below_base");
        check(full.hardMaxRepairRequests >= full.baseRepairRequests, "hard_max_repair_below_base");
        check(full.hardMaxToolCalls >= full.baseToolCalls, "hard_max_tools_below_base");

        this.config = Object.freeze(full);
        this.currentRequestCap = full.baseRequests;
        this.currentImplCap = full.baseImplRequests;
        this.currentRepairCap = full.baseRepairRequests;
        this.currentToolCap = full.baseToolCalls;
        this.now = now;
    }

    get requestCap() { return this.currentRequestCap; }
    get implRequestCap() { return this.currentImplCap; }
    get repairRequestCap() { return this.currentRepairCap; }
    get toolCallCap() { return this.currentToolCap; }
    get extensionsGranted() { return this.records.filter(r => r.granted).length; }
    history(): readonly ExtensionRecord[] {
        return this.records.map(r => ({
            ...r,
            usageAtDecision: { ...r.usageAtDecision },
            ...(r.consumedAfter ? { consumedAfter: { ...r.consumedAfter } } : {})
        }));
    }

    private describeEvidence(signal: AdaptiveSignal): string {
        switch (signal.kind) {
        case "incomplete_source_read":
            return `${signal.path}@next=${signal.nextOffset ?? 0}`;
        case "recoverable_tool_error":
            return `${signal.tool}:${signal.code}`;
        case "genuine_verification_rejection":
            return `overlay=${signal.overlayDigest.slice(0, 12)}#v${signal.verificationAttempt ?? 1}`;
        case "authorized_model_escalation":
            return `escalate:${signal.targetModel}`;
        case "model_requested_more":
            return `model_request:${signal.reason.slice(0, 64)}`;
        case "infrastructure_failure":
            return `infra:${signal.code}`;
        }
    }

    evaluate(signal: AdaptiveSignal, usage: BudgetUsageSnapshot): ExtensionRecord {
        for (const [k, v] of Object.entries(usage)) {
            if (v === undefined) continue;
            check(typeof v === "number" && Number.isSafeInteger(v) && v >= 0, "invalid_usage_" + k);
        }
        const evidence = this.describeEvidence(signal);
        const record = (
            granted: boolean,
            reason: string,
            addedImplRequests = 0,
            addedRepairRequests = 0,
            addedToolCalls = 0
        ): ExtensionRecord => {
            const entry: ExtensionRecord = {
                seq: this.records.length + 1,
                atMs: this.now(),
                signal: signal.kind,
                evidence,
                reason,
                granted,
                addedRequests: addedImplRequests + addedRepairRequests,
                addedImplRequests,
                addedRepairRequests,
                addedToolCalls,
                newRequestCap: this.currentRequestCap,
                newImplCap: this.currentImplCap,
                newRepairCap: this.currentRepairCap,
                newToolCap: this.currentToolCap,
                usageAtDecision: { ...usage },
                outcome: granted ? "pending" : "rejected"
            };
            this.records.push(entry);
            return entry;
        };

        if (!this.config.enabled) return record(false, "adaptive_budget_disabled");
        if (signal.kind === "model_requested_more") return record(false, "ungrounded_model_request_refused");
        if (signal.kind === "infrastructure_failure") return record(false, "infrastructure_failure_refused:" + signal.code);

        // Enforce hard cumulative token and wall-clock ceilings before granting.
        if (usage.usedTokens >= this.config.hardMaxTokens) return record(false, "hard_token_ceiling_reached");
        if (usage.usedWallMs >= this.config.hardMaxWallMs) return record(false, "hard_wall_ceiling_reached");

        // Validate concrete auditable evidence + forward-progress / anti-loop guards.
        if (signal.kind === "incomplete_source_read") {
            const path = signal.path.trim();
            if (!path || signal.eof !== false) return record(false, "missing_eof_evidence");
            const cursor = signal.nextOffset ?? signal.end ?? 1;
            if (!Number.isSafeInteger(cursor) || cursor < 1) return record(false, "invalid_read_cursor");
            const prev = this.readProgress.get(path) ?? 0;
            if (cursor <= prev) return record(false, "no_forward_progress_read");
        }
        if (signal.kind === "recoverable_tool_error") {
            if (!RECOVERABLE_TOOL_CODES.has(signal.code)) return record(false, "non_recoverable_tool_error");
            const fp = signal.fingerprint ?? `${signal.tool}:${signal.code}`;
            if (this.seenToolErrors.has(fp)) return record(false, "repeated_tool_error_refused");
        }
        if (signal.kind === "genuine_verification_rejection") {
            if (!signal.verified || signal.accepted || !/^[a-f0-9]{64}$/.test(signal.overlayDigest)) {
                return record(false, "invalid_verification_rejection_evidence");
            }
            if (this.seenRejectedOverlays.has(signal.overlayDigest)) {
                return record(false, "repeated_overlay_rejection_refused");
            }
            const usedVerifs = usage.usedVerifications ?? (signal.verificationAttempt ?? 1);
            if (usedVerifs >= this.config.hardMaxVerifications) {
                return record(false, "hard_verification_ceiling_reached");
            }
        }
        if (signal.kind === "authorized_model_escalation" && (!signal.policyAuthorized || !signal.targetModel.trim())) {
            return record(false, "unauthorized_escalation");
        }

        const spec = SIGNAL_ALLOWANCE[signal.kind];
        const prevGrants = this.grantCounts.get(signal.kind) ?? 0;
        if (prevGrants >= spec.maxGrants) return record(false, "signal_grant_limit_reached");

        const grossRoom = this.config.hardMaxRequests - this.currentRequestCap;
        const implRoom = this.config.hardMaxImplRequests - this.currentImplCap;
        const repairRoom = this.config.hardMaxRepairRequests - this.currentRepairCap;
        const toolRoom = this.config.hardMaxToolCalls - this.currentToolCap;

        const addImpl = Math.min(spec.impl, implRoom, grossRoom);
        const addRepair = Math.min(spec.repair, repairRoom, Math.max(0, grossRoom - addImpl));
        const addTools = Math.min(spec.toolCalls, toolRoom);
        if (addImpl + addRepair <= 0) {
            const ceiling = spec.repair > 0 && repairRoom <= 0 ? "hard_repair_ceiling_reached"
                : spec.impl > 0 && implRoom <= 0 ? "hard_impl_ceiling_reached"
                : "hard_request_ceiling_reached";
            return record(false, ceiling);
        }

        // Commit progress trackers ONLY when granted.
        if (signal.kind === "incomplete_source_read") {
            const cursor = signal.nextOffset ?? signal.end ?? 1;
            this.readProgress.set(signal.path.trim(), cursor);
        } else if (signal.kind === "recoverable_tool_error") {
            this.seenToolErrors.add(signal.fingerprint ?? `${signal.tool}:${signal.code}`);
        } else if (signal.kind === "genuine_verification_rejection") {
            this.seenRejectedOverlays.add(signal.overlayDigest);
        }

        this.currentImplCap += addImpl;
        this.currentRepairCap += addRepair;
        this.currentRequestCap += addImpl + addRepair;
        this.currentToolCap += addTools;
        this.grantCounts.set(signal.kind, prevGrants + 1);
        return record(true, "granted:" + signal.kind, addImpl, addRepair, addTools);
    }

    // Settles every pending granted extension at turn end with telescoping token
    // attribution (no double-counting) and reclaims unused granted requests so
    // unused implementation grants cannot leak into subsequent repair budgets.
    settlePending(
        outcome: "accepted" | "rejected" | "exhausted" | "cancelled" | "failed",
        consumedAfter?: BudgetUsageSnapshot,
        turnInfo?: { kind: "impl" | "repair", turnRequestsUsed: number }
    ): { reclaimedRequests: number, unusedGrants: number } {
        const pending = this.records.filter(r => r.granted && r.outcome === "pending");
        if (!pending.length) return { reclaimedRequests: 0, unusedGrants: 0 };

        // Determine how many granted requests of this turn were actually consumed.
        let unconsumedGranted = 0;
        if (turnInfo) {
            const baseTurnAllow = turnInfo.kind === "impl"
                ? this.config.baseImplRequests
                : this.config.baseRepairRequests;
            const totalGrantedThisTurn = pending.reduce(
                (s, r) => s + (turnInfo.kind === "impl" ? r.addedImplRequests : r.addedRepairRequests), 0
            );
            const neededFromGrants = Math.max(0, turnInfo.turnRequestsUsed - baseTurnAllow);
            unconsumedGranted = Math.max(0, totalGrantedThisTurn - neededFromGrants);
        }

        let reclaimed = 0;
        let unusedCount = 0;
        for (let i = 0; i < pending.length; i++) {
            const cur = pending[i];
            const next = pending[i + 1];
            if (consumedAfter) {
                cur.consumedAfter = { ...consumedAfter };
                const endTokens = next ? next.usageAtDecision.usedTokens : consumedAfter.usedTokens;
                cur.incrementalTokens = Math.max(0, endTokens - cur.usageAtDecision.usedTokens);
            }
            cur.outcome = outcome;
        }

        // Reclaim unused grants from most-recent pending grant backward so earlier
        // consumed grants remain attributed and unused trailing grants are reclaimed.
        for (let i = pending.length - 1; i >= 0 && unconsumedGranted > 0; i--) {
            const cur = pending[i];
            const grantSize = turnInfo?.kind === "impl" ? cur.addedImplRequests : cur.addedRepairRequests;
            if (grantSize > 0 && unconsumedGranted >= grantSize) {
                cur.outcome = "unused";
                cur.incrementalTokens = 0;
                unconsumedGranted -= grantSize;
                reclaimed += grantSize;
                unusedCount++;
                if (turnInfo?.kind === "impl") this.currentImplCap = Math.max(this.config.baseImplRequests, this.currentImplCap - grantSize);
                else this.currentRepairCap = Math.max(this.config.baseRepairRequests, this.currentRepairCap - grantSize);
                this.currentRequestCap = Math.max(this.config.baseRequests, this.currentRequestCap - grantSize);
                this.currentToolCap = Math.max(this.config.baseToolCalls, this.currentToolCap - cur.addedToolCalls);
            }
        }
        this.reclaimedRequests += reclaimed;
        return { reclaimedRequests: reclaimed, unusedGrants: unusedCount };
    }

    settleLast(outcome: "accepted" | "rejected" | "exhausted" | "cancelled" | "failed", consumedAfter?: BudgetUsageSnapshot) {
        const last = this.records[this.records.length - 1];
        if (!last || !last.granted || last.outcome !== "pending") return;
        last.outcome = outcome;
        if (consumedAfter) {
            last.consumedAfter = { ...consumedAfter };
            last.incrementalTokens = Math.max(0, consumedAfter.usedTokens - last.usageAtDecision.usedTokens);
        }
    }

    summary(): AdaptiveBudgetSummary {
        const bySignal: Record<string, { evaluated: number, granted: number, unused: number }> = {};
        let granted = 0, unused = 0, addedReq = 0, addedImpl = 0, addedRep = 0, addedTools = 0, incTokens = 0;
        for (const r of this.records) {
            const bucket = bySignal[r.signal] ?? (bySignal[r.signal] = { evaluated: 0, granted: 0, unused: 0 });
            bucket.evaluated++;
            if (r.granted) {
                bucket.granted++;
                granted++;
                if (r.outcome === "unused") {
                    bucket.unused++;
                    unused++;
                }
                addedReq += r.addedRequests;
                addedImpl += r.addedImplRequests;
                addedRep += r.addedRepairRequests;
                addedTools += r.addedToolCalls;
                incTokens += r.incrementalTokens ?? 0;
            }
        }
        return {
            enabled: this.config.enabled,
            baseRequests: this.config.baseRequests,
            baseImplRequests: this.config.baseImplRequests,
            baseRepairRequests: this.config.baseRepairRequests,
            baseToolCalls: this.config.baseToolCalls,
            currentRequestCap: this.currentRequestCap,
            currentImplCap: this.currentImplCap,
            currentRepairCap: this.currentRepairCap,
            currentToolCap: this.currentToolCap,
            hardMaxRequests: this.config.hardMaxRequests,
            hardMaxImplRequests: this.config.hardMaxImplRequests,
            hardMaxRepairRequests: this.config.hardMaxRepairRequests,
            hardMaxToolCalls: this.config.hardMaxToolCalls,
            hardMaxTokens: this.config.hardMaxTokens,
            hardMaxWallMs: this.config.hardMaxWallMs,
            hardMaxVerifications: this.config.hardMaxVerifications,
            extensionsEvaluated: this.records.length,
            extensionsGranted: granted,
            unusedGrants: unused,
            reclaimedRequests: this.reclaimedRequests,
            totalAddedRequests: addedReq,
            totalAddedImplRequests: addedImpl,
            totalAddedRepairRequests: addedRep,
            totalAddedToolCalls: addedTools,
            totalIncrementalTokens: incTokens,
            bySignal,
            records: this.history()
        };
    }
}
