// SPDX-License-Identifier: AGPL-3.0-or-later
import { fs } from "hull:fs";
import { encoding } from "hull:encoding";
import { crypto } from "hull:crypto";
import { check } from "../protocol/types.ts";
import { validPath, fileLimit, snapshotLimits } from "../project/snapshot.ts";

const source = /\.(?:[cm]?[jt]sx?|lua|[ch]|cpp|hpp|cc|go|rs|lean|md|txt|py|sh|toml|css|html|java|swift)$/i;
const excluded = new Set(["node_modules", "vendor", "target", "dist", "build", "__pycache__"]);

function allowed(path: string) {
    return validPath(path) && path.split("/").every(p => !p.startsWith(".") && !excluded.has(p));
}

// Capture exact selected bytes once. Fail closed on overflow instead of silently truncating.
export function capture(roots: string[], writable: string[]) {
    const entries = new Map<string, string>();
    let total = 0, visited = 0;
    function visit(path: string) {
        check(++visited <= 10000 && (path === "." || allowed(path)), "invalid_selection");
        const info = fs.stat(path);
        check(info, "missing_path");
        if (info.type === "dir") {
            for (const item of fs.list(path)) {
                const child = path === "." ? item.name : path + "/" + item.name;
                if (!allowed(child) || item.type === "symlink") continue;
                if (item.type === "dir" || (item.type === "file" &&
                    (source.test(item.name) || item.name === "Makefile"))) visit(child);
            }
            return;
        }
        check(info.type === "file", "not_regular");
        if (entries.has(path)) return;
        check(entries.size < snapshotLimits.files && info.size <= fileLimit(path) &&
            total + info.size <= snapshotLimits.bytes, "narrow_selection");
        const bytes = fs.read(path);
        const text = encoding.utf8.decode(bytes);
        check(text !== null && !text.includes("\0") && bytes.byteLength === info.size, "invalid_text");
        entries.set(path, text);
        total += bytes.byteLength;
    }
    for (const root of roots.length ? roots : ["."]) {
        if (root !== ".") {
            check(allowed(root), "invalid_selection");
            let path = "";
            for (const segment of root.split("/")) {
                path = path ? path + "/" + segment : segment;
                check(fs.stat(path)?.type !== "symlink", "symlink_refused");
            }
        }
        visit(root);
    }
    check(entries.size && writable.every(path => entries.has(path)), "select_editable_files");
    const files = [...entries.keys()].sort().map(path => ({ path, content: entries.get(path)! }));
    const baseline = encoding.hex.encode(crypto.sha256(JSON.stringify(files)));
    return { files, baseline };
}

// Keep the existing identity encoding for persisted sessions. The store binds the model separately.
export function workspaceOrigin(directory: string | undefined, baseline: string, provider: string, host: string) {
    return JSON.stringify(["forge-v1", directory, baseline, provider, host]);
}
