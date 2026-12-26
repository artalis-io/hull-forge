// SPDX-License-Identifier: AGPL-3.0-or-later
import { sessionTurns } from "../protocol/limits.ts";
import { summaryMessage } from "../context/compact.ts";
import { check } from "../protocol/types.ts";
import type { Journal } from "./journal.ts";
import type { Message, SessionEvent } from "../protocol/types.ts";

// Only explicit standalone checkpoints at a clean request boundary can be continued.
export function budgetBoundary(events: SessionEvent[]) {
    const end = events.at(-1);
    if (end?.type !== "state" || end.state !== "failed" || end.turn >= sessionTurns ||
        !["call_limit", "output_exhausted", "round_limit", "campaign_limit", "terminal_call_failed"].includes(end.code ?? "")) return false;
    for (let i = events.length - 2; i >= 0 && events[i].turn === end.turn; i--) {
        if (events[i].type === "provider") return false;
        if (events[i].type === "request") return true;
    }
    return false;
}

// Pure projection. A recorded approval or tool call never becomes executable work.
export function recover(events: SessionEvent[], summary?: Journal["summary"]) {
    let suspended = false;
    let turn = 0, completed = true, start = 0, closed = false;
    const messages: Message[] = [];
    let through = 0, lastAuto = 0, replacement: Message | undefined;
    const seen = new Set<string>();
    const pending: string[] = [];
    const uncertain = new Set<string>();
    for (const [i, event] of events.entries()) {
        check(event.version === 1 && event.sequence === i + 1, "invalid_sequence");
        check(!closed, "session_closed");
        if (event.type === "compaction") {
            check(event.turn === turn && turn > 0 && !pending.length && event.revision === 1 &&
                (completed || suspended ? event.reason === "manual" : ["threshold", "overflow"].includes(event.reason)) &&
                Number.isSafeInteger(event.through) && event.through > lastAuto && event.through <= messages.length &&
                messages[event.through]?.role !== "tool" && typeof event.summary === "string" &&
                event.summary.trim() && event.summary.length <= 4096, "invalid_compaction");
            lastAuto = event.through;
            if (event.through <= through) continue;
            through = event.through;
            replacement = summaryMessage(event.summary);
            continue;
        }
        if (completed || suspended) {
            suspended = false;
            check(event.type === "state" && event.state === "preparing" && event.attempt === 0 &&
                event.turn === turn + 1, "invalid_turn");
            start = messages.length;
            turn++;
            completed = false;
        }
        check(event.turn === turn, "invalid_turn");
        if (event.type === "state" && event.suspended) {
            check(budgetBoundary(events.slice(0, i + 1)) && !pending.length && !uncertain.size &&
                messages[start]?.role === "user" && ["tool", "user"].includes(messages.at(-1)?.role ?? ""),
                "unsafe_suspension");
            suspended = true;
            continue;
        }
        if (event.type === "state" && (event.state === "failed" || event.state === "cancelled")) closed = true;
        if (event.type === "operation") {
            if (event.phase === "started" || (event.phase === "interrupted" && event.uncertain))
                uncertain.add(event.operationId);
            if (event.phase === "completed" || event.phase === "failed") uncertain.delete(event.operationId);
        }
        if (event.type === "message") {
            const m = event.message;
            check(typeof m.content === "string", "invalid_message");
            if (m.role === "tool") {
                check(pending.length && pending.shift() === m.callId && typeof m.error === "boolean", "invalid_result");
            } else {
                check(!pending.length, "missing_result");
                if (m.role === "assistant") {
                    check(Array.isArray(m.calls), "invalid_calls");
                    for (const c of m.calls) {
                        check(typeof c.id === "string" && c.id && !seen.has(c.id) &&
                            typeof c.name === "string" && typeof c.arguments === "string", "invalid_call");
                        seen.add(c.id);
                        pending.push(c.id);
                    }
                } else check(m.role === "user", "invalid_role");
            }
            messages.push(m);
        }
        if (event.type === "state" && event.state === "completed") {
            check(!pending.length && !uncertain.size && messages[start]?.role === "user" &&
                (messages.at(-1)?.role === "assistant" || messages.at(-1)?.role === "tool"), "incomplete_turn");
            completed = true;
            if (summary?.covered === event.sequence) {
                through = messages.length;
                replacement = { role: "user", content: "Operator summary of earlier turns: " + summary.text };
            }
        }
    }
    if (summary) {
        const boundary = events[summary.covered - 1];
        check(boundary?.type === "state" && boundary.state === "completed" &&
            typeof summary.text === "string" && summary.text.trim() && summary.text.length <= 4096, "invalid_summary");
    }
    const count = messages.length;
    if (replacement) messages.splice(0, through, replacement);
    return { messages, count, through, turn, seen, completed, suspended, uncertain: Array.from(uncertain) };
}
