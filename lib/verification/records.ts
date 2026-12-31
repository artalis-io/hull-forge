// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";
import type { Exchange } from "./backend.ts";

export function validRecipe(value: unknown): value is string {
    return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value);
}

export function validDiagnostic(value: unknown): value is string {
    return typeof value === "string" && value.length <= 2048 && !/[\x00-\x1f\x7f-\x9f]/.test(value);
}

// Flatten lines without dropping the middle. The operator chooses any excerpt.
export function failureExcerpt(output: string) {
    const text = output.replace(/\r\n?|\n/g, " | ").replace(/\t/g, " ");
    if (/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text)) return;
    return text;
}

export function boundedFailureExcerpt(output: string, maxChars: number): { text: string, clipped: boolean } | undefined {
    if (!Number.isSafeInteger(maxChars) || maxChars < 4) return;
    const text = failureExcerpt(output);
    if (text === undefined) return;
    return text.length <= maxChars
        ? { text, clipped: false }
        : { text: text.slice(0, maxChars - 3) + "...", clipped: true };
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
