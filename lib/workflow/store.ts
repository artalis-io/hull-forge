// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Plan } from "./plan.ts";

export function workflows(db: Hull.DbConnection) {
    check(db.backendName === "sqlite", "sqlite_required");
    db.exec("CREATE TABLE IF NOT EXISTS forge_workflows_v1 (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, plan TEXT NOT NULL)");
    return {
        load(id: string): Plan {
            const row = db.query<{plan: string}>("SELECT plan FROM forge_workflows_v1 WHERE id=?", [id])[0];
            check(row, "workflow_not_found");
            return JSON.parse(row.plan);
        },
        create(p: Plan) {
            check(db.exec("INSERT INTO forge_workflows_v1 VALUES (?,?,?) ON CONFLICT DO NOTHING",
                [p.id, p.revision, JSON.stringify(p)]) === 1, "workflow_exists");
        },
        save(p: Plan) {
            check(db.exec("UPDATE forge_workflows_v1 SET rev=?,plan=? WHERE id=? AND rev=?",
                [p.revision, JSON.stringify(p), p.id, p.revision - 1]) === 1, "stale_revision");
        }
    };
}
