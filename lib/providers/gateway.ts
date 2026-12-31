// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure Chat Completions wire decoder. Hull's SSE client owns line and UTF-8 framing.
import { cachedInput } from "../protocol/cache.ts";
import { check, record } from "../protocol/types.ts";
import type { Frame, Failure, Request, TokenAllowance } from "../protocol/types.ts";

export function admission(status: number, code: string, retryAfterMs?: number): Failure {
    const temporary = (status === 429 && ["queue_full", "queue_timeout", "too_many_pending"].includes(code))
        || (status === 503 && ["draining", "service_unavailable"].includes(code));
    const category = status === 429 || status === 503 || code === "prompt_too_long" ? "admission" : "provider";
    return { kind: "failure", category, status, code, retryAfterMs, retryable: temporary };
}

function optional(x: unknown) {
    check(x == null || typeof x === "string");
    return x ?? undefined;
}

export function decode(data: string): Frame[] {
    if (data === "[DONE]") return [{ kind: "done" }];
    let doc: unknown;
    try { doc = JSON.parse(data); } catch { check(false); }
    check(record(doc));
    if (doc.error) {
        const code = record(doc.error) && typeof doc.error.code === "string" ? doc.error.code : "upstream_error";
        return [{ kind: "failure", category: "stream",
            code: /^[a-z0-9_]{1,72}$/.test(code) ? code : "upstream_error", retryable: false }];
    }
    const frames: Frame[] = [];
    if (doc.model || doc.id) frames.push({ kind: "metadata", model: optional(doc.model), id: optional(doc.id) });
    check(Array.isArray(doc.choices) && doc.choices.length <= 1);
    if (doc.choices.length) {
        const c = doc.choices[0];
        check(record(c) && (c.index === undefined || c.index === 0));
        // Some compatible servers omit the empty delta on a terminal choice.
        const d = c.delta == null && typeof c.finish_reason === "string" ? {} : c.delta;
        check(record(d) && c.message == null && c.text == null, "unsupported_choice");
        check(d.role === undefined || d.role === "assistant");
        check(d.function_call == null && d.refusal == null && d.audio == null && d.images == null, "unsupported_delta");
        check(d.tool_calls == null || Array.isArray(d.tool_calls));
        const calls = d.tool_calls?.map((t: unknown) => {
            check(record(t) && typeof t.index === "number" && (t.type === undefined || t.type === "function"));
            const fn = t.function ?? {};
            check(record(fn));
            return { index: t.index, id: optional(t.id), name: optional(fn.name), args: optional(fn.arguments) };
        });
        frames.push({ kind: "delta", text: optional(d.content), reasoning: optional(d.reasoning_content ?? d.reasoning), calls });
        if (c.finish_reason != null) {
            check(typeof c.finish_reason === "string");
            frames.push({ kind: "finish", reason: c.finish_reason });
        }
    }
    if (doc.usage != null) {
        check(record(doc.usage));
        const { prompt_tokens, completion_tokens, total_tokens } = doc.usage;
        for (const n of [prompt_tokens, completion_tokens, total_tokens])
            check(n === undefined || (typeof n === "number" && Number.isSafeInteger(n) && n >= 0));
        const promptDetails = doc.usage.prompt_tokens_details;
        const cached = cachedInput(prompt_tokens, record(promptDetails) ? promptDetails.cached_tokens : undefined);
        const details = doc.usage.completion_tokens_details;
        const reasoning = record(details) ? details.reasoning_tokens : undefined;
        const extra = typeof reasoning === "number" && Number.isSafeInteger(reasoning) && reasoning >= 0 &&
            typeof completion_tokens === "number" && reasoning <= completion_tokens ? { reasoning_tokens: reasoning } : {};
        frames.push({ kind: "usage", usage: { prompt_tokens, completion_tokens, total_tokens, ...extra,
            ...(cached === undefined ? {} : { cached_tokens: cached }) } as
            Extract<Frame, {kind:"usage"}>["usage"] });
    }
    check(doc.choices.length || doc.usage != null);
    return frames;
}

// Pure request projection for the existing /v1/chat/completions route. No credentials or I/O.
export function chatBody(request: Request, allowance?: TokenAllowance) {
    const messages = request.messages.map(m => {
        if (m.role === "tool") return { role: "tool", tool_call_id: m.callId,
            content: m.error ? JSON.stringify({ error: m.content, hint: m.hint }) : m.content };
        if (m.role === "assistant" && m.calls.length) return {
            role: "assistant", content: m.content || null,
            tool_calls: m.calls.map(c => ({ id: c.id, type: "function",
                function: { name: c.name, arguments: c.arguments } }))
        };
        return { role: m.role, content: m.content };
    });
    check(!request.requireTool || request.tools.length === 1, "invalid_tool_choice");
    check(request.reasoningEffort === undefined || request.reasoningEffort === "low", "invalid_reasoning_effort");
    return { ...(request.requireTool ? { tool_choice: "required", parallel_tool_calls: false } : {}),
        ...(request.reasoningEffort ? { reasoning_effort: request.reasoningEffort } : {}),
        model: request.model, messages,
        // Older gateways expect max_tokens. Omitting it makes unsupported admission fail closed.
        ...(allowance ? { hs_budget: { version: 1, definition: allowance.definition,
            remaining: allowance.remaining, output: request.maxTokens } } : { max_tokens: request.maxTokens }),
        stream: true, stream_options: { include_usage: true },
        tools: request.tools.length ? request.tools.map(schema => ({ type: "function", function: schema })) : undefined };
}
