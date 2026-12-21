// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { check } from "../protocol/types.ts";
import type { Checkpoint, CheckpointInput } from "./checkpoints.ts";
import { Snapshot } from "./snapshot.ts";
import { review } from "./review.ts";

// Three-way comparison at file granularity. Nothing inherits an old approval.
export function reconcile(parent: Checkpoint, source: string, files: CheckpointInput["files"], baseline: string) {
    const original = new Snapshot(parent.input.files);
    const current = new Snapshot(files);
    const next = current.copy();
    const previous = Snapshot.load(parent.working);
    const approved = Snapshot.load(parent.approved);
    const task = parent.input.task;
    check(task, "missing_task");
    const changed = [...new Set([...original.paths(), ...current.paths()])].sort()
        .filter(path => original.get(path)?.content !== current.get(path)?.content);
    const conflicts: string[] = [], integrated: string[] = [];
    for (const path of previous.paths()) {
        const before = original.get(path)?.content;
        const after = previous.get(path)!.content;
        const file = current.get(path);
        if (file?.content === after) {
            if (before !== after) integrated.push(path);
            continue;
        }
        // A checkout may already contain the previously approved intermediate version.
        const middle = approved.get(path)?.content;
        if (before === after && middle === before) continue;
        if (!file || (file.content !== before && file.content !== middle)) conflicts.push(path);
        else next.put(path, after, file.revision);
    }
    const proposed = review(current, next);
    const carried = { ...task, baseline, evidence: [], steps: task.steps?.map(step => ({ ...step, done: false })) };
    const plan = { source, from: task.baseline, baseline, changed, conflicts, integrated,
        invalidatedEvidence: task.evidence.length, task: carried, proposed };
    // The operator may filter or annotate the preview. Keep the decision inputs private,
    // including the source target and task arrays owned by the parent checkpoint.
    const target = parent.target;
    const taskJson = JSON.stringify(carried);
    const digest = encoding.hex.encode(crypto.sha256(JSON.stringify(["reconcile-v1", target, plan])));
    const preview: typeof plan & { digest: string } = JSON.parse(JSON.stringify({ ...plan, digest }));
    return {
        preview,
        accept(expected: string, writable: string[], context: CheckpointInput["context"], prompt: string): Checkpoint {
            check(expected === digest, "stale_plan");
            check(!conflicts.length, "reconciliation_conflict");
            check(proposed.patch.every(p => writable.includes(p.path)), "fresh_write_grants_required");
            const base = current.serialize();
            const captured = base.files.map(({ path, content }) => ({ path, content }));
            return { input: { files: captured, task: JSON.parse(taskJson), context, prompt, carriedFrom: source },
                working: next.serialize(), approved: base, undo: proposed.patch.length ? [base] : [],
                events: [], target,
                notice: "Changed baseline. Recheck all assumptions. Transferred edits are pending review.\n" };
        }
    };
}
