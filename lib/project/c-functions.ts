// SPDX-License-Identifier: AGPL-3.0-or-later
import { codeLines } from "./symbols.ts";

type Span = { name: string, first: number, last: number };

// A leading attribute or macro call can look like the function name. Only
// accept one outer parameter group, allowing nested callback signatures.
function singleGroup(parameters: string) {
    let depth = 0;
    for (const ch of parameters) {
        if (ch === "(") depth++;
        if (ch === ")" && --depth < 0) return false;
    }
    return depth === 0;
}

// Lexical navigation only. No includes, preprocessing, type resolution or macro expansion.
export function cFunctions(file: { path: string, content: string }): Span[] {
    if (!/\.[ch]$/.test(file.path) || /\r(?!\n)/.test(file.content)) return [];
    const spans: Span[] = [];
    let depth = 0, signature = "", first = 0, directive = false;
    let active: Span | undefined;
    for (const [i, line] of codeLines(file.content).entries()) {
        if (directive || /^\s*#/.test(line)) {
            directive = /\\\s*$/.test(line);
            signature = "";
            continue;
        }
        for (const ch of line) {
            if (ch === "{") {
                if (!depth) {
                    const match = signature.match(/^([\w\s*]+[\s*])([a-zA-Z_]\w*)\s*\(([^;{}]*)\)\s*$/);
                    if (match && singleGroup(match[3]) && !/\b(?:typedef|return|if|while|for|switch)\b/.test(match[1]))
                        active = { name: match[2], first, last: 0 };
                    signature = "";
                }
                depth++;
            } else if (ch === "}") {
                if (--depth < 0) return [];
                if (!depth && active) {
                    spans.push({ ...active, last: i + 1 });
                    active = undefined;
                }
            } else if (!depth) {
                if (ch === ";") signature = "";
                else if (signature || !/\s/.test(ch)) {
                    if (!signature) first = i + 1;
                    signature += ch;
                }
            }
        }
        if (signature) signature += " ";
    }
    return depth || directive ? [] : spans;
}
