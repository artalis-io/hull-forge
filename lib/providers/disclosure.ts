// SPDX-License-Identifier: AGPL-3.0-or-later
import { httpClient } from "hull:http-client";
import { check } from "../protocol/types.ts";
import { authorize } from "../disclosure/policy.ts";
import type { Grant, Receipt } from "../disclosure/policy.ts";
import type { Open } from "./herding.ts";

export function audited(grant: Grant, reserve: (receipt: Receipt) => (status: number) => void,
    open: Open = (method, url, options) => httpClient.async.stream(method, url, options)): Open {
    return async (method, url, options) => {
        if (method === "GET") {
            check(!options.body && ["models", "hs/key"].some(path => url === "https://" + grant.host + "/v1/" + path),
                "discovery_denied");
            return open(method, url, options);
        }
        check(method === "POST", "method_denied");
        const confirm = reserve(authorize(grant, url, options.body));
        const response = await open(method, url, options);
        try { confirm(response.status); }
        catch (e) { response.close(); throw e; }
        return response;
    };
}
