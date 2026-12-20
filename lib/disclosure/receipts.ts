// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Receipt } from "./policy.ts";

export function receipts(sql: Hull.DbConnection, flow: string, step: string) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosures_v1 (seq INTEGER PRIMARY KEY, flow TEXT, step TEXT, receipt TEXT, status TEXT)");
    return {
        reserve(receipt: Receipt) {
            const row = sql.query<{seq: number}>(
                "INSERT INTO forge_disclosures_v1(flow,step,receipt,status) VALUES (?,?,?,?) RETURNING seq",
                [flow, step, JSON.stringify(receipt), "unconfirmed"])[0];
            check(row, "receipt_failed");
            return (status: number) => {
                check(sql.exec("UPDATE forge_disclosures_v1 SET status=? WHERE seq=? AND status='unconfirmed'",
                    [String(status), row.seq]) === 1, "receipt_failed");
            };
        },
        list() {
            return sql.query<{seq: number, status: string, receipt: string}>(
                "SELECT seq,status,receipt FROM forge_disclosures_v1 WHERE flow=? AND step=? ORDER BY seq", [flow, step])
                .map(row => ({ seq: row.seq, status: row.status, ...JSON.parse(row.receipt) }));
        }
    };
}
