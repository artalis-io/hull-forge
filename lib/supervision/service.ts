// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { rankFiles, sourceFiles } from "../project/index.ts";
import { rankSymbols, symbolNames } from "../project/symbols.ts";
import type { Capture } from "./capture.ts";

function page(rows: unknown[], offset: number) {
    check(Number.isSafeInteger(offset) && offset >= 0 && offset <= rows.length, "invalid_offset");
    const items: unknown[] = [];
    let remaining = 3072;
    for (let i = offset; i < rows.length && items.length < 12; i++) {
        const size = JSON.stringify(rows[i]).length + 1;
        if (size > remaining) {
            if (!items.length) items.push({ omitted: "entry_too_large" });
            break;
        }
        remaining -= size;
        items.push(rows[i]);
    }
    const next = offset + items.length;
    return { items, total: rows.length, next: next < rows.length ? next : null };
}

export function supervision({ snapshot, captured, proposal, facts }: Capture) {
    const topics = Array.from(facts.keys()).sort();
    const files = snapshot.paths().length;
    return {
        topics, files, hasProposal: !!proposal,
        status() {
            return { captured, files, topics, changes: proposal?.changes.length ?? null, readOnly: true };
        },
        hull(topic: string, offset = 0) {
            const rows = facts.get(topic);
            check(rows, "not_captured");
            return page(rows, offset);
        },
        plan(task: string, offset = 0) {
            check(typeof task === "string" && task.trim() && task.length <= 512, "invalid_task");
            const paths = rankFiles(snapshot, task, ".");
            const candidates = new Set(paths);
            const ranked = rankSymbols(sourceFiles(snapshot), task, ".");
            const names = symbolNames(task);
            const exact = ranked.filter(s => names.has(s.name.toLowerCase()));
            const symbols = exact.length ? exact : ranked.filter(s =>
                candidates.has(s.path) || s.possibleCallers?.some(([path]) => candidates.has(path)));
            return { paths: paths.slice(0, 3), matchingFiles: paths.length, symbols: page(symbols, offset) };
        },
        review(offset = 0) {
            check(proposal, "not_captured");
            return { digest: proposal.digest, ...page(proposal.changes, offset) };
        }
    };
}

export type Supervision = ReturnType<typeof supervision>;
