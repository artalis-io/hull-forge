// SPDX-License-Identifier: AGPL-3.0-or-later
import { changedLines } from "./lines.ts";
import type { ChangeReview, Workspace } from "./session-api.ts";

// Previews never mint a review receipt or include source bodies.
export function pendingFiles(changes: Pick<ChangeReview, "preview">) {
    return changes.preview().map(({ path, before, after }) => {
        const { removed, added, ...span } = changedLines(before ?? "", after);
        return { path, created: before === null, ...span };
    });
}

export function contextSummary(workspace: Workspace) {
    const { guidance, automatic, omitted, mapped, estimatedTokens } = workspace.context;
    return { guidance, automatic, omitted, mapped, estimatedTokens, plan: workspace.contextPlan?.() ?? "disabled" };
}

export type CompletionSource = {
    commands: string[]
    paths: readonly string[]
    pending: () => string[]
};
