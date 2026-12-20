// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Cancellation } from "../protocol/cancel.ts";
import { collect } from "./response.ts";
import { check } from "../protocol/types.ts";
import type { Catalog } from "../protocol/types.ts";
import { ChatCompletions } from "./chat.ts";
import type { Open, GatewayOptions } from "./chat.ts";

// Explicit configuration avoids assuming a provider-specific discovery service.
export class Compatible extends ChatCompletions {
    private configured: Catalog;
    constructor(origin: string, model: string, window: number, output: number, open: Open, options: GatewayOptions = {}) {
        super(origin, true, undefined, open, options);
        check(Number.isSafeInteger(window) && window >= 2048 && window <= 1048576 &&
            Number.isSafeInteger(output) && output >= 128 && output < window && output <= 8192, "invalid_limits");
        this.configured = { limits: {}, models: [{ id: model, tools: "unknown", context_length: window,
            max_completion_tokens: output }] };
    }

    // A passing sample demonstrates this schema only. Never infer general schema support.
    async checkSchema(stop: Cancellation) {
        const model = this.configured.models[0];
        await this.discover(stop, model.id);
        const limit = Math.min(256, model.max_completion_tokens!);
        const stream = this.completion({ model: model.id, tools: [], maxTokens: limit, messages: [
            { role: "user", content: "Return JSON with status equal to ready." }
        ] }, stop, { type: "json_schema", json_schema: {
            name: "readiness", strict: true, schema: { type: "object", additionalProperties: false,
                required: ["status"], properties: { status: { type: "string", enum: ["ready"] } } }
        } });
        const result = await collect(stream, stop, () => {}, 0, limit);
        check("message" in result && /^\s*\{\s*"status"\s*:\s*"ready"\s*\}\s*$/.test(result.message.content),
            "schema_unverified");
    }

    protected async catalog(): Promise<Catalog> {
        return { limits: {}, models: this.configured.models.map(model => ({ ...model })) };
    }
}
