// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HttpStream, HttpStreamOptions } from "hull:http-client";
import { sseClient } from "hull:sse-client";
import { Fault, check, record } from "../protocol/types.ts";
import type { Catalog, Frame, Model, Provider, ReasoningEffort, Request, Stream, Failure, InferenceMeter } from "../protocol/types.ts";
import { waiting } from "../protocol/cancel.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import { collect } from "./response.ts";
import { budget } from "../context/budget.ts";
import { admission, chatBody, decode } from "./gateway.ts";
import { QualificationSession } from "./qualification-session.ts";

export type Open = (method: string, url: string, options: HttpStreamOptions, deployment?: string) => Promise<HttpStream>;
export type GatewayOptions = {
    meter?: InferenceMeter
    maxOutput?: number
    maxContext?: number
    reasoningEffort?: ReasoningEffort
    confirmTarget?: (served: string) => void
    qualificationSession?: QualificationSession
    credentialFingerprint?: string
    credentialExpiresAt?: number
    deploymentRecipe?: string
};
export type Inspect = (event: string, fields: Record<string, unknown>) => void;
export class GatewayError extends Fault {
    readonly failure: Failure;
    constructor(failure: Failure) { super(failure.code); this.failure = failure; }
}

async function json(response: HttpStream, stop: Cancellation, cap: number) {
    let text = "";
    while (true) {
        stop.check();
        const chunk = await waiting(stop, response.readText());
        if (chunk === null) break;
        text += chunk;
        check(text.length <= cap, "response_too_large");
    }
    try { return JSON.parse(text) as unknown; } catch { throw new Fault("invalid_json"); }
}

async function rejection(response: HttpStream, stop: Cancellation) {
    let code = "http_error";
    try {
        const body = await json(response, stop, 8192);
        if (record(body) && record(body.error) && typeof body.error.code === "string"
            && /^[a-z0-9_]{1,72}$/.test(body.error.code)) code = body.error.code;
    } catch { stop.check(); }
    const header = response.headers["retry-after"];
    const wait = header === undefined ? undefined : /^\d{1,8}$/.test(header) ? Number(header) * 1000 : 60001;
    return admission(response.status, code === "context_length_exceeded" ? "prompt_too_long" : code, wait);
}

export abstract class ChatCompletions implements Provider {
    private origin: string;
    private open: Open;
    private inspect: Inspect;
    private probeTools: boolean;
    private gatewayOptions: GatewayOptions;
    private expected = new Map<string, string>();
    private reasoning = new Map<string, ReasoningEffort>();
    private qualification: QualificationSession;
    constructor(origin: string, probeTools = false, inspect: Inspect = () => {},
        open: Open,
        gatewayOptions: GatewayOptions = {}) {
        this.origin = origin;
        check(open, "missing_transport");
        this.open = open;
        this.inspect = inspect;
        this.probeTools = probeTools;
        this.gatewayOptions = gatewayOptions;
        this.qualification = gatewayOptions.qualificationSession ?? new QualificationSession();
    }

    qualificationStats() { return this.qualification.stats(); }

    private async connect(path: string, stop: Cancellation, body?: string, deployment?: string) {
        stop.check();
        const options = { body };
        try {
            const response = await this.open(body ? "POST" : "GET", this.origin + "/v1/" + path, options, deployment);
            if (!response) throw Error();
            if (stop.cancelled) response.close();
            stop.check();
            return response;
        } catch {
            stop.check();
            throw new GatewayError({ kind: "failure", category: "transport", code: "connect_failed", retryable: false });
        }
    }

    protected async get(path: string, stop: Cancellation) {
        const response = await this.connect(path, stop);
        const off = stop.subscribe(() => response.close());
        try {
            if (response.status !== 200) throw new GatewayError(await rejection(response, stop));
            return await json(response, stop, 262144);
        } catch (e) {
            stop.check();
            this.qualification.invalidate("discovery_error", { origin: this.origin });
            if (e instanceof Fault) throw e;
            throw new GatewayError({ kind: "failure", category: "transport", code: "discovery_io", retryable: false });
        } finally { off(); response.close(); }
    }

    // In-memory bounded qualification scoped to origin, model, deployment, credential, limits, reasoning, and TTL.
    private async qualify(model: Model, catalog: Catalog, stop: Cancellation) {
        const result = await this.qualification.ensure({
            origin: this.origin,
            model,
            limits: catalog.limits,
            reasoningEffort: this.gatewayOptions.reasoningEffort,
            credentialFingerprint: this.gatewayOptions.credentialFingerprint,
            credentialExpiresAt: this.gatewayOptions.credentialExpiresAt,
            deploymentRecipe: this.gatewayOptions.deploymentRecipe
        }, stop, async () => {
            const tools = [{ name: "echo", description: "Return the input.",
                parameters: { type: "object", properties: { value: { type: "string" } }, required: ["value"] } }];
            const messages: Request["messages"] = [{ role: "user", content:
                'Call echo exactly once with value "violet". No other output.' }];
            const { maxTokens, estimatedInput } = budget(model, catalog.limits, messages, tools,
                Math.min(512, this.gatewayOptions.maxOutput ?? 512));
            check(estimatedInput + maxTokens <= (this.gatewayOptions.maxContext ?? Infinity), "context_exhausted");
            this.inspect("probe_start", { model: model.id });
            const answer = await collect(this.stream({ model: model.id, tools, messages, maxTokens }, stop),
                stop, e => { if (e.type !== "text") this.inspect("probe_frame", { data: e }); }, 1, maxTokens);
            if ("failure" in answer) throw new GatewayError(answer.failure);
            const c = answer.message.calls[0];
            check(c?.name === "echo" && /^\s*\{\s*"value"\s*:\s*"violet"\s*\}\s*$/.test(c.arguments),
                "tools_unverified");
            this.inspect("probe_pass", { model: model.id, call: c });
        });
        if (result.reused) this.inspect("probe_reused", { model: model.id, ageMs: result.ageMs });
        model.tools = "yes";
    }

    protected abstract catalog(stop: Cancellation): Promise<Catalog>;

    async discover(stop: Cancellation, selected?: string) {
        try {
            const catalog = await this.catalog(stop);
            this.inspect("discovery", { catalog });
            const model = catalog.models.find(m => m.id === selected);
            if (model) {
                this.gatewayOptions.meter?.confirmLimits?.(model, catalog.limits);
                check(!model.hs_route, "route_not_authorized");
                const effort = this.gatewayOptions.reasoningEffort;
                if (effort) {
                    check(model.reasoningEfforts?.includes(effort), "unsupported_reasoning_effort");
                    this.reasoning.set(model.id, effort);
                }
                const served = model.hs_serves ?? model.id;
                this.gatewayOptions.confirmTarget?.(served);
                this.expected.set(model.id, served);
                if (this.probeTools) await this.qualify(model, catalog, stop);
            }
            return catalog;
        } catch (e) {
            if (e instanceof GatewayError) this.inspect("discovery_error", { failure: e.failure });
            throw e;
        }
    }

    stream(request: Request, stop: Cancellation): Stream {
        return this.completion(request, stop);
    }

    protected completion(request: Request, stop: Cancellation, format?: Record<string, unknown>): Stream {
        stop.check();
        const confirmedEffort = this.reasoning.get(request.model);
        check(!this.gatewayOptions.reasoningEffort || confirmedEffort === this.gatewayOptions.reasoningEffort,
            "unsupported_reasoning_effort");
        if (confirmedEffort && !request.reasoningEffort) request = { ...request, reasoningEffort: confirmedEffort };
        const reservation = this.gatewayOptions.meter?.reserve(request);
        if (reservation) request = { ...request, maxTokens: reservation.maxTokens };
        let finished = false;
        let reported: Extract<Frame, {kind:"usage"}>["usage"] | undefined;
        const body = JSON.stringify({ ...chatBody(request, reservation?.allowance), response_format: format });
        this.inspect("inference_start", { model: request.model, maxTokens: request.maxTokens });
        let first = true;
        let closed = false, response: HttpStream | undefined;
        let events: ReturnType<typeof sseClient.events> | undefined;
        let pending: Frame[] = [];
        let id: string | undefined, model: string | undefined;
        const close = () => {
            if (closed) return;
            closed = true;
            response?.close();
            this.inspect("inference_close", { acquired: !!response });
        };
        const off = stop.subscribe(close);
        const next = async (): Promise<Frame | null> => {
            stop.check();
            if (closed) return null;
            try {
                if (!response) {
                    response = await this.connect("chat/completions", stop, body, this.expected.get(request.model));
                    if (closed) { response.close(); return null; }
                    if (response.status !== 200) {
                        const fail = await rejection(response, stop);
                        this.qualification.invalidate("http_rejection:" + fail.code, { modelId: request.model, origin: this.origin });
                        return fail;
                    }
                    const h = response.headers;
                    check(/^text\/event-stream[ \t]*(?:;|$)/i.test(h["content-type"] ?? ""), "invalid_content_type");
                    check(!h["x-hs-route"] || h["x-hs-route"] === "local", "route_mismatch");
                    events = sseClient.events(response, { maxEventBytes: 65536 });
                    return { kind: "metadata", route: h["x-hs-route"], node: h["x-hs-node"],
                        routeReason: h["x-hs-route-reason"], fallback: h["x-hs-fallback"] };
                }
                while (!pending.length) {
                    const event = await events!.next();
                    stop.check();
                    if (event.done) {
                        this.qualification.invalidate("premature_eof", { modelId: request.model, origin: this.origin });
                        return { kind: "failure", category: "transport",
                            code: "premature_eof", retryable: false };
                    }
                    pending = decode(event.value.data);
                    if (event.value.event !== "message" && pending[0]?.kind !== "failure")
                        throw new Fault("invalid_error_event");
                    if (pending[0]?.kind === "metadata") {
                        const meta = pending[0];
                        const expected = this.expected.get(request.model);
                        check(!meta.model || !expected || meta.model === expected || meta.model === request.model,
                            "model_mismatch");
                        check(!id || !meta.id || id === meta.id, "conflicting_response");
                        check(!model || !meta.model || model === meta.model, "conflicting_response");
                        if (id === meta.id && model === meta.model) pending.shift();
                        id = meta.id ?? id;
                        if (!model && meta.model) reservation?.observeModel?.(meta.model);
                        model = meta.model ?? model;
                    }
                }
                const frame = pending.shift()!;
                if (reservation) {
                    if (frame.kind === "finish") {
                        check(!finished, "duplicate_finish");
                        finished = true;
                        reservation.observeFinish?.(frame.reason);
                    } else if (frame.kind === "usage") {
                        check(finished && !reported, "invalid_usage_order");
                        reported = { ...frame.usage };
                    } else if (frame.kind === "done") {
                        // Only a terminal stream may release a durable reservation.
                        check(reported, "usage_missing");
                        reservation.settle(reported);
                        reported = undefined;
                    } else if (frame.kind === "delta") {
                        check(!finished, "delta_after_finish");
                        reservation.observeDelta?.(frame.text?.length ?? 0, frame.reasoning?.length ?? 0,
                            frame.calls?.reduce((sum, call) => sum + (call.args?.length ?? 0), 0) ?? 0,
                            frame.calls?.length ?? 0);
                    }
                }
                if (first && frame.kind === "delta" && (frame.text || frame.reasoning || frame.calls?.length)) {
                    first = false;
                    this.inspect("first_delta", { kind: frame.reasoning ? "reasoning" : frame.text ? "text" : "call" });
                }
                if (frame.kind === "finish") {
                    check(/^[A-Za-z0-9_-]{1,64}$/.test(frame.reason), "invalid_finish");
                    this.inspect("model_finish", { reason: frame.reason });
                }
                return frame;
            } catch (e) {
                stop.check();
                if (e instanceof GatewayError) {
                    this.qualification.invalidate("gateway_error:" + e.failure.code, { modelId: request.model, origin: this.origin });
                    return e.failure;
                }
                if (e instanceof Fault) {
                    this.qualification.invalidate("protocol_fault:" + e.message, { modelId: request.model, origin: this.origin });
                    return { kind: "failure", category: "protocol", code: e.message, retryable: false };
                }
                this.qualification.invalidate("stream_io", { modelId: request.model, origin: this.origin });
                return { kind: "failure", category: "transport", code: "stream_io", retryable: false };
            }
        };
        return { next, close() { off(); close(); } };
    }
}
