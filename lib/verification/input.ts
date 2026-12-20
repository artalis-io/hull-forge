// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { capture } from "../standalone/workspace.ts";
import { options } from "../standalone/options.ts";
import { ProjectStore } from "../project/store.ts";
import { Snapshot } from "../project/snapshot.ts";
import { review } from "../project/review.ts";
import { digest } from "./ledger.ts";

export function freezeConfig(ctx: Hull.MainContext, sql: Hull.DbConnection, args: string[]) {
    check(ctx.env.PWD?.startsWith("/"), "missing_directory_identity");
    const opt = options(args, ctx.env.FORGE_MODEL ?? "");
    check(!opt.prompt && !opt.latest && !opt.probe && !opt.review && !opt.list && !opt.exportPatch &&
        !opt.inspection && !opt.planner && !opt.projectTokens && !opt.readLines && !opt.reuse && !opt.repairFrom && !opt.experiment && !opt.constraints.length && !opt.writable.length && !opt.line, "invalid_selection");
    const path = "tsconfig.json";
    const { files, baseline } = capture(opt.roots.length ? opt.roots : [path], []);
    const base = new Snapshot(files);
    let revision = base;
    if (opt.resume) {
        const origin = JSON.stringify(["forge-v1", ctx.env.PWD, baseline, opt.provider, ctx.env.FORGE_HOST ?? ""]);
        const saved = new ProjectStore(sql, opt.resume, origin, opt.model).read();
        revision = Snapshot.load(saved.approved);
        check(!saved.undo.length && !review(revision, Snapshot.load(saved.working)).patch.length, "pending_edits");
    }
    const input = revision.get(path)?.content;
    check(input, "missing_config");
    return { input, scope: { path, session: opt.resume || null, directory: digest(ctx.env.PWD!),
        baseline, overlay: review(base, revision).digest, inputDigest: digest(input) } };
}
