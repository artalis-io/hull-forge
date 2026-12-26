// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import type { Catalog, Model } from "../protocol/types.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import { ChatCompletions } from "./chat.ts";
import type { Open, GatewayOptions, Inspect } from "./chat.ts";
export type { Open } from "./chat.ts";
export { GatewayError } from "./chat.ts";

function tokenLimit(n: unknown) {
    if (n === undefined) return;
    check(typeof n === "number" && Number.isSafeInteger(n) && n > 0, "invalid_limits");
    return n;
}

// Presence is discovery evidence only. Never copy arbitrary provider metadata into requests.
function reasoningFields(model: Record<string, unknown>) {
    const found = new Set<string>();
    for (const field of ["reasoning", "reasoning_effort", "reasoning_budget", "reasoning_budget_tokens",
        "max_reasoning_tokens", "thinking", "thinking_budget", "enable_thinking", "supports_reasoning"]) {
        if (Object.hasOwn(model, field)) found.add(field);
        for (const group of ["capabilities", "supported_parameters", "parameters", "features"]) {
            const values = model[group];
            if (record(values) && Object.hasOwn(values, field) || Array.isArray(values) && values.includes(field))
                found.add(group + "." + field);
        }
    }
    return [...found];
}

export function catalogFrom(list: unknown, key: unknown): Catalog {
    check(record(list) && Array.isArray(list.data) && record(key) && record(key.limits), "invalid_catalog");
    const l = key.limits;
    const ids = new Set<string>();
    const models: Model[] = list.data.map((m: unknown) => {
        check(record(m) && typeof m.id === "string" && /^[\w./:@-]{1,160}$/.test(m.id) && !ids.has(m.id),
            "invalid_model");
        ids.add(m.id);
        check(m.hs_serves === undefined || (typeof m.hs_serves === "string" &&
            /^[\w./:@-]{1,160}$/.test(m.hs_serves)), "invalid_model");
        check(m.hs_route === undefined || m.hs_route === "auto" || m.hs_route === "cloud", "invalid_route");
        const counted = m.hs_token_budget;
        const countedDeployment = record(counted) && counted.version === 1 && typeof counted.definition === "string" &&
            /^[0-9a-f]{64}$/.test(counted.definition) && !m.hs_route && !m.hs_serves ? counted.definition : undefined;
        const reasoning = m.hs_reasoning;
        const low = !m.hs_route && !m.hs_serves && record(reasoning) && reasoning.version === 1 && Array.isArray(reasoning.efforts) &&
            reasoning.efforts.includes("low");
        const choice = m.hs_tool_choice;
        const requiredSingleTool = record(choice) && choice.version === 1 && choice.required_single === true;
        return { id: m.id, tools: "unknown", ...(requiredSingleTool ? { requiredSingleTool } : {}),
            ...(countedDeployment ? { countedDeployment } : {}), ...(low ? { reasoningEfforts: ["low"] } : {}),
            reasoningFields: reasoningFields(m), context_length: tokenLimit(m.context_length),
            max_model_len: tokenLimit(m.max_model_len), model_context: tokenLimit(m.model_context),
            max_prompt_tokens: tokenLimit(m.max_prompt_tokens), max_completion_tokens: tokenLimit(m.max_completion_tokens),
            hs_route: m.hs_route, hs_serves: typeof m.hs_serves === "string" ? m.hs_serves : undefined };
    });
    return { models, limits: { max_tokens: tokenLimit(l.max_tokens), max_prompt_tokens: tokenLimit(l.max_prompt_tokens),
        max_concurrent_streams: tokenLimit(l.max_concurrent_streams), require_stream: l.require_stream === true,
        queue: l.queue === 0 ? 0 : tokenLimit(l.queue), tokens_per_day: tokenLimit(l.tokens_per_day),
        node_tokens_per_day: tokenLimit(l.node_tokens_per_day) } };
}

export class HerdingSparks extends ChatCompletions {
    constructor(host: string, probeTools = false, inspect: Inspect = () => {}, open: Open, options: GatewayOptions = {}) {
        super("https://" + host, probeTools, inspect, open, options);
        check(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host), "invalid_host");
    }

    protected async catalog(stop: Cancellation) {
        return catalogFrom(await this.get("models", stop), await this.get("hs/key", stop));
    }
}
