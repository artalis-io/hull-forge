// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Snapshot, SourceView } from "./snapshot.ts";

// The backing index has no mutation or checkpoint API. Overlay entries win.

export function repositoryView(overlay: Snapshot, index?: SourceView): SourceView {
    if (!index) return overlay;
    return {
        paths: () => index.paths(),
        get: path => overlay.get(path) ?? index.get(path)
    };
}
