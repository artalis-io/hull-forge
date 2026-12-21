// SPDX-License-Identifier: AGPL-3.0-or-later
import { validateInput } from "./checkpoint-input.ts";
import { sessionTurns } from "../protocol/limits.ts";
import { Snapshot, bytes } from "./snapshot.ts";
import { check, record, Fault } from "../protocol/types.ts";
import { recover } from "../sessions/recovery.ts";
import type { Checkpoint } from "./checkpoints.ts";

// The format discriminator is independent of the store's optimistic writer version.
const schemaVersion = 1;

function validateImages(state: Checkpoint) {
    for (const image of [state.working, state.approved, ...state.undo]) {
        check(image && Array.isArray(image.files) && Array.isArray(image.revisions)
            && Array.isArray(image.changed), "invalid_checkpoint_image");
        Snapshot.load(image);
    }
}

export function encodeCheckpoint(state: Checkpoint) {
    validateInput(state.input);
    validateImages(state);
    const payload = JSON.stringify({ ...state, schemaVersion });
    check(bytes(payload) <= 16 * 1024 * 1024, "checkpoint_full");
    return payload;
}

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
    let raw: unknown;
    try { raw = JSON.parse(payload); } catch { throw new Fault("invalid_checkpoint"); }
    check(record(raw), "invalid_checkpoint");
    const { schemaVersion: version, ...body } = raw;
    check(version === undefined || version === schemaVersion, "unsupported_checkpoint_version");
    const state = body as Checkpoint;
    validateInput(state.input);
    const { turn } = describe(state);
    check(expected === undefined || turn === expected, "invalid_history");
    validateImages(state);
    return state;
}
