// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record, Fault } from "../protocol/types.ts";
import { Snapshot } from "../project/snapshot.ts";
import { inspectPatch } from "../project/review.ts";
import { changedLines } from "../project/lines.ts";

type Fields = Record<string, unknown>;
function text(value: unknown, limit: number) {
    check(typeof value === "string" && value.length <= limit, "invalid_capture");
    return value;
}

// Reconstruct the public fields. Never forward a raw agent response or proposal.
function project(topic: string, row: unknown, snapshot: Snapshot) {
    check(record(row), "invalid_capture");
    switch (topic) {
    case "manifest":
        check(typeof row.declared === "boolean" && Array.isArray(row.modules), "invalid_capture");
        return { runtime: text(row.runtime, 24), mode: text(row.mode, 32), declared: row.declared,
            modules: row.modules.map(m => text(m, 128)) };
    case "routes":
        return { method: text(row.method, 16), pattern: text(row.pattern, 512) };
    case "errors":
        return { message: text(row.message, 1024) };
    case "context":
        check(typeof row.truncated === "boolean", "invalid_capture");
        return { task: text(row.task, 48), text: text(row.text, 1536), truncated: row.truncated };
    case "validation": {
        const path = text(row.path, 256);
        check(snapshot.get(path) && /\.(js|lua|ts|mts)$/.test(path) && (typeof row.ok === "boolean" || row.ok === null) &&
            typeof row.findings === "number" && Number.isSafeInteger(row.findings) && row.findings >= 0, "invalid_capture");
        return { path, ok: row.ok, supported: row.ok !== null, findings: row.findings, error: text(row.error, 1024) };
    }
    default: throw new Fault("invalid_capture");
    }
}

export function capture(input: unknown) {
    check(record(input) && input.version === 1 && record(input.hull), "invalid_capture");
    const captured = text(input.captured, 48);
    check(Number.isFinite(Date.parse(captured)), "invalid_capture");
    const snapshot = new Snapshot(input.files);
    const facts = new Map<string, Fields[]>();
    for (const [topic, rows] of Object.entries(input.hull)) {
        check(["manifest", "routes", "errors", "validation", "context"].includes(topic)
            && Array.isArray(rows) && rows.length <= 4096, "invalid_capture");
        facts.set(topic, rows.map(row => project(topic, row, snapshot)));
    }
    let proposal;
    if (input.proposal !== undefined) {
        check(record(input.proposal), "invalid_capture");
        const digest = text(input.proposal.digest, 64);
        const changes = inspectPatch(snapshot, input.proposal.patch, digest).map(({ path, before, after }) => {
            const { firstChangedLine, removedLines, addedLines } = changedLines(before ?? "", after);
            return { path, created: before === null, firstChangedLine, removedLines, addedLines };
        });
        proposal = { digest, changes };
    }
    return { captured, snapshot, facts, proposal };
}

export type Capture = ReturnType<typeof capture>;
