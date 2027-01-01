// SPDX-License-Identifier: AGPL-3.0-or-later
import { httpClient } from "hull:http-client";
import { check, validBearer } from "../protocol/types.ts";
import { loopback } from "../disclosure/kernel.ts";
import { authority } from "../disclosure/authority.ts";
import type { Authorization, Proposal } from "../disclosure/authority.ts";
import type { Grant } from "../disclosure/policy.ts";
import type { receipts } from "../disclosure/receipts.ts";
import type { Open } from "../providers/herding.ts";

type Reserve = ReturnType<typeof receipts>["reserve"];

export const DEFAULT_CONNECT_TIMEOUT_MS = 20000;
export const DEFAULT_IDLE_TIMEOUT_MS = 30000;
export const DEFAULT_STREAM_LIFE_MS = 120000;
export const MAX_STREAM_LIFE_MS = 240000;

export type StreamLimits = {
    maxLifeMs?: number
    deadlineAt?: () => number | undefined
    now?: () => number
};

export function streamTimeouts(limits?: StreamLimits) {
    const cap = limits?.maxLifeMs ?? DEFAULT_STREAM_LIFE_MS;
    check(Number.isSafeInteger(cap) && cap >= 1000 && cap <= MAX_STREAM_LIFE_MS, "invalid_stream_life");
    const deadline = limits?.deadlineAt?.();
    let lifeMs = cap;
    if (deadline !== undefined) {
        const remaining = Math.floor(deadline - (limits?.now ?? Date.now)());
        check(remaining > 0, "task_timeout");
        lifeMs = Math.max(1, Math.min(cap, remaining));
    }
    return {
        timeoutMs: Math.min(DEFAULT_CONNECT_TIMEOUT_MS, lifeMs),
        idleTimeoutMs: Math.min(DEFAULT_IDLE_TIMEOUT_MS, lifeMs),
        lifeMs
    };
}

// The only native sink is private to the boundary. All headers and limits are fixed here.
export function mediated(host: string, key: string, grants: readonly Grant[], reserve: Reserve, fixture?: Open, limits?: StreamLimits): Open {
    const local = loopback(host) && grants.every(g => g.scope === "operator");
    check((local || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) && grants.every(g => g.host === host), "invalid_host");
    check(local ? key === "" : validBearer(key), "missing_key");
    const gate = authority(grants);
    function transmit(method: string, url: string, body?: string) {
        const { timeoutMs, idleTimeoutMs, lifeMs } = streamTimeouts(limits);
        const options = { body, headers: { ...(local ? {} : { Authorization: "Bearer " + key }), "Content-Type": "application/json",
            Accept: body ? "text/event-stream" : "application/json" },
            timeoutMs, idleTimeoutMs, lifeMs, bufferBytes: 65536,
            maxBytes: body ? 4194304 : 262144 };
        return fixture ? fixture(method, url, options) : httpClient.async.stream(method, url, options);
    }
    async function send(ticket: Authorization, p: Proposal) {
        // Check deadline before consuming single-use authorization or recording an attempt.
        streamTimeouts(limits);
        const record = reserve(ticket);
        gate.consume(ticket, p);
        record.attempt();
        // A blocked SQLite write can outlive a ticket. Leave an uncertain attempt in that case.
        const now = Date.now();
        check(now >= ticket.issuedAt && now < ticket.expiresAt, "expired_authorization");
        const response = await transmit("POST", p.url, p.body);
        try { record.confirm(response.status); }
        catch (e) { response.close(); throw e; }
        return response;
    }
    return async (method, url, options, deployment) => {
        const body = options.body;
        if (method === "GET") {
            check(!local && body === undefined && ["models", "hs/key"].some(path => url === "https://" + host + "/v1/" + path),
                "discovery_denied");
            return transmit(method, url);
        }
        check(method === "POST" && typeof body === "string" && typeof deployment === "string", "disclosure_denied");
        const p = Object.freeze({ url, deployment, body });
        return send(gate.issue(p), p);
    };
}
