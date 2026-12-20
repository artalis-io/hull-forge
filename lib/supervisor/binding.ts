// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Ledger, Report } from "../delegation/contracts.ts";
import { workflows } from "../workflow/store.ts";

export function bindings(sql: Hull.DbConnection, flow: string, step: string) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_step_workers_v1 (worker TEXT PRIMARY KEY, flow TEXT, step TEXT, UNIQUE(flow,step))");
    function owns(id: string) {
        return sql.query("SELECT worker FROM forge_step_workers_v1 WHERE worker=? AND flow=? AND step=?",
            [id, flow, step]).length === 1;
    }
    function bind(ledger: Ledger, revision: number): Ledger {
        return {
            claim(identity) {
                let prior: Report | undefined;
                // Cancellation and concurrent dispatch contend with this transaction.
                sql.batch(() => {
                    const p = workflows(sql).load(flow);
                    check(p.revision === revision, "stale_revision");
                    check(p.steps.some(s => s.id === step && s.worker === identity.id && s.state === "running"),
                        "worker_mismatch");
                    prior = ledger.claim(identity);
                    if (prior) check(owns(identity.id), "worker_conflict");
                    else check(sql.exec("INSERT INTO forge_step_workers_v1 VALUES (?,?,?) ON CONFLICT DO NOTHING",
                        [identity.id, flow, step]) === 1, "worker_conflict");
                });
                return prior;
            },
            finish(identity, report, artifact) { ledger.finish(identity, report, artifact); }
        };
    }
    return { owns, bind };
}
