// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { ProjectStore, projectCatalog } from "../project/store.ts";
import { workspaceOrigin } from "./workspace.ts";
import { revisionView } from "../project/revision.ts";

// Only local browsing crosses baselines. Reconstruct the exact origin before opening any payload.
export function archive(sql: Hull.DbConnection, directory: string | undefined) {
    check(directory && directory.startsWith("/"), "workspace_directory_required");
    const catalog = projectCatalog(sql, JSON.stringify(["forge-v1", directory]).slice(0, -1) + ",");
    function identity(inner: string, model: string) {
        const [, , baseline, provider, host] = JSON.parse(inner);
        check(typeof model === "string" && typeof host === "string" && typeof baseline === "string" &&
            /^[a-f0-9]{64}$/.test(baseline) && (provider === "compatible" || provider === "herding") &&
            workspaceOrigin(directory, baseline, provider, host) === inner,
            "session_origin_mismatch");
        return { baseline, provider, host, model };
    }
    function open(id: string) {
        const { host, model } = catalog.lookup(id);
        const meta = identity(host, model);
        const saved = new ProjectStore(sql, id, host, model).read();
        check(saved.input.task?.baseline === meta.baseline, "session_origin_mismatch");
        return { meta, saved };
    }
    return {
        list(offset: number) {
            const { entries, more } = catalog.page(offset);
            return { entries: entries.map(({ host, model, ...row }) => ({ ...row, ...identity(host, model) })), more };
        },
        history(id: string) {
            const { meta, saved } = open(id);
            const { changes, pending } = revisionView(saved.input.files, saved);
            return { id, ...meta, task: saved.input.task, paths: saved.input.files.map(f => f.path),
                approved: changes, pending, carriedFrom: saved.input.carriedFrom,
                messages: saved.events.flatMap(e => e.type === "message" &&
                    (e.message.role === "user" || e.message.role === "assistant") && e.message.content
                    ? [{ turn: e.turn, role: e.message.role, content: e.message.content }] : []) };
        },
        source(id: string, provider: string, host: string, model: string) {
            const { meta, saved } = open(id);
            check(meta.provider === provider && meta.host === host && meta.model === model, "session_origin_mismatch");
            return saved;
        }
    };
}
