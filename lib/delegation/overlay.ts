// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { reconstruct } from "./completion.ts";
import type { Candidate } from "./completion.ts";
import { Snapshot } from "../project/snapshot.ts";
import { revision } from "../supervision/context.ts";
import type { Grant, Ticket } from "../services/jobs.ts";

export const obligations = ["review_combined_patch", "verify_cross_file_consistency", "run_independent_checks"] as const;

export function describeOverlay(grant: Grant, root: Ticket, base: Snapshot, id: string, next: Snapshot) {
    const { artifact, failures } = reconstruct(base, next, grant.policy.writable);
    check(!failures.includes("inconsistent_overlay"), "inconsistent_overlay");
    const state = next.serialize();
    const checkpoint = revision(["edit-v1", grant, root.id, root.prompt, id, artifact.digest, state, obligations]);
    return { checkpoint, artifact, failures, state, count: artifact.patch.length };
}

// A checkpoint is private working state. Only the terminal ledger report can
// authorize its reuse. The operator supplies that exact digest out of band.
export function editOverlay(sql: Hull.DbConnection, grant: Grant, root: Ticket, files: unknown,
    attempt: string, parent?: { id: string, checkpoint: string }, baselineCurrent?: () => boolean) {
    check(grant.incremental && grant.release === "patch" && grant.policy.taskClass === "edit" &&
        grant.policy.writable.length > 0, "invalid_incremental_grant");
    const base = new Snapshot(files);
    sql.exec("CREATE TABLE IF NOT EXISTS forge_edit_state_v1 (attempt TEXT PRIMARY KEY, snapshot TEXT NOT NULL)");
    const describe = (id: string, next: Snapshot) => describeOverlay(grant, root, base, id, next);
    let initial: Snapshot | undefined;
    if (parent) {
        const row = sql.query<{snapshot: string}>("SELECT snapshot FROM forge_edit_state_v1 WHERE attempt=?", [parent.id])[0];
        check(row, "missing_checkpoint");
        initial = Snapshot.load(JSON.parse(row.snapshot));
        check(describe(parent.id, initial).checkpoint === parent.checkpoint, "checkpoint_mismatch");
    }
    let latest: ReturnType<typeof describe> | undefined;
    let failed = false;
    function save(next: Snapshot) {
        check(!failed, "checkpoint_failed");
        failed = true;
        const value = describe(attempt, next);
        check(sql.exec("INSERT OR REPLACE INTO forge_edit_state_v1 VALUES (?,?)",
            [attempt, JSON.stringify(value.state)]) === 1, "checkpoint_failed");
        latest = value;
        failed = false;
    }
    // Preserve already validated edits if the next allowance ends before an edit.
    function suspend() {
        if (failed) return;
        if (!latest && initial) save(initial);
        return latest?.count ? latest.checkpoint : undefined;
    }
    function readCandidate(): Candidate {
        if (failed) return { failures: ["checkpoint_failed"] };
        let row: { snapshot: string } | undefined;
        try {
            // A continuation can finish without new mutations. Anchor its own
            // copy before recording a refusal or a deliverable proposal.
            if (!latest && initial) save(initial);
            if (!latest) return { failures: ["missing_required_changes"] };
            row = sql.query<{snapshot: string}>("SELECT snapshot FROM forge_edit_state_v1 WHERE attempt=?", [attempt])[0];
        } catch { return { failures: ["checkpoint_failed"] }; }
        if (!row) return { failures: ["checkpoint_failed"] };
        try {
            const restored = describe(attempt, Snapshot.load(JSON.parse(row.snapshot)));
            if (restored.checkpoint !== latest.checkpoint) return { failures: ["inconsistent_overlay"] };
            const { artifact, failures, checkpoint } = restored;
            return { artifact, failures, checkpoint };
        } catch { return { failures: ["inconsistent_overlay"] }; }
    }
    function candidate() {
        const value = readCandidate();
        if (baselineCurrent) {
            let fresh = false;
            try { fresh = baselineCurrent(); } catch { /* selection no longer readable */ }
            if (!fresh) value.failures.push("stale_baseline");
        }
        return value;
    }
    return { initial, save, suspend, candidate, obligations };
}
