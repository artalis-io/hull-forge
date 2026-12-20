// SPDX-License-Identifier: AGPL-3.0-or-later
import { httpClient } from "hull:http-client";
import type { HttpStream, HttpStreamOptions } from "hull:http-client";
import { sseClient } from "hull:sse-client";
import { Fault, check, record } from "../protocol/types.ts";
import type { Catalog, Frame, Model, Provider, Request, Stream, Failure, InferenceMeter } from "../protocol/types.ts";
import { waiting } from "../protocol/cancel.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import { collect } from "./response.ts";
import { budget } from "../context/budget.ts";
import { admission, chatBody, decode } from "./gateway.ts";

export type Open = (method: string, url: string, options: HttpStreamOptions) => Promise<HttpStream>;
type GatewayOptions = { meter?: InferenceMeter, maxOutput?: number, maxContext?: number, confirmTarget?: (served: string) => void }
type Inspect = (event: string, fields: Record<string, unknown>) => void;
export class GatewayError extends Fault {
    readonly failure: Failure;
    constructor(failure: Failure) { super(failure.code); this.failure = failure; }
}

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
    return admission(response.status, code, wait);
}

export class HerdingSparks implements Provider {
    private host: string;
    private key: string;
    private open: Open;
    private inspect: Inspect;
    private probeTools: boolean;
    private gatewayOptions: GatewayOptions;
    private expected = new Map<string, string>();
    constructor(host: string, key: string, probeTools = false, inspect: Inspect = () => {},
        open: Open = (method, url, opts) => httpClient.async.stream(method, url, opts),
        gatewayOptions: GatewayOptions = {}) {
        check(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host), "invalid_host");
        check(/^[!-~]{1,512}$/.test(key), "missing_key");
        this.host = host;
        this.key = key;
        this.open = open;
        this.inspect = inspect;
        this.probeTools = probeTools;
        this.gatewayOptions = gatewayOptions;
    }

    private async connect(path: string, stop: Cancellation, body?: string) {
        stop.check();
        const options = {
            headers: { Authorization: "Bearer " + this.key, Accept: body ? "text/event-stream" : "application/json",
                "Content-Type": "application/json" },
            body, timeoutMs: 20000, idleTimeoutMs: 30000, lifeMs: 120000,
            maxBytes: body ? 4 * 1024 * 1024 : 256 * 1024, bufferBytes: 65536
        };
        try {
            const response = await this.open(body ? "POST" : "GET", "https://" + this.host + "/v1/" + path, options);
            if (!response) throw Error();
            if (stop.cancelled) response.close();
            stop.check();
            return response;
        } catch {
            stop.check();
            throw new GatewayError({ kind: "failure", category: "transport", code: "connect_failed", retryable: false });
        }
    }

    private async get(path: string, stop: Cancellation) {
        const response = await this.connect(path, stop);
        const off = stop.subscribe(() => response.close());
        try {
            if (response.status !== 200) throw new GatewayError(await rejection(response, stop));
            return await json(response, stop, 262144);
        } catch (e) {
            stop.check();
            if (e instanceof Fault) throw e;
            throw new GatewayError({ kind: "failure", category: "transport", code: "discovery_io", retryable: false });
        } finally { off(); response.close(); }
    }

    // A positive trial is scoped to this process, endpoint, model, route and discovered limits.
    private verified = new Set<string>();
    private async qualify(model: Model, catalog: Catalog, stop: Cancellation) {
        const signature = JSON.stringify([model, catalog.limits]);
        if (!this.verified.has(signature)) {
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
            this.verified.add(signature);
            this.inspect("probe_pass", { model: model.id, call: c });
        }
        model.tools = "yes";
    }

    async discover(stop: Cancellation, selected?: string) {
        try {
            const models = await this.get("models", stop);
            const key = await this.get("hs/key", stop);
            const catalog = catalogFrom(models, key);
            this.inspect("discovery", { catalog });
            const model = catalog.models.find(m => m.id === selected);
            if (model) {
                check(!model.hs_route, "route_not_authorized");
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
        stop.check();
        const reservation = this.gatewayOptions.meter?.reserve(request);
        if (reservation) request = { ...request, maxTokens: reservation.maxTokens };
        let settled = false;
        const body = JSON.stringify(chatBody(request));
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
                    response = await this.connect("chat/completions", stop, body);
                    if (closed) { response.close(); return null; }
                    if (response.status !== 200) return await rejection(response, stop);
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
                    if (event.done) return { kind: "failure", category: "transport",
                        code: "premature_eof", retryable: false };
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
                        model = meta.model ?? model;
                    }
                }
                const frame = pending.shift()!;
                if (reservation && frame.kind === "usage") {
                    check(!settled, "duplicate_usage");
                    reservation.settle(frame.usage);
                    settled = true;
                }
                if (reservation && frame.kind === "done") check(settled, "usage_missing");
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
                if (e instanceof GatewayError) return e.failure;
                if (e instanceof Fault) return { kind: "failure", category: "protocol", code: e.message, retryable: false };
                return { kind: "failure", category: "transport", code: "stream_io", retryable: false };
            }
        };
        return { next, close() { off(); close(); } };
    }
}
