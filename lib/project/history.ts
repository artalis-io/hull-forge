// SPDX-License-Identifier: AGPL-3.0-or-later
import { sessionTurns } from "../protocol/limits.ts";
import { Snapshot } from "./snapshot.ts";
import { check } from "../protocol/types.ts";
import { recover } from "../sessions/recovery.ts";
import type { Checkpoint } from "./checkpoints.ts";

export function describe(state: Checkpoint) {
    check(state.target && typeof state.target === "string" && Array.isArray(state.events)
        && state.events.length <= 32768 && Array.isArray(state.undo) && state.undo.length <= sessionTurns
        && typeof state.notice === "string", "invalid_checkpoint");
    const prior = recover(state.events);
    check((prior.completed || prior.suspended) && prior.turn > 0 && prior.turn <= sessionTurns && !prior.uncertain.length, "incomplete_session");
    const messages = state.events.flatMap(e => e.type === "message" &&
        (e.message.role === "user" || e.message.role === "assistant") ? [e.message.content] : []);
    return { turn: prior.turn, pending: state.undo.length, search: messages.join("\n").toLowerCase() };
}

export function decodeCheckpoint(payload: string, expected?: number) {
    const state: Checkpoint = JSON.parse(payload);
    const { turn } = describe(state);
    check(expected === undefined || turn === expected, "invalid_history");
    Snapshot.load(state.working);
    Snapshot.load(state.approved);
    for (const image of state.undo) Snapshot.load(image);
    return state;
}
