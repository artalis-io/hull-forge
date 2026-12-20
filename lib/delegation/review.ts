// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";
import type { Finding, ReviewResult } from "./contracts.ts";

export const reviewInstruction = "Review the supplied files without edits. Return only JSON of the form " +
    '{"kind":"complete","findings":[{"code":"EXAMPLE","path":"file.ts","line":1,"severity":"medium","message":"Explain the issue"}]}. ' +
    "Use the actual file path and one-based line. Use 1-48 alphanumeric, dash or underscore characters for code. " +
    "Severity is low, medium, high or critical. Use at most 16 findings and 240 characters per message. " +
    'Return an empty findings array only after completing the review. If incomplete return {"kind":"incomplete"}.\n';

export function reviewFailure(code: string, cancelled: boolean): ReviewResult {
    if (cancelled) return { kind: "cancelled" };
    if (["output_exhausted", "token_budget_exhausted", "request_budget_exhausted", "context_exhausted",
        "prompt_too_long", "deadline_exceeded", "round_limit"].includes(code)) return { kind: "budget_exhausted" };
    return { kind: "failed", reason: code };
}

// Only the controller can classify transport, cancellation and budget outcomes.
export function parseReview(answer: string, files: readonly { path: string, content: string }[]): ReviewResult {
    const invalid = { kind: "invalid_output" } as const;
    if (answer.length > 32768) return invalid;
    let value;
    try { value = JSON.parse(answer); } catch { return invalid; }
    if (!record(value) || Object.keys(value).length !== 2 || value.kind !== "complete" ||
        !Array.isArray(value.findings) || value.findings.length > 16) return invalid;
    // Count keys in the wire representation too. JSON.parse alone collapses duplicate fields.
    const keys = answer.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g)?.filter(s => s.endsWith(":")).length;
    if (keys !== 2 + value.findings.length * 5) return invalid;
    const findings: Finding[] = [];
    for (const row of value.findings) {
        if (!record(row) || Object.keys(row).length !== 5) return invalid;
        const { code, path, line, severity, message } = row;
        const file = files.find(f => f.path === path);
        if (!file || typeof code !== "string" || !/^[A-Za-z0-9_-]{1,48}$/.test(code) ||
            typeof line !== "number" || !Number.isSafeInteger(line) || line < 1 ||
            typeof message !== "string" || !message.trim() || message.length > 240 ||
            !(severity === "low" || severity === "medium" || severity === "high" || severity === "critical")) return invalid;
        const lines = file.content.split(/\r\n?|\n/);
        if (!lines.at(-1)) lines.pop();
        if (line > lines.length || findings.some(f => f.code === code && f.path === path && f.line === line)) return invalid;
        findings.push({ code, path: file.path, line, severity, message });
    }
    return { kind: "complete", findings };
}
