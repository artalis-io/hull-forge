// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ProjectQuery, SearchKind } from "../services/ports.ts";
import { tool } from "./schema.ts";

export function searchTool(query: ProjectQuery) {
    return tool("forge_search", "Find definition, references or possible callers of an exact identifier. Cite the returned evidence verbatim for a revision-bound location.", {
        kind: { type: "string", enum: ["definition", "references", "callers"] },
        name: { type: "string", maxLength: 128 }, offset: { type: "integer", minimum: 0 }
    }, a => query.search(a.kind as SearchKind, a.name as string, a.offset as number));
}
