// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Artifact, Identity, Ledger, Report } from "./contracts.ts";

export class TaskLedger implements Ledger {
    private db: Hull.DbConnection;

    constructor(db: Hull.DbConnection) {
        check(db.backendName === "sqlite", "sqlite_required");
        this.db = db;
        db.exec(`CREATE TABLE IF NOT EXISTS forge_tasks_v1 (
            id TEXT PRIMARY KEY, delivery TEXT NOT NULL UNIQUE, fingerprint TEXT NOT NULL,
            report TEXT, digest TEXT, proposal TEXT)`);
    }

    // A null report means a live or interrupted claim. Neither is safe to retry.
    claim({ id, key, fingerprint }: Identity): Report | undefined {
        const created = this.db.exec(`INSERT INTO forge_tasks_v1 (id,delivery,fingerprint)
            VALUES (?,?,?) ON CONFLICT DO NOTHING`, [id, key, fingerprint]);
        if (created === 1) return;
        const row = this.db.query<{report: string | null}>(`SELECT report FROM forge_tasks_v1
            WHERE id=? AND delivery=? AND fingerprint=?`, [id, key, fingerprint])[0];
        check(row, "task_conflict");
        return row.report === null ? { taskId: id, status: "running" } : JSON.parse(row.report);
    }

    finish({ id, key, fingerprint }: Identity, report: Report, artifact?: Artifact) {
        check(this.db.exec(`UPDATE forge_tasks_v1 SET report=?,digest=?,proposal=?
            WHERE id=? AND delivery=? AND fingerprint=? AND report IS NULL`,
            [JSON.stringify(report), artifact?.digest ?? null, artifact ? JSON.stringify(artifact) : null,
                id, key, fingerprint]) === 1, "task_conflict");
    }

    find(id: string): Report | undefined {
        const row = this.db.query<{report: string | null}>(
            "SELECT report FROM forge_tasks_v1 WHERE id=?", [id])[0];
        if (row) return row.report === null ? { taskId: id, status: "running" } : JSON.parse(row.report);
    }

    status(id: string): Report {
        const report = this.find(id);
        check(report, "task_not_found");
        return report;
    }

    proposal(id: string, digest: string) {
        const row = this.db.query<{proposal: string}>(`SELECT proposal FROM forge_tasks_v1
            WHERE id=? AND digest=? AND proposal IS NOT NULL`, [id, digest])[0];
        check(row, "proposal_not_found");
        return row.proposal;
    }
}
