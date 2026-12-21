// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Fact, Phase } from "../protocol/types.ts";
import { projectTools } from "./registry.ts";

type Parameters = { fields: string[], pattern?: string };
export type ToolTrace = Parameters & { id: string, name: string, phase: Phase, reason?: string, bytes?: number };

// Local display projection only. Never copy raw arguments, replacements,
// file bodies or tool results into progress events or the transcript.
export function toolTrace(show: (row: ToolTrace) => void) {
    const tools = projectTools(true, new Set(), true, undefined, true);
    const calls = new Map<string, Parameters>();
    return (event: Fact) => {
        if (event.type === "message" && event.message.role === "assistant") {
            calls.clear();
            for (const call of event.message.calls) {
                const plan = tools.find(t => t.schema.name === call.name)?.plan(call.arguments);
                if (!plan) continue;
                const fields = plan.paths
                    ? ["paths=" + JSON.stringify(plan.paths), "edits=" + plan.edits!.length]
                    : ["path=" + JSON.stringify(plan.path)];
                for (const key of ["offset", "limit", "revision"] as const) {
                    if (plan[key] !== undefined) fields.push(key + "=" + plan[key]);
                }
                calls.set(call.id, { fields, pattern: plan.pattern });
            }
        }
        if (event.type !== "operation") return;
        const { operationId: id, callId, name, phase, reason, bytes } = event;
        if (phase === "proposed" || phase === "approval_requested" || phase === "authorized") return;
        const args = calls.get(callId);
        show({ id, name, phase, reason, bytes, fields: args?.fields ?? [], pattern: args?.pattern });
        if (phase !== "started") calls.delete(callId);
    };
}

export function toolText(row: ToolTrace, reveal: boolean) {
    const fields = row.fields.slice();
    if (row.pattern !== undefined) fields.push("pattern=" + (reveal ? JSON.stringify(row.pattern) : "<hidden>"));
    const status = row.phase === "completed" ? "done" : row.phase === "started" ? "running" : row.phase;
    const detail = row.reason ? "  " + row.reason : row.bytes !== undefined ? "  " + row.bytes + " B" : "";
    return "  " + status + "  " + row.name + "(" + fields.join(", ") + ")" + detail;
}
