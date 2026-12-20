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
        return { id: m.id, tools: "unknown", context_length: tokenLimit(m.context_length),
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
