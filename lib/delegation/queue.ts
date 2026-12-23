// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { TaskLedger } from "./ledger.ts";
import type { Grant, Store, Ticket } from "../services/jobs.ts";

// One operator grant per private SQLite file. Admission and claiming each
// linearize at a single statement. A claim is never reset on disconnect.
export function queue(sql: Hull.DbConnection, name: string, baseline: string, register?: Grant, existing = false) {
    const ledger = new TaskLedger(sql);
    sql.exec("CREATE TABLE IF NOT EXISTS forge_mcp_grant (slot INTEGER PRIMARY KEY, config TEXT NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_mcp_jobs (id TEXT PRIMARY KEY, prompt TEXT NOT NULL, state TEXT NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_mcp_releases (id TEXT, kind TEXT, digest TEXT, recorded INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_attempts_v1 (root TEXT, parent TEXT PRIMARY KEY, child TEXT UNIQUE)");
    if (register && !existing) {
        check(Number.isSafeInteger(register.limit) && register.limit >= 1 && register.limit <= 64 &&
            ["status","summary","patch"].includes(register.release), "invalid_grant");
        sql.exec("INSERT OR IGNORE INTO forge_mcp_grant VALUES (1,?)", [JSON.stringify(register)]);
    }
    const config = sql.query<{config: string}>("SELECT config FROM forge_mcp_grant WHERE slot=1")[0]?.config;
    check(config && (!register || config === JSON.stringify(register)), "grant_mismatch");
    const grant: Grant = JSON.parse(config);
    check(name === grant.name && baseline === grant.baseline, "grant_mismatch");
    function get(id: string) {
        const row = sql.query<Ticket>("SELECT id,prompt,state FROM forge_mcp_jobs WHERE id=?", [id])[0];
        check(row, "job_not_found");
        return row;
    }
    const current = `COALESCE((SELECT a.child FROM forge_attempts_v1 a WHERE a.root=?
        AND NOT EXISTS (SELECT 1 FROM forge_attempts_v1 b WHERE b.parent=a.child)),?)`;
    function latest(root: string) {
        return sql.query<{id: string}>("SELECT " + current + " AS id", [root, root])[0].id;
    }
    // A crash after linking a child consumes the continuation. Never infer
    // permission to retry from the absence of a terminal receipt.
    function advance(root: string, parent: string, checkpoint: string, child: string) {
        const previous = ledger.find(parent);
        check(grant.incremental && previous?.status === "suspended_budget" && previous.checkpoint === checkpoint,
            "not_suspended");
        check(sql.exec(`INSERT OR IGNORE INTO forge_attempts_v1
            SELECT id,?,? FROM forge_mcp_jobs WHERE id=? AND state='claimed' AND ${current}=?`,
            [parent, child, root, root, root, parent]) === 1, "stale_continuation");
    }
    const store: Store = {
        grant, get,
        submit(id, prompt) {
            sql.exec("INSERT OR IGNORE INTO forge_mcp_jobs SELECT ?,?,'queued' WHERE (SELECT COUNT(*) FROM forge_mcp_jobs) < ?",
                [id, prompt, grant.limit]);
            const row = sql.query<Ticket>("SELECT prompt FROM forge_mcp_jobs WHERE id=?", [id])[0];
            check(row, "queue_limit");
            check(row.prompt === prompt, "delivery_conflict");
        },
        cancel(id) {
            // If completion or a new attempt wins this race, re-evaluate the
            // latest receipt before deciding whether cancellation is possible.
            for (;;) {
                const attempt = latest(id);
                const status = ledger.find(attempt)?.status;
                if (status && status !== "running" && status !== "suspended_budget") return;
                const changed = sql.exec(`UPDATE forge_mcp_jobs
                    SET state=CASE state WHEN 'queued' THEN 'cancelled' ELSE 'stopping' END
                    WHERE id=? AND state IN ('queued','claimed') AND ${current}=?
                    AND (?=1 OR NOT EXISTS (SELECT 1 FROM forge_tasks_v1 WHERE id=? AND report IS NOT NULL))`,
                    [id,id,id,attempt,status === "suspended_budget" ? 1 : 0,attempt]);
                if (changed || !["claimed","queued"].includes(get(id).state)) return;
            }
        },
        report(id) {
            return ledger.find(latest(id));
        },
        artifact(id, digest) { return JSON.parse(ledger.proposal(latest(id), digest)); },
        record(id, kind, digest) {
            check(sql.exec("INSERT INTO forge_mcp_releases VALUES (?,?,?,?)", [id,kind,digest,Date.now()]) === 1,
                "release_failed");
        }
    };
    function take() {
        return sql.query<Ticket>(`UPDATE forge_mcp_jobs SET state='claimed' WHERE id=(
            SELECT id FROM forge_mcp_jobs WHERE state='queued' ORDER BY rowid LIMIT 1)
            AND state='queued' RETURNING id,prompt,state`)[0];
    }
    return { store, ledger, take, advance };
}
