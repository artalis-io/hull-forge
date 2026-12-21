// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SavedChanges } from "./changes.ts";
import { review } from "./review.ts";
import { Snapshot } from "./snapshot.ts";

// All consumers compare the same three snapshots. Undo history also blocks export.
export function revisionView(files: unknown, saved?: SavedChanges) {
    const base = new Snapshot(files);
    const approved = saved ? Snapshot.load(saved.approved) : base;
    const pending = review(approved, saved ? Snapshot.load(saved.working) : approved);
    return { approved, changes: review(base, approved), pending, dirty: !!(saved?.undo.length || pending.patch.length) };
}
