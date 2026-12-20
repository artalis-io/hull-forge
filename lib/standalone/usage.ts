// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { InferenceMeter, Request, Usage, Model, KeyLimits } from "../protocol/types.ts";

interface Campaign {
    confirmLimits(model: Model, key: KeyLimits): void
    reserve(request: Request): { finish(reason: string): void, settle(usage: Usage): void }
}

// Includes tool probes and compactions. A missing provider report remains visible on failures.
export class RunUsage implements InferenceMeter {
    // Provider labels only. Failed turns may never commit session metadata.
    readonly identities: { requested: string, served: string | null }[] = [];
    private settled = 0;
    private input = 0;
    private output = 0;
    private campaign?: Campaign;
    constructor(campaign?: Campaign) { this.campaign = campaign; }
    confirmLimits(model: Model, limits: KeyLimits) {
        this.campaign?.confirmLimits(model, limits);
    }
    reserve(request: Request) {
        const sample = this.campaign?.reserve(request);
        const identity: { requested: string, served: string | null } = { requested: request.model, served: null };
        this.identities.push(identity);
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
            this.settled++;
            this.input += input;
            this.output += output;
        } };
    }
    report() {
        return { requests: this.identities.length, unreported: this.identities.length - this.settled, input: this.input, output: this.output };
    }
}
