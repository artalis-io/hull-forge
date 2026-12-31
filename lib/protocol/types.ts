// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Cancellation } from "./cancel.ts";

export function validBearer(key: unknown): key is string {
    return typeof key === "string" && /^[!-~]{1,512}$/.test(key);
}

export type Call = { id: string, name: string, arguments: string }
export type Result = { role: "tool", callId: string, content: string, error: boolean, hint?: string }
export type Message =
    | { role: "user" | "system", content: string }
    | { role: "assistant", content: string, calls: Call[], finish: string }
    | Result
export type Schema = { name: string, description: string, parameters: Record<string, unknown> }
export type Model = {
    id: string, tools: "yes" | "no" | "unknown",
    max_model_len?: number, context_length?: number, model_context?: number,
    max_prompt_tokens?: number, max_completion_tokens?: number,
    requiredSingleTool?: boolean
    countedDeployment?: string
    reasoningEfforts?: string[]
    reasoningFields?: string[]
    hs_route?: "auto" | "cloud", hs_serves?: string
}
export type KeyLimits = {
    max_prompt_tokens?: number, max_tokens?: number, max_concurrent_streams?: number,
    require_stream?: boolean, queue?: number, tokens_per_day?: number, node_tokens_per_day?: number
}
export type ReasoningEffort = "low"
export type Catalog = { models: Model[], limits: KeyLimits }
export type Request = { model: string, messages: Message[], tools: Schema[], maxTokens: number, requireTool?: true, reasoningEffort?: ReasoningEffort }
export type Usage = { cached_tokens?: number, reasoning_tokens?: number, prompt_tokens?: number, completion_tokens?: number, total_tokens?: number }
export type Failure = {
    kind: "failure", code: string, status?: number, retryAfterMs?: number,
    category: "transport" | "provider" | "admission" | "stream" | "protocol", retryable: boolean
}
export type Frame =
    | { kind: "delta", text?: string, reasoning?: string, calls?: Array<{
        index: number, id?: string, name?: string, args?: string
    }> }
    | { kind: "metadata", model?: string, id?: string, route?: string, routeReason?: string, node?: string, fallback?: string }
    | { kind: "usage", usage: Usage }
    | { kind: "finish", reason: string }
    | { kind: "done" } | Failure
// Reserve before opening any inference stream, including provider probes.
export type TokenAllowance = { definition: string, remaining: number }
export interface InferenceMeter {
    confirmLimits?(model: Model, limits: KeyLimits): void
    reserve(request: Request): { maxTokens: number, allowance?: TokenAllowance, observeModel?(served: string): void,
        observeDelta?(textUnits: number, reasoningUnits: number, argumentUnits: number, callFragments: number): void,
        observeFinish?(reason: string): void, settle(usage: Usage): void }
}
export interface Stream {
    next(): Promise<Frame | null>
    close(): void
}
export interface Provider {
    discover(stop: Cancellation, selected?: string): Promise<Catalog>
    stream(request: Request, stop: Cancellation): Stream
}

export type State = "idle" | "preparing" | "streaming" | "backoff" | "dispatching"
    | "cancelling" | "cancelled" | "failed" | "completed"
export type Phase = "proposed" | "approval_requested" | "authorized" | "denied"
    | "started" | "completed" | "failed" | "interrupted"
export type Compaction = {
    type: "compaction", reason: "threshold" | "overflow" | "manual", through: number,
    model: string, revision: 1, summary: string, estimatedInput: number, usage?: Usage
}
export type Fact =
    | Compaction
    | { type: "state", state: State, code?: string, suspended?: true }
    | { type: "message", message: Message }
    | { type: "request", model: string, estimatedInput: number, maxTokens: number }
    | { type: "text", delta: string }
    | { type: "usage", usage: Usage }
    | { type: "provider", failure: Failure }
    | { type: "metadata", data: Extract<Frame, {kind:"metadata"}> }
    | { type: "operation", operationId: string, callId: string, name: string, phase: Phase,
        reason?: string, uncertain?: boolean, items?: number, path?: string, paths?: string[], bytes?: number, expiresAt?: number }
export type SessionEvent = Fact & {
    version: 1, sessionId: string, turn: number, attempt: number, sequence: number, at: number
}

export { Fault, check } from "./fault.ts";
export function record(x: unknown): x is Record<string, unknown> {
    return x !== null && typeof x === "object" && !Array.isArray(x);
}
