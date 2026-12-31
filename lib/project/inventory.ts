// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import type { Message } from "../protocol/types.ts";
import type { Snapshot, SourceView } from "./snapshot.ts";
import { cFunctions } from "./c-functions.ts";
import { codeLines, rankSymbols } from "./symbols.ts";

function lineCount(text: string) {
    if (!text) return 0;
    const parts = text.split("\n");
    return parts[parts.length - 1] === "" ? parts.length - 1 : parts.length;
}

// Lexical hints have no bearing on the path grant or the revision check.
function hints(file: { path: string, content: string }, prompt: string) {
    if (!/\.[ch]$/i.test(file.path))
        return rankSymbols([file], prompt, ".").filter(d => d.name.length <= 64).slice(0, 3).map(d => d.name);
    const names = new Set<string>();
    for (const line of codeLines(file.content)) {
        const match = line.match(/^[A-Za-z_]\w*(?:[ \t*]+\w+)*[ \t*]+([A-Za-z_]\w{0,63})\s*\(/);
        if (match) names.add(match[1]);
        if (names.size === 3) break;
    }
    return [...names];
}

export function inventory(source: Snapshot, writable: string[], prompt: string) {
    const files = source.paths().map(path => source.get(path)!);
    const digest = encoding.hex.encode(crypto.sha256(JSON.stringify(files.map(f => [f.path, f.revision, f.content]))));
    const paths = files.map(f => ({ path: f.path, revision: f.revision, editable: writable.includes(f.path) }));
    const symbols = files.map(f => hints(f, prompt));
    return { digest, paths, symbols };
}

// Mandatory guidance and existing source messages have priority over discovery.
export function withSelection(project: Message[], source: SourceView, overlay: Snapshot, writable: string[], tokens: number) {
    const room = tokens * 4 - JSON.stringify(project).length - 1;
    if (room <= 0) return project;
    const message = selectionMessage(source, overlay, writable, room);
    return JSON.stringify(message).length <= room ? [...project, message] : project;
}

// An index can contain thousands of files. Listing never materializes their contents.
export function selectionMessage(source: SourceView, overlay: Snapshot, writable: string[], room = Infinity): Message {
    const paths = source.paths();
    const files: { path: string, editable: boolean, revision?: number, lines?: number,
        cFunctionHints?: (string | number)[][], symbolHints?: (string | number)[][] }[] = [];
    let remaining = 2048;
    for (const path of paths.slice(0, 32)) {
        const file = { path, editable: writable.includes(path), revision: overlay.get(path)?.revision };
        remaining -= JSON.stringify(file).length + 1;
        if (remaining < 0) break;
        files.push(file);
    }
    // Spend only spare inventory space on metadata and hints, never displacing paths.
    for (const entry of files) {
        const file = overlay.get(entry.path);
        if (!file || remaining < 12) continue;
        const count = lineCount(file.content);
        const extra = JSON.stringify({ lines: count }).length;
        if (extra <= remaining) {
            entry.lines = count;
            remaining -= extra;
        }
    }
    for (const entry of files) {
        const file = overlay.get(entry.path);
        if (!file || remaining < 40) continue;
        if (/\.[ch]$/.test(entry.path)) {
            const hints = cFunctions(file).filter(s => s.name.length <= 128).slice(0, 12).map(s => [s.name, s.first, s.last]);
            const extra = JSON.stringify({ cFunctionHints: hints }).length;
            if (hints.length && extra <= remaining) {
                entry.cFunctionHints = hints;
                remaining -= extra;
            }
        } else if (/\.[cm]?[jt]sx?$/i.test(entry.path)) {
            const found: [string, number][] = rankSymbols([file], "", ".")
                .filter(d => d.name.length <= 64)
                .map(d => [d.name, d.line]);
            if (found.length < 12) {
                const raw = file.content.split("\n");
                for (let i = 0; i < raw.length && found.length < 12; i++) {
                    const m = raw[i].match(/^\s*test\(\s*["']([^"']{1,60})["']/);
                    if (m) found.push(["test:" + m[1], i + 1]);
                }
            }
            const hints = found.sort((a, b) => a[1] - b[1]).slice(0, 12);
            const extra = JSON.stringify({ symbolHints: hints }).length;
            if (hints.length && extra <= remaining) {
                entry.symbolHints = hints;
                remaining -= extra;
            }
        }
    }
    function render(): Message {
        const complete = files.length === paths.length;
        return { role: "user", content: JSON.stringify({ selectedFiles: paths.length, complete, files,
            scope: complete ? "Only listed files are readable. Imports grant no access." :
                "Partial listing. Use find or ls to discover other selected files. Imports grant no access." }) };
    }
    let message = render();
    if (JSON.stringify(message).length > room) {
        for (const entry of files) {
            delete entry.cFunctionHints;
            delete entry.symbolHints;
            delete entry.lines;
        }
        message = render();
        while (files.length && JSON.stringify(message).length > room) {
            files.pop();
            message = render();
        }
    }
    return message;
}
