// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Snapshot } from "./snapshot.ts";
import { check } from "../protocol/types.ts";
import { externalStatus } from "../verification/external.ts";
import type { Exchange } from "../verification/external.ts";
import type { Evidence } from "./evidence.ts";
import type { Checkpoint } from "./checkpoints.ts";
import { revisionView } from "./revision.ts";
import { gitPatch } from "./export.ts";

export function reviewSaved<T>(saved: Checkpoint, files: unknown, id: string, baseline: string,
    status: (overlay: string, approved: Pick<Snapshot, "get">, dirty: boolean) => T) {
    const { approved, changes, pending, dirty } = revisionView(files, saved);
    const state = saved.events.findLast(e => e.type === "state");
    const progress = saved.input.observations as Evidence | undefined;
    const verification = status(changes.digest, approved, dirty);
    const external = externalStatus(saved.input.external as Exchange | undefined,
        { session: id, baseline, overlay: changes.digest }, dirty);
    return { id, carriedFrom: saved.input.carriedFrom, baseline, approved: changes, pending,
        verification, externalReport: external, progress: progress && { counters: progress.counters, facts: progress.facts },
        task: saved.input.task, suspended: state?.suspended === true };
}

export function exportSaved(saved: Checkpoint, files: unknown, paths: string[]) {
    const { changes, dirty } = revisionView(files, saved);
    check(!dirty && changes.patch.length, "approval_required");
    return gitPatch(files, changes.patch, changes.digest, paths);
}
