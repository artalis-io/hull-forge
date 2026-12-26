// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "./types.ts";
import type { Model, Request, Usage } from "./types.ts";

// The gateway counts the final chat template. Until a valid receipt arrives
// there is no smaller safe reservation, even when the stream is interrupted.
export class TokenBudget {
    private limit: number;
    private used = 0;
    private reserved = 0;
    private model?: string;
    private definition?: string;

    constructor(limit: number) {
        check(Number.isSafeInteger(limit) && limit > 0, "invalid_token_budget");
        this.limit = limit;
    }

    confirmLimits(model: Model) {
        const definition = model.countedDeployment;
        check(definition && /^[0-9a-f]{64}$/.test(definition) && !model.hs_route && !model.hs_serves,
            "counted_budget_unavailable");
        check(!this.definition || (this.model === model.id && this.definition === definition), "deployment_changed");
        this.model = model.id;
        this.definition = definition;
    }

    reserve(request: Request) {
        const definition = this.definition;
        check(definition && this.model === request.model, "counted_budget_unavailable");
        const remaining = this.limit - this.used - this.reserved;
        const maxTokens = Math.min(request.maxTokens, remaining - 1);
        check(Number.isSafeInteger(maxTokens) && maxTokens > 0, "token_budget_exhausted");
        this.reserved = remaining;
        let done = false;
        return { maxTokens, allowance: { definition, remaining }, settle: (usage: Usage) => {
            check(!done, "duplicate_usage");
            done = true;
            const { prompt_tokens: input, completion_tokens: output } = usage;
            check(input !== undefined && output !== undefined && Number.isSafeInteger(input) &&
                Number.isSafeInteger(output) && input > 0 && output >= 0, "usage_missing");
            const total = usage.total_tokens ?? input + output;
            check(Number.isSafeInteger(total) && total >= input + output &&
                Number.isSafeInteger(this.used + total), "invalid_usage");
            this.used += total;
            this.reserved = 0;
            check(total <= remaining, "token_budget_exhausted");
            check(output <= maxTokens, "output_exhausted");
        } };
    }

    report() { return { limit: this.limit, used: this.used, reserved: this.reserved }; }
}
