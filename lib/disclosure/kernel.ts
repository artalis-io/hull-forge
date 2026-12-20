// SPDX-License-Identifier: AGPL-3.0-or-later
// Inputs are operator policy and adapter observations. This module has no I/O or model dependencies.
export type Release = {
    origin: "operator-session" | "worker-session" | "status-projection"
    provenance: string
    classification: "project-only" | "terminal-status"
    destination: string
    model: string
    purpose: "session-inference" | "worker-inference" | "progress"
    bodyDigest: string
}

export type ReleasePolicy = {
    revision: 1
    host: string
    model: string
    fingerprint: string
    scope: "operator" | "scoped-worker" | "status-only"
}

type Decision = { allow: false } | { allow: true, reason: "operator_session" | "operator_worker_grants" | "approved_status" }

function hash(value: unknown) {
    return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

// Plain HTTP is restricted to an explicitly port-bound loopback operator session.
export function loopback(host: string) {
    return typeof host === "string" && /^127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(host) && Number(host.slice(10)) <= 65535;
}

export function authorizeDisclosure(r: Release, p: ReleasePolicy): Decision {
    const local = p?.scope === "operator" && loopback(p.host);
    const deny = { allow: false } as const;
    if (!r || !p || p.revision !== 1 || !hash(p.fingerprint) || !hash(r.bodyDigest) ||
        typeof p.host !== "string" || (!local && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(p.host)) ||
        typeof p.model !== "string" || !/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(p.model) ||
        r.destination !== (local ? "http://" : "https://") + p.host + "/v1/chat/completions" ||
        r.model !== p.model || r.provenance !== p.fingerprint) return deny;
    if (p.scope === "operator" && r.origin === "operator-session" &&
        r.classification === "project-only" && r.purpose === "session-inference")
        return { allow: true, reason: "operator_session" };
    if (p.scope === "scoped-worker" && r.origin === "worker-session" &&
        r.classification === "project-only" && r.purpose === "worker-inference")
        return { allow: true, reason: "operator_worker_grants" };
    if (p.scope === "status-only" && r.origin === "status-projection" &&
        r.classification === "terminal-status" && r.purpose === "progress" &&
        r.bodyDigest === p.fingerprint) return { allow: true, reason: "approved_status" };
    return deny;
}
