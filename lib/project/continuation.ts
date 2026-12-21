// SPDX-License-Identifier: AGPL-3.0-or-later
import { sessionTurns } from "../protocol/limits.ts";
import { check } from "../protocol/types.ts";
import type { Checkpoint } from "./checkpoints.ts";
import type { TaskState } from "./task.ts";
import { describe } from "./history.ts";

// Start a new bounded session from a sealed checkpoint. Preserve target pinning,
// reviewed content and operator facts. Never transfer an external request or grants.
export function continuation(parent: Checkpoint, source: string, baseline: string): Checkpoint {
    const { turn, pending } = describe(parent);
    const { task, files, prompt, context, observations } = parent.input;
    check(task && (task as TaskState).baseline === baseline && turn === sessionTurns, "completed_segment_required");
    check(!pending, "review_pending_edits");
    return { input: { task, files, prompt, context, observations, carriedFrom: source },
        working: parent.approved, approved: parent.approved, undo: [], events: [], target: parent.target,
        notice: "New session from an approved snapshot. Earlier conversation omitted. Read current files before editing.\n" };
}
