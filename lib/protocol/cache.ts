// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Usage } from "./types.ts";

// Cache reads are a subset of input, never a budget refund. Missing data stays unknown.
export function cachedInput(input: unknown, cached: unknown) {
    if (typeof input === "number" && Number.isSafeInteger(input) &&
        typeof cached === "number" && Number.isSafeInteger(cached) && cached >= 0 && cached <= input)
        return cached;
}

export type CacheCoverage = { requests: number, cachedInput: number, uncachedInput: number };

export class InputCache {
    private requests = 0;
    private cached = 0;
    private uncached = 0;

    observe(usage: Usage) {
        const input = usage.prompt_tokens;
        const cached = cachedInput(input, usage.cached_tokens);
        if (input === undefined || cached === undefined) return;
        this.requests++;
        this.cached += cached;
        this.uncached += input - cached;
    }

    report(): CacheCoverage | undefined {
        if (this.requests) return { requests: this.requests, cachedInput: this.cached, uncachedInput: this.uncached };
    }
}
