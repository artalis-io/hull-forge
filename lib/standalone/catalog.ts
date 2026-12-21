// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { check } from "../protocol/types.ts";
import { bytes, fileLimit, guidanceNames, snapshotLimits, validPath } from "../project/snapshot.ts";
import type { SourceView } from "../project/snapshot.ts";

type File = { path: string, content: string };
export type Selection = { files: File[], baseline: string, index?: SourceView };
export const indexLimits = { files: 8192, bytes: 33554432, source: 1048576 };
function hash(text: string) { return encoding.hex.encode(crypto.sha256(text)); }

// Hash once to bind the complete selection to a session. Only the small
// overlay base is persisted. Re-read indexed text through the original grant.
export function catalog(paths: string[], writable: string[], read: (path: string) => string, indexed: boolean): Selection {
    const pinned = new Set(writable);
    const entries = new Map<string, string>();
    const files: File[] = [];
    let total = 0;
    for (const path of paths) {
        check(validPath(path) && !entries.has(path), "invalid_selection");
        const content = read(path);
        entries.set(path, indexed ? hash(content) : "");
        if (!indexed || pinned.has(path) || guidanceNames.includes(path.split("/").pop()!) ||
            (path === "README.md" && bytes(content) <= snapshotLimits.source)) {
            const size = bytes(content);
            total += size;
            check(size <= fileLimit(path) && total <= snapshotLimits.bytes && files.length < snapshotLimits.files,
                "narrow_overlay_selection");
            files.push({ path, content });
        }
    }
    check(entries.size && writable.every(path => entries.has(path)), "select_editable_files");
    if (!indexed) return { files, baseline: hash(JSON.stringify(files)) };
    const baseline = hash(JSON.stringify(["indexed-v1", Array.from(entries)]));
    const index: SourceView = {
        paths: () => Array.from(entries.keys()),
        get(path) {
            const expected = entries.get(path);
            if (expected === undefined) return;
            const content = read(path);
            check(hash(content) === expected, "workspace_changed");
            return { path, content, revision: 1 };
        }
    };
    return { files, baseline, index };
}
