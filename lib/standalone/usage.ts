// SPDX-License-Identifier: AGPL-3.0-or-later
import { InputCache } from "../protocol/cache.ts";
import { check } from "../protocol/types.ts";
import { contextWindow } from "../context/budget.ts";
import type { InferenceMeter, Request, Usage, Model, KeyLimits } from "../protocol/types.ts";

interface Campaign {
    confirmLimits(model: Model, key: KeyLimits): void
    reserve(request: Request): { finish(reason: string): void, settle(usage: Usage): void }
}

// Includes tool probes and compactions. A missing provider report remains visible on failures.
export class RunUsage implements InferenceMeter {
    // Provider labels only. Failed turns may never commit session metadata.
    readonly identities: { requested: string, served: string | null }[] = [];
    private cache = new InputCache();
    private settled = 0;
    private input = 0;
    private output = 0;
    private campaign?: Campaign;
    private model?: Model;
    private watched?: { request: number, tokens?: number, window?: number };
    private requestLimit: number;
    constructor(campaign?: Campaign, requestLimit = Infinity) {
        this.campaign = campaign;
        this.requestLimit = requestLimit;
    }
    get remainingRequests() { return this.requestLimit - this.identities.length; }
    confirmLimits(model: Model, limits: KeyLimits) {
        this.campaign?.confirmLimits(model, limits);
        this.model = model;
    }
    // A probe or compaction must never replace a turn's context measurement.
    watchNext(ceiling: number): Readonly<{ window?: number, tokens?: number }> {
        this.watched = { request: this.identities.length + 1,
            window: this.model ? contextWindow(this.model, ceiling) : undefined };
        return this.watched;
    }
    reserve(request: Request) {
        check(this.remainingRequests > 0, "request_budget_exhausted");
        const sample = this.campaign?.reserve(request);
        const identity: { requested: string, served: string | null } = { requested: request.model, served: null };
        this.identities.push(identity);
        const ordinal = this.identities.length;
        let done = false;
        return { maxTokens: request.maxTokens, observeFinish: sample?.finish, observeModel: (served: string) => {
            if (/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(served)) identity.served = served;
        }, settle: (usage: Usage) => {
            const { prompt_tokens: input, completion_tokens: output } = usage;
            check(!done && input !== undefined && output !== undefined && Number.isSafeInteger(input) &&
                Number.isSafeInteger(output) && input >= 0 && output >= 0 && output <= request.maxTokens &&
                Number.isSafeInteger(this.input + input) && Number.isSafeInteger(this.output + output) &&
                (usage.total_tokens === undefined || usage.total_tokens >= input + output), "invalid_usage");
            sample?.settle(usage);
            done = true;
            this.cache.observe(usage);
            this.settled++;
            this.input += input;
            this.output += output;
            if (this.watched?.request === ordinal) this.watched.tokens = usage.total_tokens ?? input + output;
        } };
    }
    report() {
        return { requestLimit: Number.isFinite(this.requestLimit) ? this.requestLimit : undefined,
            cache: this.cache.report(), requests: this.identities.length, unreported: this.identities.length - this.settled, input: this.input, output: this.output };
    }
}
