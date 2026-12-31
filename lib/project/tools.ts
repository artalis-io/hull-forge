// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, Fault } from "../protocol/types.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import type { Outcome } from "../tools/contracts.ts";
import { ToolDispatcher } from "../tools/dispatcher.ts";
import { projectTools } from "./registry.ts";
import type { Plan } from "./registry.ts";
import { cFunctions } from "./c-functions.ts";
import { maxBytes, maxBatchBytes } from "../tools/contracts.ts";
import { lines, changedLines } from "./lines.ts";
import { spanRef } from "./reference.ts";
import { Snapshot, bytes, validPath } from "./snapshot.ts";
import type { SourceView } from "./snapshot.ts";

// Track reachable positions without translating model patterns into regular expressions.
function glob(pattern: string, path: string) {
    let positions = new Set([0]);
    for (let i = 0; i < pattern.length; i++) {
        const next = new Set<number>();
        const recursive = pattern.startsWith("**/", i);
        for (let j of positions) {
            if (pattern[i] === "*") {
                next.add(j);
                while (j < path.length && (recursive || path[j] !== "/")) {
                    j++;
                    if (!recursive || path[j - 1] === "/") next.add(j);
                    if (positions.has(j)) break;
                }
            } else if (pattern[i] === path[j] || (pattern[i] === "?" && j < path.length && path[j] !== "/")) {
                next.add(j + 1);
            }
        }
        if (recursive) i += 2;
        positions = next;
    }
    return positions.has(path.length);
}

function output(value: unknown, limit = maxBytes): Outcome {
    const text = JSON.stringify(value);
    const length = bytes(text);
    check(length <= limit, "too_large");
    return { ok: true, text, bytes: length };
}

function query(snapshot: SourceView, p: Plan, indexed: boolean) {
    const file = snapshot.get(p.path);
    const limit = Math.min(100, p.limit ?? 100);
    const items: unknown[] = [];
    let remaining = maxBytes - 128;
    let skip = p.kind === "read" ? 0 : (p.offset ?? 1) - 1;
    const page = () => output({ items, truncated: true,
        next_offset: indexed ? (p.offset ?? 1) + items.length : undefined });
    function add(item: unknown) {
        if (skip > 0) { skip--; return true; }
        remaining -= bytes(JSON.stringify(item)) + 1;
        if (remaining < 0 || items.length === limit) {
            check(items.length, "line_too_large");
            return false;
        }
        items.push(item);
        return true;
    }
    if (p.kind === "read") {
        check(file, "missing_file");
        const start = p.offset ?? 1;
        const data = lines(file.content);
        check(start === 1 || start <= data.length, "invalid_offset");
        const read = (next_offset?: number) => {
            const page = { revision: file.revision, lines: items, next_offset };
            const evidence = items.length && !/\r(?!\n)/.test(file.content) ?
                spanRef(file, start, start + items.length - 1) : undefined;
            const bound = { ...page, evidence };
            return output(bytes(JSON.stringify(bound)) <= maxBytes ? bound : page);
        };
        for (let i = start - 1; i < data.length; i++) {
            if (!add(data[i])) return read(i + 1);
        }
        return read();
    }
    const prefix = p.path === "." ? "" : p.path + "/";
    const paths = snapshot.paths().filter(path => path.startsWith(prefix));
    if (file && p.kind === "grep") paths.push(file.path);
    check(paths.length || !prefix, "missing_directory");
    const seen = new Set<string>();
    for (const path of paths) {
        const relative = path.slice(prefix.length);
        if (p.kind === "grep") {
            const data = lines(snapshot.get(path)!.content);
            for (let i = 0; i < data.length; i++) {
                if (data[i].includes(p.pattern!) && !add({ path, line: i + 1, text: data[i] }))
                    return page();
            }
        } else if (p.kind === "find") {
            if (glob(p.pattern!, relative) && !add(path)) return page();
        } else {
            const entry = relative.includes("/") ? relative.split("/")[0] + "/" : relative;
            if (!seen.has(entry) && !add(entry)) return page();
            seen.add(entry);
        }
    }
    return output({ items, truncated: false });
}

function replaceExact(file: { content: string, revision: number }, edits: Plan[]) {
    const spans = edits.map(e => {
        check(file.revision === e.revision, "stale_revision");
        const at = file.content.indexOf(e.oldText!);
        check(at >= 0, "no_match");
        check(file.content.lastIndexOf(e.oldText!) === at, "ambiguous_match");
        check(e.oldText !== e.newText, "unchanged");
        return { at, end: at + e.oldText!.length, text: e.newText! };
    }).sort((a, b) => a.at - b.at);
    let cursor = 0, text = "";
    for (const span of spans) {
        check(cursor <= span.at, "overlapping_edits");
        text += file.content.slice(cursor, span.at) + span.text;
        cursor = span.end;
    }
    const content = text + file.content.slice(cursor);
    check(content !== file.content, "unchanged");
    return content;
}

function mutate(snapshot: Snapshot, p: Plan) {
    const file = snapshot.get(p.path);
    const previous = file?.content ?? "";
    check((file?.revision ?? 0) === p.revision, "stale_revision");
    let content = p.content!;
    if (p.kind === "edit") {
        check(file, "missing_file");
        content = replaceExact(file, [p]);
    }
    check(!file || previous !== content, "unchanged");
    const { removed, added, ...range } = changedLines(previous, content);
    const diff = { path: p.path, revision: snapshot.nextRevision(p.path), created: !file, ...range };
    const result = bytes(JSON.stringify({ ...diff, removed, added })) <= maxBytes
        ? output({ ...diff, removed, added }) : output({ ...diff, truncated: true });
    snapshot.put(p.path, content, p.revision!);
    return result;
}

function batch(snapshot: Snapshot, edits: Plan[]) {
    const staged = snapshot.copy();
    const paths = [...new Set(edits.map(e => e.path))];
    for (const path of paths) {
        const file = snapshot.get(path);
        check(file, "missing_file");
        staged.put(path, replaceExact(file, edits.filter(e => e.path === path)), file.revision);
    }
    const result = output({ updated: paths.map(path => ({ path, revision: staged.get(path)!.revision })) });
    // One synchronous publication after every match, size check and result encoding succeeds.
    snapshot.restore(staged);
    return result;
}

type Reviewer = {
    paths: readonly string[]
    run(file: { path: string, revision: number, content: string }, id: string, stop: Cancellation): Promise<Outcome>
}

export function codingTools(snapshot: Snapshot, writable: string[] = [], reviewer?: Reviewer,
    observations?: { run(plan: Plan, execute: () => Outcome): Outcome }, batches = false, readLines?: number,
    source: SourceView = snapshot, persist?: (next: Snapshot) => void, closedSelection = false, finalBatch = false, engineering = false) {
    check(writable.every(validPath), "invalid_write_path");
    const allowed = new Set(writable);
    const used = new Set<string>();
    const reviewPaths = new Set(reviewer?.paths);
    const delegated = new Set<string>();
    if (reviewer) check(reviewPaths.size && Array.from(reviewPaths).every(path => snapshot.get(path)), "invalid_review_path");
    const indexed = source !== snapshot;
    const selected = closedSelection ? new Set(snapshot.paths()) : undefined;
    const hasCSources = source.paths().some(p => /\.[ch]$/.test(p));
    const active = projectTools(allowed.size > 0, reviewPaths, batches, readLines, indexed, selected,
        persist ? "json" : finalBatch ? "summary" : undefined, engineering, hasCSources);
    return new ToolDispatcher<Plan>({
        id: "snapshot",
        async run(p, id, stop): Promise<Outcome> {
            try {
                if (p.kind === "read" && selected) check(selected.has(p.path), "outside_selection");
                if (p.kind === "delegate_review") {
                    const file = snapshot.get(p.path);
                    check(reviewer && file && reviewPaths.has(p.path), "invalid_review_path");
                    return await reviewer.run({ ...file }, id, stop);
                }
                // Validate continuation against the live overlay before consulting cached pages.
                if (p.kind === "read" && p.revision !== undefined)
                    check(source.get(p.path)?.revision === p.revision, "stale_revision");
                const execute = () => {
                    if (p.reads) return readPages(source, p.reads);
                    if (!p.edits && p.kind !== "edit" && p.kind !== "write") return query(source, p, indexed);
                    const next = persist ? snapshot.copy() : snapshot;
                    const result = p.edits ? batch(next, p.edits) : mutate(next, p);
                    if (persist && result.ok) {
                        persist(next);
                        snapshot.restore(next);
                    }
                    return result;
                };
                return observations ? observations.run(p, execute) : execute();
            } catch (e) {
                if (e instanceof Fault) return { ok: false, code: e.message };
                throw e;
            }
        }
    }, {
        async authorize(p) {
            if (p.reads && selected && p.reads.some(read => !selected.has(read.path))) return "deny";
            if (p.edits?.some(edit => !allowed.has(edit.path))) return "deny";
            if ((p.kind === "edit" || p.kind === "write") && !allowed.has(p.path)) return "deny";
            const delegation = p.kind === "delegate_review";
            if (delegation && !reviewPaths.has(p.path)) return "deny";
            const turn = JSON.stringify([p.sessionId, p.turn]);
            const key = JSON.stringify([p.sessionId, p.operationId]);
            return { expiresAt: Number.MAX_SAFE_INTEGER, consume() {
                if (used.has(key)) return "already_used";
                if (delegation && delegated.has(turn)) return "review_limit";
                if (delegation) delegated.add(turn);
                used.add(key);
            } };
        }
    }, active);
}

// Repeated ranges cannot multiply a file's allowance. Short files return unused batch bytes to larger peers.
function readPages(source: SourceView, reads: Plan[]) {
    const resolved = reads.map(read => {
        const file = source.get(read.path);
        check(file, "outside_selection");
        check(read.revision === undefined || read.revision === file.revision, "stale_revision");
        const data = lines(file.content);
        const matches = read.functionName && cFunctions(file).filter(s => s.name === read.functionName);
        check(!read.functionName || matches?.length === 1, "function_unresolved");
        const span = matches ? matches[0] : undefined;
        const offset = read.offset ?? span?.first ?? 1;
        const last = span?.last ?? data.length;
        check(span ? offset >= span.first && offset <= last : offset === 1 || offset <= last, "invalid_offset");
        const est = data.slice(offset - 1, Math.min(last, offset - 1 + read.limit!))
            .reduce((sum, line) => sum + bytes(line) + 2, 160);
        return { read, file, data, span, offset, last, est };
    });
    const groups = new Map<string, number[]>();
    resolved.forEach((entry, idx) => {
        const list = groups.get(entry.file.path) ?? [];
        list.push(idx);
        groups.set(entry.file.path, list);
    });
    const order = [...groups.entries()].sort((a, b) =>
        a[1].reduce((s, i) => s + resolved[i].est, 0) - b[1].reduce((s, i) => s + resolved[i].est, 0));
    let batchRemaining = maxBatchBytes - reads.length - 1;
    const pages: unknown[] = new Array(reads.length);
    for (let g = 0; g < order.length; g++) {
        const indices = order[g][1];
        const filesLeft = order.length - g;
        let available = Math.min(maxBytes, Math.floor(batchRemaining / filesLeft));
        let pathUsed = 0;
        for (let k = 0; k < indices.length; k++) {
            const idx = indices[k];
            const { read, file, data, span, offset, last } = resolved[idx];
            const page = { path: file.path, revision: file.revision, offset, total: data.length, lexicalFunction: span };
            const share = Math.floor(available / (indices.length - k));
            let space = share - bytes(JSON.stringify({ ...page, end: data.length, eof: false, source: "", next_offset: data.length }));
            let end = offset - 1;
            while (end < last && end - offset + 1 < read.limit!) {
                space -= bytes(JSON.stringify(data[end])) - 2 + (end === offset - 1 ? 0 : 2);
                if (space < 0) break;
                end++;
            }
            check(end >= offset || !data.length, "line_too_large");
            const result = { ...page, end, eof: end >= last, source: data.slice(offset - 1, end).join("\n"),
                next_offset: end < last ? end + 1 : undefined };
            const used = bytes(JSON.stringify(result));
            check(used <= share, "too_large");
            available -= used;
            pathUsed += used;
            pages[idx] = result;
        }
        batchRemaining -= pathUsed;
    }
    return output(pages, maxBatchBytes);
}
