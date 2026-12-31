// SPDX-License-Identifier: AGPL-3.0-or-later
// Only linked into the isolated, socket-only verification profile.
import { httpClient } from "hull:http-client";
import { protocol } from "../lib/hullvm/wire.ts";
import type { Open } from "../lib/hullvm/wire.ts";

export const mac = "/private/var/lib/hull-vm/run/runner.sock";
export const linux = "/run/hull-vm/runner.sock";

export function systemRunner(socket: string): Open {
    if (socket !== mac && socket !== linux) throw Error("invalid_runner");
    const base = "http+unix://" + encodeURIComponent(socket);
    return (method, route, body, cap) => {
        if (!route.startsWith("/v1/") || /[\s#\\]|\.\./.test(route)) throw Error("invalid_route");
        return httpClient.async.stream(method, base + route, {
            headers: {"Hull-VM-Protocol":protocol, "Content-Type":"application/json"},
            ...(body === undefined ? {} : {body}),
            timeoutMs: 120000, idleTimeoutMs: 35000, lifeMs: 180000, maxBytes:cap
        });
    };
}
