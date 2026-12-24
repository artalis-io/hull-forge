// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import type { Snapshot } from "./snapshot.ts";
import { codeLines, rankSymbols } from "./symbols.ts";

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
