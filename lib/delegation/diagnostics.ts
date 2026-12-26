// SPDX-License-Identifier: AGPL-3.0-or-later
import { cachedInput } from "../protocol/cache.ts";
import { validPath } from "../project/snapshot.ts";
import type { InferenceMeter } from "../protocol/types.ts";

// Never persist arbitrary tool names or error messages supplied by a caller or backend.
const tools = new Set(["read", "ls", "find", "grep", "edit", "write", "edit_batch"]);
const reasons = new Set([
    "unavailable", "invalid_arguments", "deny", "already_used", "approval_failed",
    "outside_selection", "missing_file", "missing_directory", "invalid_offset", "line_too_large", "too_large",
    "stale_revision", "no_match", "ambiguous_match", "unchanged", "overlapping_edits",
    "invalid_file", "file_limit", "path_conflict", "snapshot_limit", "cancelled", "outcome_unknown"
]);
const failureLimit = 8;
type Failure = { tool: string, phase: "denied" | "failed" | "interrupted", reason: string };

type Sample = {
    messages: number, maxOutput: number, startedMs: number, elapsedMs?: number,
    finish?: "length" | "stop" | "tool_calls" | "other",
    reasoningUnits: number, textUnits: number, argumentUnits: number, callFragments: number,
    input?: number, cachedInput?: number, output?: number, reasoningTokens?: number, nonReasoningTokens?: number,
    reads: number, edits: number, failedOperations: number, failures: Failure[]
};

// Local counts and fixed codes only. No raw content, arguments, IDs or paths.
export function diagnostics(now = Date.now, recordReadPaths = false) {
    type Read = { request: number, path: string, outcome: string };
    const paths: Read[] = [];
    const pending = new Map<string, Read>();
    const start = now();
    const samples: Sample[] = [];
    function measure(meter: InferenceMeter): InferenceMeter {
        return {
            confirmLimits: (model, limits) => meter.confirmLimits?.(model, limits),
            reserve(request) {
                const reservation = meter.reserve(request);
                const row: Sample = { messages: request.messages.length, maxOutput: reservation.maxTokens,
                    startedMs: now() - start, reasoningUnits: 0, textUnits: 0, argumentUnits: 0,
                    callFragments: 0, reads: 0, edits: 0, failedOperations: 0, failures: [] };
                samples.push(row);
                return {
                    maxTokens: reservation.maxTokens, allowance: reservation.allowance,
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
                        row.cachedInput = cachedInput(row.input, usage.cached_tokens);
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
    function operation(event: { type: string, name?: string, phase?: string, reason?: string, path?: string, operationId?: string }) {
        const row = samples.at(-1);
        if (!row || event.type !== "operation") return;
        const { name, phase, reason } = event;
        if (recordReadPaths && name === "read" && event.operationId) {
            if (phase === "approval_requested" && paths.length < 32 && event.path && validPath(event.path)) {
                const entry = { request: samples.length, path: event.path, outcome: "pending" };
                paths.push(entry);
                pending.set(event.operationId, entry);
            }
            if (phase === "completed" || phase === "denied" || phase === "failed" || phase === "interrupted") {
                const entry = pending.get(event.operationId);
                if (entry) entry.outcome = reason && reasons.has(reason) ? reason : phase;
                pending.delete(event.operationId);
            }
        }
        if (phase === "failed" || phase === "denied" || phase === "interrupted") {
            row.failedOperations++;
            if (row.failures.length < failureLimit) row.failures.push({
                tool: name && tools.has(name) ? name : "other", phase,
                reason: reason && reasons.has(reason) ? reason : "other"
            });
        }
        if (event.phase !== "completed") return;
        if (event.name === "read") row.reads++;
        if (event.name === "write" || event.name === "edit" || event.name === "edit_batch") row.edits++;
    }
    return { measure, operation, readPaths: () => paths.map(entry => ({ ...entry })), samples: () => samples.map(row =>
        ({ ...row, failures: row.failures.map(failure => ({ ...failure })) })) };
}
