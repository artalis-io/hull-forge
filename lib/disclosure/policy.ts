// SPDX-License-Identifier: AGPL-3.0-or-later
import { authorizeDisclosure } from "./kernel.ts";
import type { Release, ReleasePolicy } from "./kernel.ts";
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

export type Grant = ReleasePolicy & (
    { scope: "operator" | "scoped-worker", session: string } |
    { scope: "status-only", approvedBody: string }
)

function projection(body: string, model: string, maxTokens: number) {
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096) return false;
    return ["completed", "failed", "cancelled"].some(status => body === JSON.stringify({
        model, messages: [{ role: "user", content: frontierStatus(status) }],
        max_tokens: maxTokens, stream: true, stream_options: { include_usage: true }
    }));
}

export function authorize(grant: Grant, url: string, body: unknown) {
    check(typeof body === "string", "disclosure_denied");
    const request = JSON.parse(body);
    check(request && Array.isArray(request.messages) && request.messages.length, "disclosure_denied");
    const bodyDigest = digest(body);
    const target = { destination: url, model: request.model, bodyDigest };
    let release: Release;
    if (grant.scope === "status-only") {
        check(grant.approvedBody === body && projection(body, request.model, request.max_tokens), "disclosure_denied");
        release = { ...target, origin: "status-projection", provenance: digest(grant.approvedBody),
            classification: "terminal-status", purpose: "progress" };
    } else if (grant.scope === "operator") {
        release = { ...target, origin: "operator-session", provenance: grant.session,
            classification: "project-only", purpose: "session-inference" };
    } else {
        release = { ...target, origin: "worker-session", provenance: grant.session,
            classification: "project-only", purpose: "worker-inference" };
    }
    const decision = authorizeDisclosure(release, grant);
    check(decision.allow, "disclosure_denied");
    return {
        version: 3, policyRevision: grant.revision, host: grant.host, model: grant.model, grant: grant.fingerprint,
        scope: grant.scope, reason: decision.reason, origin: release.origin, classification: release.classification,
        purpose: release.purpose, bodyDigest, bytes: encoding.utf8.encode(body).length,
        messages: request.messages.map((m: unknown) => digest(JSON.stringify(m))),
        tools: request.tools ? digest(JSON.stringify(request.tools)) : null
    };
}
export type Receipt = ReturnType<typeof authorize>
