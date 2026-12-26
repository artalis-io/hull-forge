// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record, Fault } from "../protocol/types.ts";
import type { Call, Fact, Stream, Failure, Message, Usage } from "../protocol/types.ts";
import { waiting } from "../protocol/cancel.ts";
import type { Cancellation } from "../protocol/cancel.ts";

type Assistant = Extract<Message, {role:"assistant"}>
type Response = { message: Assistant, usage?: Usage } | { failure: Failure, partial: boolean }
const identifier = /^[a-zA-Z0-9_.:-]{1,128}$/;

// The adapter owns wire framing. This layer enforces one coherent assistant response.
export async function collect(stream: Stream, stop: Cancellation,
    emit: (e: Fact) => void, maxCalls: number, maxTokens: number, extended = false): Promise<Response> {
    // Reasoning and tool arguments may arrive one token per frame.
    const scale = extended ? Math.min(8, Math.max(1, Math.ceil(maxTokens / 1024))) : 1;
    let content = "", finish = "", partial = false, size = 0;
    const calls: Call[] = [];
    let usage: Usage | undefined;
    try {
        for (let count = 0; count < 2048 * scale; count++) {
            stop.check();
            const f = await waiting(stop, stream.next());
            check(f, "premature_eof");
            check(record(f));
            size += JSON.stringify(f).length;
            check(size <= 131072 * scale, "response_too_large");
            switch (f.kind) {
            case "metadata":
                check([f.id, f.model, f.route, f.routeReason, f.node, f.fallback].every(s => s === undefined ||
                    (typeof s === "string" && s.length <= 256)));
                emit({ type: "metadata", data: f });
                break;
            case "failure":
                check(["admission", "provider", "transport", "protocol", "stream"].includes(f.category));
                check(f.status === undefined || (Number.isInteger(f.status) && f.status >= 100 && f.status <= 599));
                check(typeof f.code === "string" && identifier.test(f.code) && typeof f.retryable === "boolean");
                check(f.retryAfterMs === undefined || (Number.isSafeInteger(f.retryAfterMs) && f.retryAfterMs >= 0));
                return { failure: f, partial };
            case "delta":
                check(!finish && !usage);
                check(f.text === undefined || typeof f.text === "string");
                check(f.reasoning === undefined || typeof f.reasoning === "string");
                check(f.calls === undefined || Array.isArray(f.calls));
                if (f.text) {
                    content += f.text;
                    partial = true;
                    emit({ type: "text", delta: f.text });
                }
                if (f.reasoning) partial = true;
                for (const fragment of f.calls ?? []) {
                    partial = true;
                    const i = fragment.index;
                    check(Number.isSafeInteger(i) && i >= 0, "invalid_call_index");
                    if (i >= maxCalls && !extended) {
                        // Only the next consecutive slot establishes exhaustion. A malformed
                        // or sparse index alone must not authorize a budget checkpoint.
                        check(i === maxCalls && calls.length === maxCalls &&
                            Array.from(calls).every(Boolean), "invalid_call_index");
                        throw new Fault("call_limit");
                    }
                    // Development streams may finish metering a refused batch. Never
                    // dispatch a prefix, allocate sparse overflow slots or relax frame limits.
                    if (i >= maxCalls) check(i <= calls.length && i < 128, "invalid_call_index");
                    const call = calls[i] ??= { id: "", name: "", arguments: "" };
                    if (fragment.id !== undefined) {
                        check(!call.id && typeof fragment.id === "string" && identifier.test(fragment.id));
                        call.id = fragment.id;
                    }
                    if (fragment.name !== undefined) {
                        check(!call.name && typeof fragment.name === "string" && identifier.test(fragment.name));
                        call.name = fragment.name;
                    }
                    if (fragment.args !== undefined) {
                        check(typeof fragment.args === "string");
                        call.arguments += fragment.args;
                        check(call.arguments.length <= 4096, "arguments_too_large");
                    }
                }
                break;
            case "usage":
                check(!usage && record(f.usage));
                usage = { ...f.usage };
                for (const n of [usage.prompt_tokens, usage.completion_tokens, usage.total_tokens])
                    check(n === undefined || (Number.isSafeInteger(n) && n >= 0));
                emit({ type: "usage", usage });
                if (usage.prompt_tokens !== undefined && usage.completion_tokens !== undefined &&
                    usage.total_tokens !== undefined)
                    check(usage.total_tokens >= usage.prompt_tokens + usage.completion_tokens);
                break;
            case "finish":
                check(!finish && typeof f.reason === "string" && f.reason.length > 0);
                finish = f.reason;
                partial = true;
                break;
            case "done": {
                // Consume terminal framing so the meter can account for a rejected response.
                check((usage?.completion_tokens ?? 0) <= maxTokens, "output_exhausted");
                check(finish !== "length", "output_exhausted");
                check(finish === (calls.length ? "tool_calls" : "stop"), "invalid_finish");
                const ids = new Set<string>();
                for (const call of calls) {
                    check(call && call.id && call.name && !ids.has(call.id), "invalid_call");
                    ids.add(call.id);
                }
                check(calls.length <= maxCalls, "call_limit");
                return { usage, message: { role: "assistant", content, calls, finish } };
            }
            default: check(false);
            }
        }
        throw new Fault("frame_limit");
    } finally {
        // Do not wait on a stalled producer after cancellation.
        stream.close();
    }
}
