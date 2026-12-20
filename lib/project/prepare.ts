// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import { Snapshot } from "./snapshot.ts";
import { discover } from "../resources/catalog.ts";
import { expandPrompt } from "../resources/prompts.ts";
import { projectContext } from "./context.ts";

export function prepare(input: Record<string, unknown>, writable: string[], active?: readonly string[], scoped = false, source?: Snapshot) {
    check(typeof input.prompt === "string" && (input.context === undefined || record(input.context)), "invalid_input");
    const original = new Snapshot(input.files);
    const snapshot = original.copy();
    const catalog = discover(original);
    const prompt = expandPrompt(original, input.prompt, catalog);
    const options = input.context;
    function contextFor(names?: readonly string[]) {
        const edits = !names || names.includes("edit") || names.includes("write") || names.includes("edit_batch");
        const visible = names && !names.includes("read") ? { ...catalog, skills: [] } : catalog;
        return projectContext(original, options, prompt, edits ? writable : [], visible, scoped || options?.scoped === true ? writable : [], source);
    }
    const context = contextFor(active);
    return { original, snapshot, prompt, context, catalog, contextFor };
}
