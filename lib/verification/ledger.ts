// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { check } from "../protocol/types.ts";

export function digest(text: string) { return encoding.hex.encode(crypto.sha256(text)); }

type Row = { intent: string, expires: number, phase: string, result: string | null }

// A claimed operation survives interruption. Only a new operator decision can start another.
export function ledger(sql: Hull.DbConnection) {
    check(sql.backendName === "sqlite", "sqlite_required");
    sql.exec("PRAGMA synchronous=FULL");
    check(sql.query<{ synchronous: number }>("PRAGMA synchronous")[0]?.synchronous === 2, "durability_required");
    sql.exec(`CREATE TABLE IF NOT EXISTS forge_host_v1 (
        id TEXT PRIMARY KEY, intent TEXT NOT NULL, expires INTEGER NOT NULL,
        phase TEXT NOT NULL, result TEXT)`);
    function read(id: string) {
        const row = sql.query<Row>("SELECT intent, expires, phase, result FROM forge_host_v1 WHERE id=?", [id])[0];
        check(row, "unknown_operation");
        return row;
    }
    return {
        plan(intent: string) {
            const expires = Date.now() + 300000;
            const id = digest(JSON.stringify([intent, expires, crypto.randomToken(16)]));
            sql.exec("INSERT INTO forge_host_v1 VALUES (?,?,?,'planned',NULL)", [id, intent, expires]);
            return id;
        },
        receipt(id: string) {
            const row = read(id);
            return { id, intent: JSON.parse(row.intent), expires: row.expires, phase: row.phase,
                result: row.result ? JSON.parse(row.result) : null };
        },
        claim(id: string, intent: string) {
            const row = read(id);
            check(row.intent === intent, "stale_intent");
            check(sql.exec(`UPDATE forge_host_v1 SET phase='uncertain'
                WHERE id=? AND intent=? AND phase='planned' AND expires>?`, [id, intent, Date.now()]) === 1,
                "expired_or_consumed");
            check(row.expires > Date.now(), "expired");
        },
        finish(id: string, result: object) {
            check(sql.exec(`UPDATE forge_host_v1 SET phase='finished',result=?
                WHERE id=? AND phase='uncertain'`, [JSON.stringify(result), id]) === 1, "receipt_failed");
        }
    };
}
