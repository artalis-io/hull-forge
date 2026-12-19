// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Journal } from "./journal.ts";
import type { Message, SessionEvent } from "../protocol/types.ts";

// Pure projection. A recorded approval or tool call never becomes executable work.
export function recover(events: SessionEvent[], summary?: Journal["summary"]) {
    let turn = 0, completed = true, start = 0, closed = false;
    const messages: Message[] = [];
    const seen = new Set<string>();
    const pending: string[] = [];
    const uncertain = new Set<string>();
    for (const [i, event] of events.entries()) {
        check(event.version === 1 && event.sequence === i + 1, "invalid_sequence");
        check(!closed, "session_closed");
        if (completed) {
            check(event.type === "state" && event.state === "preparing" && event.attempt === 0 &&
                event.turn === turn + 1, "invalid_turn");
            start = messages.length;
            turn++;
            completed = false;
        }
        check(event.turn === turn, "invalid_turn");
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
                messages.length = 0;
                messages.push({ role: "user", content: "Operator summary of earlier turns: " + summary.text });
            }
        }
    }
    if (summary) {
        const boundary = events[summary.covered - 1];
        check(boundary?.type === "state" && boundary.state === "completed" &&
            typeof summary.text === "string" && summary.text.trim() && summary.text.length <= 4096, "invalid_summary");
    }
    return { messages, turn, seen, completed, uncertain: Array.from(uncertain) };
}
