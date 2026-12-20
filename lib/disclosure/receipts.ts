// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Receipt } from "./policy.ts";

export function receipts(sql: Hull.DbConnection, flow: string, step: string) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosures_v1 (seq INTEGER PRIMARY KEY, flow TEXT, step TEXT, receipt TEXT, status TEXT)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosure_responses_v1 (seq INTEGER PRIMARY KEY, status TEXT NOT NULL)");
    return {
        reserve(receipt: Receipt) {
            const row = sql.query<{seq: number}>(
                "INSERT INTO forge_disclosures_v1(flow,step,receipt,status) VALUES (?,?,?,?) RETURNING seq",
                [flow, step, JSON.stringify(receipt), "unconfirmed"])[0];
            check(row, "receipt_failed");
            return (status: number) => {
                check(sql.exec("INSERT INTO forge_disclosure_responses_v1(status,seq) VALUES (?,?)",
                    [String(status), row.seq]) === 1, "receipt_failed");
            };
        },
        list() {
            return sql.query<{seq: number, status: string, receipt: string}>(
                "SELECT d.seq,COALESCE(r.status,d.status) AS status,d.receipt FROM forge_disclosures_v1 d " +
                "LEFT JOIN forge_disclosure_responses_v1 r ON d.seq=r.seq WHERE d.flow=? AND d.step=? ORDER BY d.seq", [flow, step])
                .map(row => ({ seq: row.seq, status: row.status, ...JSON.parse(row.receipt) }));
        }
    };
}
