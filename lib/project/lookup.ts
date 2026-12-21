// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { SourceView } from "./snapshot.ts";
import { sourceFiles, instructionsFor } from "./index.ts";
import { rankSymbols } from "./symbols.ts";

export function locate(snapshot: SourceView, name: string) {
    check(/^[A-Za-z_$][\w$]{0,127}$/.test(name), "invalid_identifier");
    const files = sourceFiles(snapshot);
    const definitions = rankSymbols(files, name, ".").filter(d => d.name === name);
    const matches = [];
    let total = 0;
    for (const file of files) {
        const guidance = instructionsFor(snapshot, file.path.split("/").slice(0, -1).join("/") || ".");
        const lines = file.content.split(/\r\n?|\n/);
        for (let i = 0; i < lines.length; i++) {
            for (const word of lines[i].matchAll(/[\w$]+/g)) {
                if (word[0] !== name) continue;
                if (++total > 64) continue;
                matches.push({ path: file.path, revision: file.revision, line: i + 1,
                    column: word.index + 1, guidance });
            }
        }
    }
    return { name, total, truncated: total > matches.length, matches,
        definitionHints: definitions.slice(0, 16), definitionsTruncated: definitions.length > 16 };
}
