// SPDX-License-Identifier: AGPL-3.0-or-later
import { encoding } from "hull:encoding";
import { crypto } from "hull:crypto";
import { check } from "../protocol/fault.ts";

export const protocol = "hull-vm-jobs/1";
export const profile = "hull-build-test-v1";
export type Stream = {
    status: number, headers: Record<string,string>,
    read(): Promise<ArrayBuffer | null>, close(): void
};
export type Open = (method: string, route: string, body: string | undefined, cap: number) => Promise<Stream>;
export type Doc = Record<string, unknown>;
export function doc(x: unknown): Doc {
    check(x && typeof x === "object" && !Array.isArray(x), "bad_document");
    return x as Doc;
}
export function count(x: unknown, max = Number.MAX_SAFE_INTEGER) {
    check(typeof x === "number" && Number.isSafeInteger(x) && x >= 0 && x <= max, "bad_count");
    return x;
}
export function sha(text: string) { return encoding.hex.encode(crypto.sha256(text)); }

// The v1 client sends ASCII field names, literal paths and integer limits.
export function canonical(value: unknown): string {
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") {
        const d = doc(value);
        return "{" + Object.keys(d).sort().map(k => JSON.stringify(k) + ":" + canonical(d[k])).join(",") + "}";
    }
    check(typeof value === "string" || typeof value === "boolean" || value === null ||
        Number.isSafeInteger(value), "invalid_value");
    return JSON.stringify(value);
}
export function operation(op: string) {
    check(/^[A-Za-z0-9_-]{16,64}$/.test(op), "invalid_operation");
    return op;
}
export function jobPath(id: string) {
    check(/^j-[0-9a-f]{12}$/.test(id), "bad_job");
    return "/v1/jobs/" + id;
}
export function mutation(op: string, fields: Doc) {
    const body = canonical({...fields, protocol, op:operation(op)});
    check(encoding.utf8.encode(body).length <= 65536, "request_too_large");
    return body;
}

export class Refusal extends Error {
    constructor(readonlyReason: string) { super(readonlyReason); }
}

export async function exchange(open: Open, method: string, path: string, expected: number, body?: string,
    artifact?: {bytes:number, sha256:string}) {
    const cap = artifact ? Math.max(65536, count(artifact.bytes, 67108864)) : 1048576;
    const r = await open(method, path, body, cap);
    try {
        const h = r.headers;
        check(h["hull-vm-protocol"] === protocol, "wrong_protocol");
        check(/^(0|[1-9][0-9]*)$/.test(h["content-length"]) && !h["transfer-encoding"], "bad_framing");
        const size = count(Number(h["content-length"]), cap);
        const binary = artifact && r.status === expected;
        check(h["content-type"] === (binary ? "application/octet-stream" : "application/json"), "wrong_media");
        if (binary) check(size === artifact.bytes && h["x-hull-vm-sha256"] === artifact.sha256, "artifact_identity");
        else check(size <= 1048576, "oversize_document");
        const hash = crypto.createSha256();
        const data = new Uint8Array(binary ? 0 : size);
        let offset = 0;
        for (;;) {
            const chunk = await r.read();
            if (chunk === null) break;
            check(chunk.byteLength && offset + chunk.byteLength <= size, "bad_length");
            if (binary) hash.update(chunk);
            else data.set(new Uint8Array(chunk), offset);
            offset += chunk.byteLength;
        }
        check(offset === size, "short_response");
        if (binary) {
            check(encoding.hex.encode(hash.digest()) === artifact.sha256, "artifact_digest");
            return {bytes:size, sha256:artifact.sha256} as Doc;
        }
        const text = encoding.utf8.decode(data);
        check(text, "bad_utf8");
        const result = doc(JSON.parse(text));
        if (r.status >= 400 && result.ok === false && typeof result.reason === "string" &&
            /^[a-z0-9_]{1,64}$/.test(result.reason)) throw new Refusal(result.reason);
        check(r.status === expected && result.ok === true, "unexpected_reply");
        return result;
    } finally { r.close(); }
}
