// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";
import type { Exchange } from "./backend.ts";

export function validRecipe(value: unknown): value is string {
    return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value);
}

export function validDiagnostic(value: unknown): value is string {
    return typeof value === "string" && value.length <= 2048 && !/[\x00-\x1f\x7f-\x9f]/.test(value);
}

export function validReport(value: unknown): value is NonNullable<Exchange["report"]> {
    if (!record(value) || !validDiagnostic(value.diagnostic)) return false;
    const { outcome, exit } = value;
    return (outcome === "reported_pass" && exit === 0)
        || (outcome === "reported_failure" && typeof exit === "number" && Number.isInteger(exit) && exit > 0 && exit <= 255)
        || (outcome === "inconclusive" && exit === null);
}

export function validExchange(value: unknown): value is Exchange {
    if (!record(value) || !record(value.request)) return false;
    const { request, report, handedOff } = value;
    const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v);
    const digest = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
    return request.version === 1 && digest(request.baseline) && digest(request.overlay)
        && id(request.session) && id(request.operation) && validRecipe(request.recipe)
        && (report === undefined || validReport(report))
        && (handedOff === undefined || handedOff === false || (handedOff === true && report?.outcome === "reported_failure"));
}
