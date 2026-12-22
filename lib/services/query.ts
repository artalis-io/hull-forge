// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { SourceView } from "../project/snapshot.ts";
import { symbolLocations } from "../project/inspection.ts";
import { supervision } from "../supervision/service.ts";

import type { SearchKind } from "./ports.ts";

// Return locations, never source excerpts or project instructions.
export function projectQuery(snapshot: SourceView, baseline: string, captured: string) {
    const service = supervision({ snapshot, captured, proposal: undefined, facts: new Map() });
    return {
        ...service,
        status() { return { ...service.status(), baseline }; },
        search(kind: SearchKind, name: string, offset = 0) {
            check(kind === "definition" || kind === "references" || kind === "callers", "invalid_query");
            const result = symbolLocations(snapshot, kind, name);
            check(Number.isSafeInteger(offset) && offset >= 0 &&
                offset <= result.matches.length, "invalid_offset");
            const items = result.matches.slice(offset, offset + 8);
            const end = offset + items.length;
            return { baseline, kind, name, items, total: result.total, truncated: result.truncated,
                next: end < result.matches.length ? end : null };
        }
    };
}
