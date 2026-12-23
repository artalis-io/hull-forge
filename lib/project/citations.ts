// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Citation, Citations } from "../protocol/citations.ts";
import type { SourceView } from "./snapshot.ts";
import { validPath } from "./snapshot.ts";
import { spanRef } from "./reference.ts";
import { symbolLocations } from "./inspection.ts";

export type Claim = Pick<Citation, "path" | "line" | "end" | "kind" | "symbol"> & { quote?: string, binding?: string };

// Never relocate an earlier answer to a later revision, even if the line still exists.
export function currentCitations(view: SourceView, checked: Citations): Citations {
    const items = checked.items.map((item): Citation => {
        if (item.revision === undefined) return { ...item };
        try {
            const current = view.get(item.path);
            if (current?.revision === item.revision && (!item.evidence ||
                item.evidence === spanRef(current, item.line!, item.end))) return { ...item };
        } catch { /* Indexed source changed or became unavailable. */ }
        return { ...item, status: "unverified", reason: "stale_source", evidence: undefined };
    });
    return { items, truncated: checked.truncated };
}

// Only straightforward invocation expressions qualify. Method signatures,
// regular expressions and other ambiguous lexical hits stay unverified.
function simpleCall(row: string, column: number, symbol: string) {
    if (row.includes("/") || row.includes("`")) return false;
    const before = row.slice(0, column - 1).trim();
    const after = row.slice(column - 1 + symbol.length);
    // A bare run(); can equally be an interface member. Require an expression context.
    if (before !== "return" && !/[^=<>!]=$/.test(before)) return false;
    return /^\s*\([^()]*\)(?:\.[\w$]+\(.*\))?\s*;?\s*$/.test(after);
}

// Validate exactly the claimed scope. Never infer a symbol or relocate a citation.
export function validateCitation(view: SourceView, claim: Claim): Citation {
    const { path, line, end = line, kind, symbol, quote, binding } = claim;
    const base: Citation = { path, line, end, kind, symbol, status: "unverified", reason: "unsupported" };
    if (!validPath(path)) return base;
    try {
        const file = view.get(path);
        if (!file) return kind === "file" && !path.includes("/") ? base :
            { ...base, status: "contradicted", reason: "outside_selection" };
        base.revision = file.revision;
        if (kind === "file") return { ...base, status: "verified", reason: "selected_file" };
        if (/\r(?!\n)/.test(file.content)) return base;
        if (line === undefined || end === undefined || !Number.isSafeInteger(line) || !Number.isSafeInteger(end) ||
            line < 1 || end < line) return { ...base, status: "contradicted", reason: "invalid_span" };
        const rows = file.content.split(/\r\n?|\n/);
        if (rows.at(-1) === "") rows.pop();
        if (end > rows.length) return { ...base, status: "contradicted", reason: "outside_file" };
        const ref = spanRef(file, line, end);
        if (binding !== undefined && !ref.endsWith("@" + binding))
            return { ...base, status: "contradicted", reason: "binding_mismatch" };
        base.evidence = ref;
        if (kind === "span") return { ...base, status: "verified", reason: "location_only" };
        if (kind === "quote") {
            if (!quote) return base;
            const match = rows.slice(line - 1, end).join("\n").includes(quote);
            return { ...base, status: match ? "verified" : "contradicted", reason: match ? "literal_match" : "quote_mismatch" };
        }
        if (!symbol || !/^[A-Za-z_$][\w$]{0,127}$/.test(symbol) || !/\.(?:[cm]?[jt]sx?|[ch])$/i.test(path)) return base;
        const index = symbolLocations({ paths: () => [path], get: p => p === path ? file : undefined },
            kind === "definition" ? "definition" : "callers", symbol);
        if (index.matches.some(m => m.line >= line && m.line <= end &&
            (kind === "definition" || simpleCall(rows[m.line - 1], m.column, symbol))))
            return { ...base, status: "verified", reason: "lexical_match" };
        // Negative lexical results are inconclusive when syntax is unsupported.
        if (index.truncated || rows.slice(line - 1, end).some(row => row.includes(symbol))) return base;
        return { ...base, status: "contradicted", reason: "symbol_absent" };
    } catch {
        // A stale backing index must not break session completion.
        return { ...base, status: "unverified", reason: "source_unavailable" };
    }
}

// Bounded, explicit citation grammar. Free prose never attests to semantics.
export function citations(view: SourceView, text: string): Citations | undefined {
    const items: Citation[] = [];
    const pattern = /(?:^|[\s(\[\x60"'])([\w.%/+\-]{1,2304}):(\d+)(?:-(\d+))?(?:@([\w-]*))?(?:#(def|call)=([\w$]+)|#quote=\x60([^\x60\n]{1,512})\x60)?(?=$|[\s.,;!?\x60"'\])])|\x60([\w./+ -]{1,256}\.\w{1,16})\x60/g;
    for (const match of text.matchAll(pattern)) {
        const [, raw, start, end, binding, tag, symbol, quote, file] = match;
        if (!file && binding === undefined && !raw.includes(".")) continue;
        if (items.length === 8) return { items, truncated: true };
        let path = raw;
        if (binding !== undefined) {
            try { path = decodeURIComponent(raw); }
            catch { items.push({ path: raw, kind: "span", status: "unverified", reason: "invalid_reference" }); continue; }
        }
        items.push(validateCitation(view, file ? { path: file, kind: "file" } : {
            path, line: Number(start), end: end ? Number(end) : undefined, binding, symbol, quote,
            kind: tag === "def" ? "definition" : tag === "call" ? "call" : quote ? "quote" : "span"
        }));
    }
    return items.length ? { items, truncated: false } : undefined;
}
