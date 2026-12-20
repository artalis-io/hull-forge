// SPDX-License-Identifier: AGPL-3.0-or-later
import { rankSymbols } from "../project/symbols.ts";
import { score } from "./paired.ts";
import type { Fixture } from "./paired.ts";

export function symbolBaseline(fixtures: Fixture[]) {
    let accepted = 0;
    for (const f of fixtures) {
        const files = f.files!, name = f.symbol!;
        const answers: string[] = [];
        function span(kind: string, path: string, line: number) {
            const text = files.find(file => file.path === path)!.content.split(/\r\n?|\n/)[line - 1];
            const start = text.indexOf(name) + 1;
            if (start && start === text.lastIndexOf(name) + 1)
                answers.push([kind, path, line, start, start + name.length].join(":"));
        }
        const found = rankSymbols(files, name, ".").filter(d => d.name === name);
        if (found.length === 1) {
            const d = found[0];
            span("def", d.path, d.line);
            for (const [path, line] of d.possibleCallers ?? []) span("call", path, line);
        }
        if (score(f, answers).exact) accepted++;
    }
    return { accepted, tasks: fixtures.length };
}
