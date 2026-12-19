// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { check, record } from "../protocol/types.ts";
import { Snapshot, validPath } from "./snapshot.ts";

type Change = { path: string, before: string | null, after: string }

function digest(patch: Change[]) {
    return encoding.hex.encode(crypto.sha256(JSON.stringify(["forge-patch-v1", patch])));
}

export function review(original: Snapshot, working: Snapshot) {
    const patch = working.changes().map(({ path, content }) => ({
        path, before: original.get(path)?.content ?? null, after: content
    })).filter(c => c.before !== c.after);
    return { patch, digest: digest(patch) };
}

// Inspect integrity independently of the operator's write grants.
export function inspectPatch(copy: Snapshot, input: unknown, expected: string) {
    check(Array.isArray(input) && input.length <= 256, "invalid_patch");
    const seen = new Set<string>();
    const patch = input.map((item): Change => {
        check(record(item) && Object.keys(item).length === 3, "invalid_patch");
        const { path, before, after } = item;
        check(typeof path === "string" && validPath(path) && !seen.has(path), "unapproved_path");
        seen.add(path);
        check((before === null || typeof before === "string") && typeof after === "string" && before !== after, "invalid_patch");
        check((copy.get(path)?.content ?? null) === before, "stale_patch");
        return { path, before, after };
    });
    check(digest(patch) === expected, "patch_mismatch");
    return patch;
}

export function approve(files: unknown, input: unknown, expected: string, writable: string[]) {
    const copy = new Snapshot(files);
    const patch = inspectPatch(copy, input, expected);
    check(patch.length, "invalid_patch");
    check(patch.every(c => writable.includes(c.path)), "unapproved_path");
    // Shrink existing files before growing others at the snapshot size ceiling.
    for (const { path, before, after } of patch.sort((a, b) => delta(a) - delta(b)))
        copy.put(path, after, before === null ? 0 : 1);
    return copy.changes();
}

function delta(c: Change) {
    return encoding.utf8.encode(c.after).length - encoding.utf8.encode(c.before ?? "").length;
}
