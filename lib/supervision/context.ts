// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { check, record } from "../protocol/types.ts";
import { validPath } from "../project/snapshot.ts";

export const projectLabel = "project-only";

export function revision(value: unknown) {
    return encoding.hex.encode(crypto.sha256(JSON.stringify(["forge-context-v1", value])));
}

export function evidence(origin: "capture" | "worker", query: unknown, value: unknown, known?: string) {
    check(known === undefined || /^[a-f0-9]{64}$/.test(known), "invalid_revision");
    const label = projectLabel;
    const ref = revision([origin, label, query, value]);
    const reference = { ref, origin, label };
    return known === ref ? { ...reference, unchanged: true } : { ...reference, value };
}

// Compare a caller-held manifest to the pinned capture. Omitted paths mean new files.
export function changes(current: Map<string, string>, previous: unknown) {
    check(record(previous) && Object.keys(previous).length <= 256, "invalid_manifest");
    for (const [path, ref] of Object.entries(previous))
        check(validPath(path) && typeof ref === "string" && /^[a-f0-9]{64}$/.test(ref), "invalid_manifest");
    const paths = new Set([...current.keys(), ...Object.keys(previous)]);
    return Array.from(paths).sort().filter(path => !Object.hasOwn(previous, path) || previous[path] !== current.get(path))
        .map(path => ({ path, ref: current.get(path) ?? null, origin: "capture", label: projectLabel }));
}
