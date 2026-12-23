// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Artifact, CompletionFailure } from "./contracts.ts";
import type { Snapshot } from "../project/snapshot.ts";
import { review } from "../project/review.ts";

// Recompute from the durable files. A changed-path index alone is insufficient.
export function reconstruct(base: Snapshot, working: Snapshot, writable: string[]) {
    const changed = new Set(working.changes().map(f => f.path));
    const artifact = review(base, working);
    const failures: CompletionFailure[] = [];
    const paths = base.paths();
    if (paths.length !== working.paths().length || paths.some(path => {
        const next = working.get(path);
        return !next || changed.has(path) !== (next.revision > 1) ||
            (changed.has(path) && !writable.includes(path)) ||
            (!changed.has(path) && next.content !== base.get(path)!.content);
    })) failures.push("inconsistent_overlay");
    if (writable.some(path => !artifact.patch.some(p => p.path === path)))
        failures.push("missing_required_changes");
    return { artifact, failures };
}

export type Candidate = { artifact?: Artifact, failures: CompletionFailure[], checkpoint?: string };

// The model response has no authority over the proposal or its digest.
export function finalizeProposal(candidate: Candidate, digest: string,
    failedTools: readonly string[], interrupted = false) {
    const failures = candidate.failures.slice();
    const edit = (name: string) => ["edit", "write", "edit_batch"].includes(name);
    if (failedTools.some(edit)) failures.push("unfinished_edit_operations");
    if (failedTools.some(name => !edit(name))) failures.push("failed_non_edit_operations");
    if (interrupted) failures.push("interrupted_operation");
    if (!digest) failures.push("proposal_digest_missing");
    else if (candidate.artifact && candidate.artifact.digest !== digest) failures.push("proposal_digest_mismatch");
    if (!candidate.checkpoint && !failures.length) failures.push("checkpoint_failed");
    if (!candidate.artifact && !failures.length) failures.push("missing_required_changes");
    const artifact = failures.length ? undefined : candidate.artifact;
    return { failures, artifact };
}
