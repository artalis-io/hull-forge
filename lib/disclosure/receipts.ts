// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Authorization } from "./authority.ts";

export function receipts(sql: Hull.DbConnection, flow: string, step: string) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosures_v1 (seq INTEGER PRIMARY KEY, flow TEXT, step TEXT, receipt TEXT, status TEXT)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosure_responses_v1 (seq INTEGER PRIMARY KEY, status TEXT NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosure_attempts_v1 (seq INTEGER PRIMARY KEY, authorization TEXT UNIQUE NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosure_revocations_v1 (host TEXT, model TEXT, revision INTEGER, PRIMARY KEY(host,model,revision))");
    const allowed = "NOT EXISTS (SELECT 1 FROM forge_disclosure_revocations_v1 WHERE host=? AND model=? AND revision=?)";
    return {
        revoke(host: string, model: string, revision: number) {
            sql.exec("INSERT OR IGNORE INTO forge_disclosure_revocations_v1 VALUES (?,?,?)", [host, model, revision]);
        },
        reserve(receipt: Authorization) {
            const target = [receipt.host, receipt.model, receipt.policyRevision];
            const row = sql.query<{seq: number}>(
                "INSERT INTO forge_disclosures_v1(flow,step,receipt,status) SELECT ?,?,?,? WHERE " + allowed + " RETURNING seq",
                [flow, step, JSON.stringify(receipt), "reserved", ...target])[0];
            check(row, "receipt_denied");
            return {
                attempt() {
                    check(sql.exec("INSERT INTO forge_disclosure_attempts_v1(seq,authorization) SELECT ?,? WHERE " + allowed,
                        [row.seq, receipt.authorizationId, ...target]) === 1, "attempt_denied");
                },
                confirm(status: number) {
                    check(sql.exec("INSERT INTO forge_disclosure_responses_v1(status,seq) SELECT ?,seq FROM forge_disclosure_attempts_v1 WHERE seq=?",
                        [String(status), row.seq]) === 1, "receipt_failed");
                }
            };
        },
        list() {
            return sql.query<{seq: number, status: string, receipt: string}>(
                "SELECT d.seq,COALESCE(r.status,CASE WHEN a.seq IS NULL THEN d.status ELSE 'unconfirmed' END) AS status,d.receipt " +
                "FROM forge_disclosures_v1 d LEFT JOIN forge_disclosure_responses_v1 r ON d.seq=r.seq " +
                "LEFT JOIN forge_disclosure_attempts_v1 a ON d.seq=a.seq WHERE d.flow=? AND d.step=? ORDER BY d.seq", [flow, step])
                .map(row => ({ seq: row.seq, status: row.status, ...JSON.parse(row.receipt) }));
        }
    };
}
