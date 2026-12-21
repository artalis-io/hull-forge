// SPDX-License-Identifier: AGPL-3.0-or-later
import { validModelLimits } from "../protocol/limits.ts";
import { check } from "../protocol/types.ts";
import { ProjectStore } from "../project/store.ts";
import { revisionView } from "../project/revision.ts";
import { configInput } from "../verification/input.ts";
import { capture, workspaceOrigin } from "./workspace.ts";

// Only workspace selection belongs to the standalone host checker.
export function checkSelection(args: string[], model: string) {
    const roots: string[] = [];
    let provider = "compatible", resume = "", window = 8192, output = 1024;
    for (let i = 0; i < args.length; i += 2) {
        const value = args[i + 1];
        check(value && !value.startsWith("--"), "missing_value");
        switch (args[i]) {
        // Older callers pass these two validated values. They confer no execution authority.
        case "--context": window = Number(value); break;
        case "--output": output = Number(value); break;
        case "--include": roots.push(value); break;
        case "--resume": resume = value; break;
        case "--model": model = value; break;
        case "--provider": provider = value; break;
        default: check(false, "invalid_selection");
        }
    }
    check(provider === "compatible" || provider === "herding", "invalid_selection");
    check(validModelLimits(window, output), "invalid_limits");
    return { provider, model, resume, roots };
}

export function freezeConfig(ctx: Hull.MainContext, sql: Hull.DbConnection, args: string[]) {
    const directory = ctx.env.PWD;
    check(directory && directory.startsWith("/"), "missing_directory_identity");
    const { roots, resume, provider, model } = checkSelection(args, ctx.env.FORGE_MODEL ?? "");
    const path = "tsconfig.json";
    const { files, baseline } = capture(roots.length ? roots : [path], []);
    const origin = workspaceOrigin(directory, baseline, provider, ctx.env.FORGE_HOST ?? "");
    const saved = resume ? new ProjectStore(sql, resume, origin, model).read() : undefined;
    const view = revisionView(files, saved);
    check(!view.dirty, "pending_edits");
    return configInput(directory, baseline, resume, view.changes.digest, view.approved.get(path)?.content);
}
