// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { rankFiles, sourceFiles } from "../project/index.ts";
import { rankSymbols, symbolNames, symbolSpans } from "../project/symbols.ts";
import { allocate, kinds } from "../allocation/decision.ts";
import { changes, evidence, revision, projectLabel } from "./context.ts";
import type { SourceView } from "../project/snapshot.ts";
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

export function supervision({ snapshot, captured, proposal, facts }: Omit<Capture, "snapshot"> & { snapshot: SourceView }) {
    const topics = Array.from(facts.keys()).sort();
    const files = snapshot.paths().length;
    const sources = sourceFiles(snapshot);
    const manifest = new Map(sources.map(f => [f.path, revision(["capture", projectLabel, f.path, f.content])]));
    const sourceRef = revision(Array.from(manifest));
    const declarations = rankSymbols(sources, "", ".");
    return {
        delta(previous: unknown, offset = 0) {
            return page(changes(manifest, previous), offset);
        },
        allocate(kind: string, target: string, known?: string, offset = 0) {
            check(kinds.includes(kind) && target.trim() && target.length <= 512, "invalid_task");
            let rows: unknown[] = [];
            let supported = true;
            if (kind === "definition" || kind === "references") {
                rows = declarations.filter(d => d.name === target).map(d => ({
                    path: d.path, line: d.line, kind: d.kind,
                    possibleCallers: kind === "references" ? d.possibleCallers ?? [] : undefined }));
            } else if (kind === "spans") {
                const matches = declarations.filter(d => d.name === target);
                if (matches.length === 1) {
                    const spans = symbolSpans(sources, target);
                    supported = spans.length === 1 + (matches[0].possibleCallers?.length ?? 0);
                    rows = [{ spans }];
                } else rows = matches;
            } else if (kind === "validation") {
                const found = facts.get("validation")?.filter(r => r.path === target) ?? [];
                supported = found.every(r => r.supported === true);
                rows = found;
            } else if (kind === "fact") {
                supported = facts.has(target) && target !== "validation";
                if (supported) rows = facts.get(target)!;
            }
            const decision = allocate(kind, rows.length, supported);
            if (decision.mode !== "deterministic") return decision;
            return { ...decision, ...evidence("capture", [kind, target, offset], page(rows, offset), known) };
        },
        topics, files, hasProposal: !!proposal,
        status() {
            return { captured, files, sourceRef, origin: "capture", label: projectLabel, topics, changes: proposal?.changes.length ?? null, readOnly: true };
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
            const ranked = rankSymbols(sources, task, ".");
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
