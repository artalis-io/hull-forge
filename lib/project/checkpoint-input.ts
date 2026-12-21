// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import { validExchange } from "../verification/records.ts";
import { Snapshot, validPath } from "./snapshot.ts";
import type { CheckpointInput } from "./checkpoints.ts";
import type { Counters } from "./metadata.ts";

function digest(value: unknown) {
    return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
function count(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}
function context(c: unknown) {
    check(record(c) && (c.auto === undefined || count(c.auto, 0, 16))
        && (c.tokens === undefined || count(c.tokens, 1, 32768))
        && (c.mapTokens === undefined || count(c.mapTokens, 0, 8192))
        && [c.scoped, c.skills, c.instructions].every(b => b === undefined || typeof b === "boolean")
        && (c.focus === undefined || c.focus === "." || (typeof c.focus === "string" && validPath(c.focus)))
        && (c.selected === undefined || (Array.isArray(c.selected) && c.selected.length <= 256 &&
            c.selected.every(validPath))), "invalid_checkpoint_context");
}

const counters: (keyof Counters)[] = ["observations", "repeated", "cacheHits", "changes",
    "resolved", "repeatsInRow", "reassessments"];

function evidence(e: unknown) {
    const totals = record(e) && e.counters;
    check(record(e) && record(totals) && counters.every(k => count(totals[k]))
        && Array.isArray(e.seen) && e.seen.length <= 512 && e.seen.every(digest)
        && Array.isArray(e.entries) && e.entries.length <= 32 && e.entries.every(item =>
            record(item) && typeof item.path === "string" && validPath(item.path)
            && [item.key, item.version, item.digest].every(digest))
        && Array.isArray(e.facts) && e.facts.length <= 512 && e.facts.every(item => record(item) &&
            (item.kind === "reassess" ? item.digest === undefined :
                (item.kind === "observation" || item.kind === "changed" || item.kind === "resolved") && digest(item.digest)))
        && record(e.blobs) && Object.entries(e.blobs).every(([key, text]) => digest(key) && typeof text === "string"),
        "invalid_checkpoint_observations");
}

export function validateInput(input: unknown): asserts input is CheckpointInput {
    check(record(input) && (input.prompt === undefined || typeof input.prompt === "string")
        && (input.carriedFrom === undefined || typeof input.carriedFrom === "string"), "invalid_checkpoint");
    new Snapshot(input.files);
    if (input.context !== undefined) context(input.context);
    if (input.observations !== undefined) evidence(input.observations);
    check(input.external === undefined || validExchange(input.external), "invalid_checkpoint_exchange");
    const task = input.task;
    if (task === undefined) return;
    const note = (s: unknown) => typeof s === "string" && s.length > 0 && s.length <= 1024;
    check(record(task) && typeof task.baseline === "string" && /^[a-f0-9]{64}$/.test(task.baseline)
        && typeof task.objective === "string" && task.objective.trim() && task.objective.length <= 8192
        && [task.constraints, task.decisions, task.obligations].every(a => Array.isArray(a) && a.every(note))
        && (task.blocker === undefined || note(task.blocker))
        && (task.steps === undefined || (Array.isArray(task.steps) && task.steps.every(s =>
            record(s) && note(s.text) && typeof s.done === "boolean")))
        && Array.isArray(task.evidence) && task.evidence.every(e =>
            record(e) && note(e.text) && typeof e.revision === "string"), "invalid_checkpoint_task");
}
