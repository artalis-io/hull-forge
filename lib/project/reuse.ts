// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Message } from "../protocol/types.ts";

import { record } from "../protocol/types.ts";
import { lines } from "./lines.ts";

// Only the trusted project projection can supply file anchors. User conversation,
// tool text and compacted history cannot introduce a project message.
function anchors(project: readonly Message[]) {
    const visible = new Map<string, { revision: number, lines: string[] }>();
    for (const message of project) {
        if (message.role !== "user" || !message.content.startsWith('{"guidance":false,')) continue;
        let file;
        try { file = JSON.parse(message.content); } catch { continue; }
        if (typeof file.path === "string" && typeof file.content === "string" && Number.isSafeInteger(file.revision))
            visible.set(file.path, { revision: file.revision, lines: lines(file.content) });
    }
    return visible;
}

// An engineering read can mix visible source with new ranges. Keep the
// original order and all navigation metadata, including lexical spans.
function batchReference(files: ReturnType<typeof anchors>, reads: unknown[], pages: unknown[]) {
    if (!reads.length || reads.length > 4 || reads.length !== pages.length) return;
    let changed = false;
    const projected = pages.map((page, i) => {
        const read = reads[i];
        if (!record(read) || !record(page) || typeof page.path !== "string" || page.path !== read.path ||
            typeof page.source !== "string" || !page.source || typeof page.offset !== "number" ||
            !Number.isSafeInteger(page.offset) || page.offset < 1 ||
            (read.offset !== undefined && read.offset !== page.offset) ||
            (read.revision !== undefined && read.revision !== page.revision) ||
            Object.hasOwn(page, "identical_lines_in_project")) return page;
        const file = files.get(page.path);
        if (!file || file.revision !== page.revision || file.lines.length !== page.total) return page;
        const rows = page.source.split("\n");
        const first = page.offset;
        if (!rows.every((row, j) => file.lines[first - 1 + j] === row)) return page;
        const { source, ...metadata } = page;
        const ref = { ...metadata, identical_lines_in_project: { path: page.path, first, count: rows.length } };
        if (JSON.stringify(ref).length >= JSON.stringify(page).length) return page;
        changed = true;
        return ref;
    });
    return changed ? JSON.stringify(projected) : undefined;
}

function sourceReference(files: ReturnType<typeof anchors>, args: string, text: string) {
    if (!files.size) return;
    let input, result;
    try { input = JSON.parse(args); result = JSON.parse(text); } catch { return; }
    if (record(input) && Array.isArray(input.reads) && Array.isArray(result))
        return batchReference(files, input.reads, result);
    if (!record(input) || typeof input.path !== "string" || !record(result) ||
        Object.keys(result).some(k => !["revision", "lines", "next_offset", "evidence"].includes(k))) return;
    const source = files.get(input.path);
    const offset = input.offset ?? 1;
    if (!source || result.revision !== source.revision || typeof offset !== "number" ||
        !Number.isSafeInteger(offset) || offset < 1 || !Array.isArray(result.lines) || !result.lines.length ||
        !result.lines.every((line, i) => typeof line === "string" && source.lines[offset - 1 + i] === line)) return;
    return JSON.stringify({ revision: source.revision, next_offset: result.next_offset, evidence: result.evidence,
        identical_lines_in_project: { path: input.path, first: offset, count: result.lines.length } });
}

// Project only within this request. A summary or evicted result cannot be a referent.
// Both tool envelopes remain paired with their calls. Original journal messages stay intact.
export function reuseReads(messages: Message[], project: readonly Message[] = []) {
    const files = anchors(project);
    const reads = new Map<string, string>();
    const visible = new Map<string, string>();
    return messages.map(message => {
        if (message.role === "assistant") {
            for (const call of message.calls) if (call.name === "read") reads.set(call.id, call.arguments);
        }
        if (message.role !== "tool" || message.error || !reads.has(message.callId)) return message;
        const args = reads.get(message.callId)!;
        const reference = sourceReference(files, args, message.content);
        if (reference && reference.length < message.content.length) return { ...message, content: reference };
        const key = JSON.stringify([args, message.content]);
        const original = visible.get(key);
        if (!original) {
            visible.set(key, message.callId);
            return message;
        }
        const content = JSON.stringify({ identical_read_result_above: original });
        return content.length < message.content.length ? { ...message, content } : message;
    });
}
