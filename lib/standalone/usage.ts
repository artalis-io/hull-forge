// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { InferenceMeter, Request, Usage } from "../protocol/types.ts";

// Includes tool probes and compactions. A missing provider report remains visible on failures.
export class RunUsage implements InferenceMeter {
    private requests = 0;
    private settled = 0;
    private input = 0;
    private output = 0;
    reserve(request: Request) {
        this.requests++;
        let done = false;
        return { maxTokens: request.maxTokens, settle: (usage: Usage) => {
            const { prompt_tokens: input, completion_tokens: output } = usage;
            check(!done && input !== undefined && output !== undefined && Number.isSafeInteger(input) &&
                Number.isSafeInteger(output) && input >= 0 && output >= 0 && output <= request.maxTokens &&
                Number.isSafeInteger(this.input + input) && Number.isSafeInteger(this.output + output) &&
                (usage.total_tokens === undefined || usage.total_tokens >= input + output), "invalid_usage");
            done = true;
            this.settled++;
            this.input += input;
            this.output += output;
        } };
    }
    report() {
        return { requests: this.requests, unreported: this.requests - this.settled, input: this.input, output: this.output };
    }
}
