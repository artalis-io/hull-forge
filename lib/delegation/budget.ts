// SPDX-License-Identifier: AGPL-3.0-or-later
import { InputCache } from "../protocol/cache.ts";
import type { WorkerUsage } from "./contracts.ts";
import { initialEstimate } from "../context/budget.ts";
import { check } from "../protocol/types.ts";
import { TokenBudget } from "../protocol/token-budget.ts";
import type { Model, InferenceMeter, Request, Usage } from "../protocol/types.ts";

export type Limits = { tokens: number, requests: number, timeoutMs: number }

export function limits(tokens: number, requests: number, timeoutMs: number): Limits {
    check([tokens, requests, timeoutMs].every(n => Number.isSafeInteger(n) && n > 0) &&
        tokens <= 131072 && requests <= 16 && timeoutMs <= 180000, "invalid_budget");
    return { tokens, requests, timeoutMs };
}

// An interrupted request retains its reservation. Actual gateway accounting
// replaces the estimate before the response can produce any tool effects.
export class WorkerBudget implements InferenceMeter {
    private cache = new InputCache();
    private cap: Limits;
    private deadline: number;
    private requests = 0;
    private reserved = 0;
    private input = 0;
    private output = 0;
    private total = 0;

    constructor(cap: Limits) {
        this.cap = limits(cap.tokens, cap.requests, cap.timeoutMs);
        this.deadline = Date.now() + cap.timeoutMs;
    }

    get expired() { return Date.now() >= this.deadline; }

    private counted?: TokenBudget;
    confirmLimits(model: Model) {
        if (!this.counted && !model.countedDeployment) return;
        check(this.counted || !this.requests, "deployment_changed");
        this.counted ??= new TokenBudget(this.cap.tokens);
        this.counted.confirmLimits(model);
    }

    reserve(request: Request) {
        check(!this.expired, "deadline_exceeded");
        check(this.requests < this.cap.requests, "request_budget_exhausted");
        const guard = this.counted?.reserve(request);
        const estimate = guard ? 0 : initialEstimate(request.messages, request.tools);
        const maxTokens = guard?.maxTokens ?? Math.min(request.maxTokens, this.cap.tokens - this.total - this.reserved - estimate);
        check(maxTokens > 0, "token_budget_exhausted");
        this.requests++;
        const charge = guard?.allowance.remaining ?? estimate + maxTokens;
        this.reserved += charge;
        let settled = false;
        return { maxTokens, allowance: guard?.allowance, settle: (usage: Usage) => {
            check(!settled, "duplicate_usage");
            const { prompt_tokens: input, completion_tokens: output, total_tokens } = usage;
            check(input !== undefined && output !== undefined && Number.isSafeInteger(input) &&
                Number.isSafeInteger(output) && input > 0 && output >= 0, "usage_missing");
            const total = total_tokens ?? input + output;
            check(Number.isSafeInteger(total) && total >= input + output, "invalid_usage");
            settled = true;
            this.cache.observe(usage);
            this.reserved -= charge;
            this.input += input;
            this.output += output;
            this.total += total;
            guard?.settle(usage);
            check(this.total + this.reserved <= this.cap.tokens, "token_budget_exhausted");
            check(output <= maxTokens, "output_exhausted");
            check(!this.expired, "deadline_exceeded");
        } };
    }

    report(): WorkerUsage {
        return { cache: this.cache.report(), requests: this.requests, input: this.input, output: this.output, total: this.total, reserved: this.reserved };
    }
}
