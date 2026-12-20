// SPDX-License-Identifier: AGPL-3.0-or-later
import { symbolSpans } from "../project/symbols.ts";
import { score } from "./paired.ts";
import type { Fixture } from "./paired.ts";

export function symbolBaseline(fixtures: Fixture[]) {
    let accepted = 0;
    for (const f of fixtures) {
        const files = f.files!, name = f.symbol!;
        const answers = symbolSpans(files, name);
        if (score(f, answers).exact) accepted++;
    }
    return { accepted, tasks: fixtures.length };
}
