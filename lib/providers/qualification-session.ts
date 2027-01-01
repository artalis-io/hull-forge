// SPDX-License-Identifier: AGPL-3.0-or-later
// Bounded in-memory provider qualification session.
// Never persists trust state to disk or SQLite; re-qualifies on process restart
// and fails closed on any identity, deployment, credential, capability, reasoning,
// TTL, clock-rollback, or unexpected-response anomaly.
import { check } from "../protocol/types.ts";
import type { Catalog, Model, ReasoningEffort } from "../protocol/types.ts";
import { waiting } from "../protocol/cancel.ts";
import type { Cancellation } from "../protocol/cancel.ts";

export const DEFAULT_QUALIFICATION_TTL_MS = 3_600_000;
export const MAX_QUALIFICATION_TTL_MS = 14_400_000;

export type QualificationContext = {
    origin: string
    model: Model
    limits: Catalog["limits"]
    reasoningEffort?: ReasoningEffort
    credentialFingerprint?: string
    credentialExpiresAt?: number
    deploymentRecipe?: string
};

export type QualificationSessionOptions = {
    maxAgeMs?: number
    now?: () => number
};

export type QualificationStats = {
    probesExecuted: number
    probesReused: number
    invalidations: number
    activeEntries: number
    lastInvalidationReason: string | null
};

type Entry = {
    key: string
    modelId: string
    origin: string
    verifiedAt: number
    credentialExpiresAt?: number
    epoch: number
};

type InFlight = {
    epoch: number
    promise: Promise<void>
};

function canonicalLimits(l: Catalog["limits"]) {
    return {
        max_tokens: l.max_tokens ?? null,
        max_prompt_tokens: l.max_prompt_tokens ?? null,
        max_concurrent_streams: l.max_concurrent_streams ?? null,
        require_stream: l.require_stream === true,
        queue: l.queue ?? null,
        tokens_per_day: l.tokens_per_day ?? null,
        node_tokens_per_day: l.node_tokens_per_day ?? null
    };
}

function canonicalModel(m: Model) {
    return {
        id: m.id,
        hs_serves: m.hs_serves ?? null,
        hs_route: m.hs_route ?? null,
        countedDeployment: m.countedDeployment ?? null,
        requiredSingleTool: m.requiredSingleTool === true,
        reasoningEfforts: m.reasoningEfforts ? [...m.reasoningEfforts].sort() : [],
        reasoningFields: m.reasoningFields ? [...m.reasoningFields].sort() : [],
        context_length: m.context_length ?? null,
        max_model_len: m.max_model_len ?? null,
        model_context: m.model_context ?? null,
        max_prompt_tokens: m.max_prompt_tokens ?? null,
        max_completion_tokens: m.max_completion_tokens ?? null
    };
}

export function qualificationKey(ctx: QualificationContext): string {
    return JSON.stringify({
        v: 1,
        origin: ctx.origin,
        model: canonicalModel(ctx.model),
        limits: canonicalLimits(ctx.limits),
        reasoningEffort: ctx.reasoningEffort ?? null,
        credentialFingerprint: ctx.credentialFingerprint ?? null,
        deploymentRecipe: ctx.deploymentRecipe ?? null
    });
}

export class QualificationSession {
    private readonly maxAgeMs: number;
    private readonly now: () => number;
    private readonly entries = new Map<string, Entry>();
    private readonly inflight = new Map<string, InFlight>();
    private epoch = 0;
    private probesExecuted = 0;
    private probesReused = 0;
    private invalidations = 0;
    private lastInvalidationReason: string | null = null;

    constructor(options: QualificationSessionOptions = {}) {
        const maxAge = options.maxAgeMs ?? DEFAULT_QUALIFICATION_TTL_MS;
        check(typeof maxAge === "number" && Number.isSafeInteger(maxAge) &&
            maxAge >= 1 && maxAge <= MAX_QUALIFICATION_TTL_MS, "invalid_qualification_ttl");
        this.maxAgeMs = maxAge;
        this.now = options.now ?? (() => Date.now());
    }

    private isValid(entry: Entry, nowMs: number, credentialExpiresAt?: number): { ok: true, ageMs: number } | { ok: false, reason: string } {
        if (entry.epoch !== this.epoch) return { ok: false, reason: "session_invalidated" };
        if (nowMs < entry.verifiedAt) return { ok: false, reason: "clock_rollback" };
        const ageMs = nowMs - entry.verifiedAt;
        if (ageMs >= this.maxAgeMs) return { ok: false, reason: "session_expired" };
        const exp = credentialExpiresAt ?? entry.credentialExpiresAt;
        if (exp !== undefined && nowMs >= exp) return { ok: false, reason: "credential_expired" };
        return { ok: true, ageMs };
    }

    async ensure(
        ctx: QualificationContext,
        stop: Cancellation,
        probe: () => Promise<void>
    ): Promise<{ reused: boolean, ageMs: number }> {
        stop.check();
        const nowMs = this.now();
        if (ctx.credentialExpiresAt !== undefined && nowMs >= ctx.credentialExpiresAt) {
            this.invalidate("credential_expired", { modelId: ctx.model.id, origin: ctx.origin });
            check(false, "credential_expired");
        }
        const key = qualificationKey(ctx);
        const cached = this.entries.get(key);
        if (cached) {
            const valid = this.isValid(cached, nowMs, ctx.credentialExpiresAt);
            if (valid.ok) {
                this.probesReused++;
                return { reused: true, ageMs: valid.ageMs };
            }
            this.entries.delete(key);
            this.invalidations++;
            this.lastInvalidationReason = valid.reason;
        }

        const existing = this.inflight.get(key);
        if (existing && existing.epoch === this.epoch) {
            await waiting(stop, existing.promise);
            const after = this.entries.get(key);
            const checkAfter = after ? this.isValid(after, this.now(), ctx.credentialExpiresAt) : { ok: false as const, reason: "probe_invalidated" };
            if (after && checkAfter.ok) {
                this.probesReused++;
                return { reused: true, ageMs: checkAfter.ageMs };
            }
            // Invalidation occurred while waiting: fail closed and run a fresh probe.
        }

        const runEpoch = this.epoch;
        let runPromise: Promise<void>;
        runPromise = (async () => {
            this.probesExecuted++;
            await probe();
            const verifiedAt = this.now();
            if (ctx.credentialExpiresAt !== undefined && verifiedAt >= ctx.credentialExpiresAt) {
                this.invalidate("credential_expired", { modelId: ctx.model.id, origin: ctx.origin });
                check(false, "credential_expired");
            }
            if (this.epoch === runEpoch) {
                this.entries.set(key, {
                    key,
                    modelId: ctx.model.id,
                    origin: ctx.origin,
                    verifiedAt,
                    credentialExpiresAt: ctx.credentialExpiresAt,
                    epoch: runEpoch
                });
            }
        })();
        this.inflight.set(key, { epoch: runEpoch, promise: runPromise });
        try {
            await waiting(stop, runPromise);
            return { reused: false, ageMs: 0 };
        } catch (e) {
            // Probe failure must never leave stale trust behind.
            this.entries.delete(key);
            throw e;
        } finally {
            if (this.inflight.get(key)?.promise === runPromise) this.inflight.delete(key);
        }
    }

    invalidate(reason: string, scope?: { modelId?: string, origin?: string }): number {
        this.epoch++;
        this.lastInvalidationReason = reason;
        let removed = 0;
        for (const [k, entry] of this.entries) {
            if (scope?.modelId && entry.modelId !== scope.modelId) continue;
            if (scope?.origin && entry.origin !== scope.origin) continue;
            this.entries.delete(k);
            removed++;
        }
        if (removed > 0 || !scope) this.invalidations++;
        return removed;
    }

    stats(): QualificationStats {
        return {
            probesExecuted: this.probesExecuted,
            probesReused: this.probesReused,
            invalidations: this.invalidations,
            activeEntries: this.entries.size,
            lastInvalidationReason: this.lastInvalidationReason
        };
    }
}
