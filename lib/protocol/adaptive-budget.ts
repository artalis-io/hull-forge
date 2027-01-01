// SPDX-License-Identifier: AGPL-3.0-or-later
// Experimental opt-in adaptive budget policy (disabled by default).
// Starts from a constrained base budget and grants bounded extensions ONLY on
// concrete, auditable protocol or verification signals under hard cumulative ceilings.
import { check } from "./fault.ts";

export type AdaptiveSignal =
    | { kind: "incomplete_source_read", path: string, eof: false }
    | { kind: "recoverable_tool_error", code: "stale_revision" | "edit_mismatch" | "invalid_arguments", tool: string }
    | { kind: "genuine_verification_rejection", overlayDigest: string, verified: true, accepted: false }
    | { kind: "authorized_model_escalation", targetModel: string, policyAuthorized: true }
    | { kind: "model_requested_more", reason: string }
    | { kind: "infrastructure_failure", code: string };

export type AdaptiveBudgetConfig = {
    enabled: boolean
    baseRequests: number
    baseToolCalls: number
    hardMaxRequests: number
    hardMaxToolCalls: number
    hardMaxTokens: number
    hardMaxWallMs: number
};

export type BudgetUsageSnapshot = {
    usedRequests: number
    usedToolCalls: number
    usedTokens: number
    usedWallMs: number
};

export type ExtensionRecord = {
    seq: number
    atMs: number
    signal: AdaptiveSignal["kind"]
    reason: string
    granted: boolean
    addedRequests: number
    addedToolCalls: number
    newRequestCap: number
    newToolCap: number
    usageAtDecision: BudgetUsageSnapshot
    outcome: "pending" | "accepted" | "rejected" | "exhausted"
};

const SIGNAL_ALLOWANCE = {
    incomplete_source_read: { requests: 1, toolCalls: 2, maxGrants: 1 },
    recoverable_tool_error: { requests: 1, toolCalls: 2, maxGrants: 1 },
    genuine_verification_rejection: { requests: 2, toolCalls: 4, maxGrants: 1 },
    authorized_model_escalation: { requests: 2, toolCalls: 4, maxGrants: 1 }
} as const;

export class AdaptiveBudgetController {
    readonly config: Readonly<AdaptiveBudgetConfig>;
    private currentRequestCap: number;
    private currentToolCap: number;
    private readonly grantCounts = new Map<string, number>();
    private readonly records: ExtensionRecord[] = [];
    private readonly now: () => number;

    constructor(config: AdaptiveBudgetConfig, now: () => number = () => Date.now()) {
        for (const [k, v] of Object.entries(config)) {
            if (k === "enabled") continue;
            check(typeof v === "number" && Number.isSafeInteger(v) && v >= 1, "invalid_adaptive_budget_" + k);
        }
        check(config.hardMaxRequests >= config.baseRequests, "hard_max_requests_below_base");
        check(config.hardMaxToolCalls >= config.baseToolCalls, "hard_max_tools_below_base");
        this.config = Object.freeze({ ...config });
        this.currentRequestCap = config.baseRequests;
        this.currentToolCap = config.baseToolCalls;
        this.now = now;
    }

    get requestCap() { return this.currentRequestCap; }
    get toolCallCap() { return this.currentToolCap; }
    get extensionsGranted() { return this.records.filter(r => r.granted).length; }
    history(): readonly ExtensionRecord[] { return this.records.map(r => ({ ...r, usageAtDecision: { ...r.usageAtDecision } })); }

    evaluate(signal: AdaptiveSignal, usage: BudgetUsageSnapshot): ExtensionRecord {
        for (const [k, v] of Object.entries(usage)) {
            check(typeof v === "number" && Number.isSafeInteger(v) && v >= 0, "invalid_usage_" + k);
        }
        const record = (granted: boolean, reason: string, addedRequests = 0, addedToolCalls = 0): ExtensionRecord => {
            const entry: ExtensionRecord = {
                seq: this.records.length + 1,
                atMs: this.now(),
                signal: signal.kind,
                reason,
                granted,
                addedRequests,
                addedToolCalls,
                newRequestCap: this.currentRequestCap,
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

        // Validate concrete auditable evidence per signal kind.
        if (signal.kind === "incomplete_source_read" && (!signal.path.trim() || signal.eof !== false)) {
            return record(false, "missing_eof_evidence");
        }
        if (signal.kind === "genuine_verification_rejection") {
            if (!signal.verified || signal.accepted || !/^[a-f0-9]{64}$/.test(signal.overlayDigest)) {
                return record(false, "invalid_verification_rejection_evidence");
            }
        }
        if (signal.kind === "authorized_model_escalation" && (!signal.policyAuthorized || !signal.targetModel.trim())) {
            return record(false, "unauthorized_escalation");
        }

        // Enforce hard cumulative token and wall-clock ceilings before granting.
        if (usage.usedTokens >= this.config.hardMaxTokens) return record(false, "hard_token_ceiling_reached");
        if (usage.usedWallMs >= this.config.hardMaxWallMs) return record(false, "hard_wall_ceiling_reached");

        const spec = SIGNAL_ALLOWANCE[signal.kind];
        const prev = this.grantCounts.get(signal.kind) ?? 0;
        if (prev >= spec.maxGrants) return record(false, "signal_grant_limit_reached");

        const reqRoom = this.config.hardMaxRequests - this.currentRequestCap;
        const toolRoom = this.config.hardMaxToolCalls - this.currentToolCap;
        const addReq = Math.min(spec.requests, reqRoom);
        const addTools = Math.min(spec.toolCalls, toolRoom);
        if (addReq <= 0) return record(false, "hard_request_ceiling_reached");

        this.currentRequestCap += addReq;
        this.currentToolCap += addTools;
        this.grantCounts.set(signal.kind, prev + 1);
        return record(true, "granted:" + signal.kind, addReq, addTools);
    }

    settleLast(outcome: "accepted" | "rejected" | "exhausted") {
        const last = this.records[this.records.length - 1];
        if (last && last.granted && last.outcome === "pending") last.outcome = outcome;
    }
}
