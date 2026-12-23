// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InferenceMeter } from "../protocol/types.ts";

type Sample = {
    messages: number, maxOutput: number, startedMs: number, elapsedMs?: number,
    finish?: "length" | "stop" | "tool_calls" | "other",
    reasoningUnits: number, textUnits: number, argumentUnits: number, callFragments: number,
    input?: number, output?: number, reasoningTokens?: number, nonReasoningTokens?: number,
    reads: number, edits: number, failedOperations: number
};

// Local counts only. No raw content, tool arguments, IDs, paths or model-generated labels.
export function diagnostics(now = Date.now) {
    const start = now();
    const samples: Sample[] = [];
    function measure(meter: InferenceMeter): InferenceMeter {
        return {
            confirmLimits: (model, limits) => meter.confirmLimits?.(model, limits),
            reserve(request) {
                const reservation = meter.reserve(request);
                const row: Sample = { messages: request.messages.length, maxOutput: reservation.maxTokens,
                    startedMs: now() - start, reasoningUnits: 0, textUnits: 0, argumentUnits: 0,
                    callFragments: 0, reads: 0, edits: 0, failedOperations: 0 };
                samples.push(row);
                return {
                    maxTokens: reservation.maxTokens,
                    observeModel: model => reservation.observeModel?.(model),
                    observeFinish(reason) {
                        row.finish = reason === "length" || reason === "stop" || reason === "tool_calls" ? reason : "other";
                        reservation.observeFinish?.(reason);
                    },
                    observeDelta(text, reasoning, args, calls) {
                        row.textUnits += text;
                        row.reasoningUnits += reasoning;
                        row.argumentUnits += args;
                        row.callFragments += calls;
                        reservation.observeDelta?.(text, reasoning, args, calls);
                    },
                    settle(usage) {
                        row.elapsedMs = now() - start - row.startedMs;
                        row.input = usage.prompt_tokens;
                        row.output = usage.completion_tokens;
                        const reasoning = usage.reasoning_tokens;
                        if (row.output !== undefined && reasoning !== undefined && Number.isSafeInteger(reasoning) &&
                            reasoning >= 0 && reasoning <= row.output) {
                            row.reasoningTokens = reasoning;
                            row.nonReasoningTokens = row.output - reasoning;
                        }
                        reservation.settle(usage);
                    }
                };
            }
        };
    }
    function operation(event: { type: string, name?: string, phase?: string }) {
        const row = samples.at(-1);
        if (!row || event.type !== "operation") return;
        if (event.phase === "failed" || event.phase === "denied" || event.phase === "interrupted") row.failedOperations++;
        if (event.phase !== "completed") return;
        if (event.name === "read") row.reads++;
        if (event.name === "write" || event.name === "edit" || event.name === "edit_batch") row.edits++;
    }
    return { measure, operation, samples: () => samples.map(row => ({ ...row })) };
}
