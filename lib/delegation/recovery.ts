// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { Snapshot } from "../project/snapshot.ts";
import { gitPatch } from "../project/export.ts";
import { changedLines } from "../project/lines.ts";
import { revision } from "../supervision/context.ts";
import { describeOverlay, obligations } from "./overlay.ts";
import type { Grant, Ticket } from "../services/jobs.ts";
import type { Report } from "./contracts.ts";

// Inspect a consistent private database copy. This port cannot issue a claim,
// store an artifact, authorize a release or change a terminal receipt.
export function recoverProposal(sql: Pick<Hull.DbConnection, "query">, rootId: string,
    source: { baseline: string, files: { path: string, content: string }[] }, reviewDigest?: string) {
    const row = sql.query<{config: string}>("SELECT config FROM forge_mcp_grant WHERE slot=1")[0];
    check(row, "missing_grant");
    const grant: Grant = JSON.parse(row.config);
    check(grant.incremental && grant.release === "patch" && grant.policy.taskClass === "edit", "invalid_incremental_grant");
    check(grant.baseline === source.baseline, "stale_baseline");
    const root = sql.query<Ticket>("SELECT id,prompt,state FROM forge_mcp_jobs WHERE id=?", [rootId])[0];
    check(root?.state === "claimed", "recovery_unavailable");
    const link = sql.query<{child: string, parent: string}>(`SELECT child,parent FROM forge_attempts_v1 a
        WHERE root=? AND NOT EXISTS (SELECT 1 FROM forge_attempts_v1 b WHERE b.parent=a.child)`, [rootId])[0];
    function terminal(id: string): Report {
        const receipt = sql.query<{report: string}>("SELECT report FROM forge_tasks_v1 WHERE id=?", [id])[0];
        check(receipt?.report, "uncertain_attempt");
        const report: Report = JSON.parse(receipt.report);
        check(report.taskId === id && report.usage?.worker.reserved === 0, "uncertain_attempt");
        return report;
    }
    const active = terminal(link?.child ?? rootId);
    check(active.status === "suspended_budget" || (active.status === "failed" &&
        (active.completionFailures?.length || active.error === "incomplete_change_set")), "recovery_unavailable");
    if (link) {
        const parent = terminal(link.parent);
        check(parent.status === "suspended_budget" && parent.checkpoint &&
            revision(["continue-v1", rootId, { id: link.parent, checkpoint: parent.checkpoint }]) === link.child,
            "checkpoint_mismatch");
    }
    // Legacy continuations with no new edits used the parent's sealed snapshot.
    // Never fall back past an unsealed child mutation.
    let anchor = active;
    if (!active.checkpoint && active.error === "incomplete_change_set" && link) {
        check(!sql.query("SELECT 1 FROM forge_edit_state_v1 WHERE attempt=?", [link.child]).length, "unsealed_overlay");
        anchor = terminal(link.parent);
    }
    check(anchor.checkpoint, "unsealed_overlay");
    const saved = sql.query<{snapshot: string}>("SELECT snapshot FROM forge_edit_state_v1 WHERE attempt=?", [anchor.taskId])[0];
    check(saved, "missing_checkpoint");
    const value = describeOverlay(grant, root, new Snapshot(source.files), anchor.taskId, Snapshot.load(JSON.parse(saved.snapshot)));
    check(value.checkpoint === anchor.checkpoint, "checkpoint_mismatch");
    const { patch, digest } = value.artifact;
    const patchFingerprint = patch.length ? revision(gitPatch(source.files, patch, digest, grant.policy.writable)) : undefined;
    const sealed = active.privateProposal;
    if (sealed) check(sealed.digest === digest && sealed.files === patch.length, "proposal_digest_mismatch");
    // Historical records have no separate finalization receipt. Allow local
    // inspection only, without retrospectively certifying the original turn.
    const legacy = active.error === "incomplete_change_set" ||
        (active.completionFailures?.length === 1 && active.error === "invalid_completion_response");
    const reviewState = value.failures.length || !patch.length ? "blocked" :
        active.status === "suspended_budget" ? "suspended_review" :
        sealed ? "private_review" : legacy ? "legacy_inspection" : "blocked";
    if (reviewDigest !== undefined)
        check(reviewState !== "blocked" && reviewDigest === digest, "review_unavailable");
    const changes = reviewDigest === undefined ? undefined : patch.map(p => ({
        path: p.path, ...changedLines(p.before ?? "", p.after)
    }));
    return { status: "recovered_private", digest, files: patch.length, patchFingerprint,
        reviewState, changes,
        completion: active.status === "suspended_budget" ? "unfinished" : "refused",
        releaseAuthorized: false,
        overlayFailures: value.failures, completionFailures: active.completionFailures ?? null,
        terminalError: active.error, obligations, delivery: "approval_required", acceptance: "verification_pending" };
}
