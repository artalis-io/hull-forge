// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { KeyLimits, Model, Message, Schema, Usage } from "../protocol/types.ts";

function least(...values: (number | undefined)[]) {
    const known = values.filter((x): x is number => x !== undefined);
    check(known.length && known.every(n => Number.isSafeInteger(n) && n > 0), "invalid_limits");
    return Math.min(...known);
}

export type Anchor = { model: string, count: number, tokens: number, schemas: string }

export function anchor(model: string, count: number, schemas: Schema[], usage?: Usage): Anchor | undefined {
    if (!usage) return;
    const tokens = usage.total_tokens ?? (usage.prompt_tokens !== undefined && usage.completion_tokens !== undefined
        ? usage.prompt_tokens + usage.completion_tokens : undefined);
    if (!tokens) return;
    return { model, count, tokens, schemas: JSON.stringify(schemas) };
}

export function contextWindow(model: Model, ceiling = Infinity) {
    return Math.min(least(least(model.max_model_len, model.context_length), model.model_context), ceiling);
}

export function capacity(model: Model, key: KeyLimits, requested: number, ceiling = Infinity) {
    const window = contextWindow(model, ceiling);
    const maxTokens = least(requested, least(model.max_completion_tokens, key.max_tokens));
    return { window, maxTokens, input: Math.min(window - maxTokens,
        least(window, model.max_prompt_tokens, key.max_prompt_tokens)) };
}

export function initialEstimate(messages: Message[], tools: Schema[]) {
    return Math.ceil(JSON.stringify({ messages, tools }).length / 4) + 32;
}

// psi uses the last measured response plus a heuristic tail. Only the gateway can count the templated prompt.
export function estimate(model: Model, messages: Message[], tools: Schema[], last?: Anchor) {
    const valid = last && last.model === model.id && last.schemas === JSON.stringify(tools);
    return valid
        ? last.tokens + Math.ceil(JSON.stringify(messages.slice(last.count)).length / 4) + 32
        : initialEstimate(messages, tools);
}

export function budget(model: Model, key: KeyLimits, messages: Message[], tools: Schema[], requested: number,
    last?: Anchor, ceiling?: number) {
    const { input, maxTokens } = capacity(model, key, requested, ceiling);
    const estimatedInput = estimate(model, messages, tools, last);
    check(estimatedInput <= input, "context_exhausted");
    return { estimatedInput, maxTokens };
}
