// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Operation, SessionResult } from "../project/session.ts";
import type { RunUsage } from "./usage.ts";

export type Segment = { id: string, meter: RunUsage, tools: Operation[], errors: number, dispatchRounds: number };

// Run persistence uses the machine outcome. Prompt text, answers and patch bodies
// belong to the session checkpoint and stay out of the run accounting table.
export function runReceipt(outcome: SessionResult, segments: Segment[], meta: {
    id: string, runId: string, baseline: string, model: string, provider: string, host: string, elapsedMs: number,
    carriedFrom?: string, repairFrom?: string, experiment?: unknown, reuseReads: boolean, planContext: boolean
}) {
    const { tools, errors: toolErrors, meter } = segments[segments.length - 1];
    const { rc, error, progress, taskOutcome, pending } = outcome;
    return { version: 1, ...meta, progress, taskOutcome, pending, exit: rc, error,
        segments: segments.map(s => ({ id: s.id, usage: s.meter.report(), identities: s.meter.identities,
            dispatchRounds: s.dispatchRounds, toolCalls: s.tools.length,
            completedItems: s.tools.reduce((sum, op) => sum + (op.phase === "completed" ? op.items ?? 1 : 0), 0),
            tools: s.tools, toolErrors: s.errors })),
        status: rc === 130 ? "cancelled" : rc ? "failed" : toolErrors ? "completed_with_tool_errors" : "completed",
        toolErrors, usage: meter.report(), verification: "not_run", applied: false,
        approvedDigest: outcome.result.digest, proposalDigest: rc ? undefined : outcome.proposal.digest, tools };
}

export function recordRun(sql: Hull.DbConnection, receipt: ReturnType<typeof runReceipt>) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_runs_v1 (id TEXT, receipt TEXT)");
    sql.exec("INSERT INTO forge_runs_v1 VALUES (?,?)", [receipt.id, JSON.stringify(receipt)]);
}
