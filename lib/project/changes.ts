// SPDX-License-Identifier: AGPL-3.0-or-later
import { review } from "./review.ts";
import { Snapshot } from "./snapshot.ts";

type Image = ReturnType<Snapshot["serialize"]>
export type SavedChanges = { working: Image, approved: Image, undo: Image[] }

// Review receipts are intentionally transient. Reopening or switching branches
// requires inspecting the pending changes again.
export class Changes {
    private original: Snapshot;
    private working: Snapshot;
    private approved: Snapshot;
    private history: Snapshot[];
    private reviewed?: string;

    constructor(original: Snapshot, working: Snapshot, prior?: SavedChanges) {
        this.original = original;
        this.working = working;
        this.approved = prior ? Snapshot.load(prior.approved) : original;
        this.history = prior ? prior.undo.map(Snapshot.load) : [];
    }

    serialize(): SavedChanges {
        return { working: this.working.serialize(), approved: this.approved.serialize(),
            undo: this.history.map(snapshot => snapshot.serialize()) };
    }

    get pendingTurns() { return this.history.length; }
    result() { return review(this.original, this.approved); }

    begin() {
        this.reviewed = undefined;
        return this.working.copy();
    }

    complete(before: Snapshot) {
        if (review(before, this.working).patch.length) this.history.push(before);
        const pending = review(this.approved, this.working).patch.length;
        if (!pending) this.history.length = 0;
        return pending;
    }

    preview() { return review(this.approved, this.working); }

    inspect() {
        const diff = this.preview();
        this.reviewed = diff.patch.length ? diff.digest : undefined;
        return { patch: diff.patch, digest: this.reviewed };
    }

    decide(path: string, action: "approve" | "reject", writable: readonly string[]) {
        const diff = this.preview();
        if (!this.reviewed || this.reviewed !== diff.digest) return { status: "unreviewed" as const };
        if (!diff.patch.some(item => item.path === path)) return { status: "missing" as const };
        if (action === "approve") {
            if (!writable.includes(path)) return { status: "denied" as const };
            this.approved = this.approved.withFileFrom(this.working, path);
        } else this.working.restore(this.working.withFileFrom(this.approved, path));
        this.reviewed = undefined;
        // An older turn snapshot could reverse a file decision. Undo only the remaining proposal.
        const remaining = this.preview().patch.length;
        this.history = remaining ? [this.approved.copy()] : [];
        return { status: action === "approve" ? "approved" as const : "rejected" as const, remaining };
    }

    approve(writable: readonly string[]) {
        const diff = review(this.approved, this.working);
        if (!diff.patch.length) return { status: "empty" as const };
        if (this.reviewed !== diff.digest) return { status: "unreviewed" as const };
        if (diff.patch.some(c => !writable.includes(c.path))) return { status: "denied" as const };
        this.approved = this.working.copy();
        this.reviewed = undefined;
        this.history.length = 0;
        return { status: "approved" as const, digest: diff.digest };
    }

    rollback(mode: "undo" | "reject") {
        if (!this.history.length) return;
        this.working.restore(mode === "undo" ? this.history.pop()! : this.approved);
        if (mode === "reject") this.history.length = 0;
        this.reviewed = undefined;
        return review(this.approved, this.working).patch.length;
    }
}
