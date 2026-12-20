// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";

export function digest(data: string) {
    return encoding.hex.encode(crypto.sha256(data));
}

// No free text, identifiers, path refs or worker-supplied descriptions cross this boundary.
export function frontierStatus(status: unknown) {
    check(status === "completed" || status === "failed" || status === "cancelled", "invalid_status");
    return JSON.stringify({ status });
}

export type Grant = {
    host: string, model: string, fingerprint: string,
    scope: "scoped-worker" | "status-only", approvedBody?: string
}

export function authorize(grant: Grant, url: string, body: unknown) {
    check(url === "https://" + grant.host + "/v1/chat/completions" && typeof body === "string", "destination_denied");
    const request = JSON.parse(body);
    check(request.model === grant.model && Array.isArray(request.messages), "model_denied");
    check(grant.scope === "scoped-worker" || (grant.scope === "status-only" &&
        grant.approvedBody === body && JSON.stringify(request) === body && request.messages.length === 1 && request.messages[0].role === "user" &&
        ["completed", "failed", "cancelled"].some(s => request.messages[0].content === frontierStatus(s)) &&
        Object.keys(request.messages[0]).sort().join() === "content,role" &&
        Object.keys(request).sort().join() === "max_tokens,messages,model,stream,stream_options" &&
        request.stream === true && JSON.stringify(request.stream_options) === '{"include_usage":true}' &&
        Number.isSafeInteger(request.max_tokens)), "disclosure_denied");
    return {
        version: 1, host: grant.host, model: grant.model, grant: grant.fingerprint,
        scope: grant.scope, reason: grant.scope === "scoped-worker" ? "operator_worker_grants" : "approved_status",
        bodyDigest: digest(body), bytes: encoding.utf8.encode(body).length,
        messages: request.messages.map((m: unknown) => digest(JSON.stringify(m))),
        tools: request.tools ? digest(JSON.stringify(request.tools)) : null
    };
}
export type Receipt = ReturnType<typeof authorize>
