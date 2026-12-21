// SPDX-License-Identifier: AGPL-3.0-or-later
import { fs } from "hull:fs";
import { encoding } from "hull:encoding";
import { check } from "../protocol/types.ts";
import { validPath, fileLimit, snapshotLimits } from "../project/snapshot.ts";
import { catalog, indexLimits } from "./catalog.ts";

const source = /\.(?:[cm]?[jt]sx?|lua|[ch]|cpp|hpp|cc|go|rs|lean|md|txt|py|sh|toml|css|html|java|swift)$/i;
const excluded = new Set(["node_modules", "vendor", "target", "dist", "build", "__pycache__"]);

function allowed(path: string) {
    return validPath(path) && path.split("/").every(p => !p.startsWith(".") && !excluded.has(p));
}

function checkPath(path: string) {
    check(allowed(path), "invalid_selection");
    let prefix = "";
    for (const segment of path.split("/")) {
        prefix = prefix ? prefix + "/" + segment : segment;
        check(fs.stat(prefix)?.type !== "symlink", "symlink_refused");
    }
}

export function capture(roots: string[], writable: string[], allowIndex = false) {
    const entries = new Map<string, number>();
    let total = 0, visited = 0, indexed = false;
    function visit(path: string) {
        check(++visited <= (allowIndex ? 20000 : 10000) && (path === "." || allowed(path)), "invalid_selection");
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
        total += info.size;
        if (entries.size >= snapshotLimits.files || info.size > fileLimit(path) || total > snapshotLimits.bytes) indexed = true;
        check(allowIndex || !indexed, "narrow_selection");
        check(entries.size < indexLimits.files && info.size <= indexLimits.source && total <= indexLimits.bytes,
            "index_limit");
        entries.set(path, info.size);
    }
    for (const root of roots.length ? roots : ["."]) {
        if (root !== ".") checkPath(root);
        visit(root);
    }
    return catalog([...entries.keys()].sort(), writable, path => {
        checkPath(path);
        const info = fs.stat(path);
        check(info?.type === "file" && info.size === entries.get(path), "workspace_changed");
        const bytes = fs.read(path);
        const text = encoding.utf8.decode(bytes);
        check(text !== null && !text.includes("\0") && bytes.byteLength === info.size, "invalid_text");
        return text;
    }, indexed);
}

export function workspaceOrigin(directory: string | undefined, baseline: string, provider: string, host: string) {
    return JSON.stringify(["forge-v1", directory, baseline, provider, host]);
}
