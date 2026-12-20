// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../lib/protocol/fault.ts";
import { provision } from "../lib/inference/admission.ts";
import type { State, TerminalRecord } from "../lib/inference/admission.ts";
import type { Authorization } from "../lib/disclosure/authority.ts";
import type { Peer, Target } from "./registry.ts";

export function lookup(sql: Hull.DbConnection, peer: Peer, operation: string) {
    check(sql.backendName === "sqlite" && !sql.inTransaction(), "storage_required");
    const id = peer.capability;
    const row = sql.query<{policy: string, revoked: number, attempted: number, confirmed: number}>(
        "SELECT g.policy, r.id IS NOT NULL AS revoked, a.id IS NOT NULL AS attempted, c.id IS NOT NULL AS confirmed " +
        "FROM grants g LEFT JOIN revoked r ON r.id=g.id LEFT JOIN attempts a ON a.grant_id=g.id " +
        "LEFT JOIN responses c ON c.id=a.id WHERE g.id=? AND g.operation=? AND g.account=? AND g.application=?",
        [id, operation, peer.account, peer.application])[0];
    if (!row) return;
    const grant = provision(JSON.parse(row.policy));
    if (grant.grant !== id || grant.operation !== operation || grant.principal !== peer.instance) return;
    const state: State = { grant: id, operation, revoked: !!row.revoked,
        outcome: row.confirmed ? "confirmed" : row.attempted ? "unconfirmed" : "unused" };
    const evidence = sql.query<TerminalRecord>("SELECT source, job, principal, status FROM terminal WHERE source=? AND job=?",
        [grant.source, grant.job])[0];
    const target = sql.query<Target>("SELECT d.destination, d.id AS deployment, h.host, d.model " +
        "FROM deployments d JOIN destinations h ON d.destination=h.id WHERE d.id=? AND h.id=?",
        [grant.deployment, grant.destination])[0];
    check(target, "unknown_target");

    function reserve(ticket: Authorization) {
        check(ticket.scope === "status-only" && ticket.host === target.host && ticket.model === target.model &&
            !sql.inTransaction(), "wrong_target");
        const auth = ticket.authorizationId;
        check(sql.exec("INSERT INTO reservations VALUES (?,?,?)", [auth, id, JSON.stringify(ticket)]) === 1,
            "reservation_failed");
        return {
            attempt() {
                const now = Date.now();
                check(!sql.inTransaction() && now >= grant.issuedAt && now < grant.expiresAt, "inactive");
                // One SQLite write serializes revocation, frequency admission and duplicate claims.
                check(sql.exec("INSERT INTO attempts SELECT ?,?,s.id,? FROM sources s WHERE s.id=? " +
                    "AND NOT EXISTS (SELECT 1 FROM revoked WHERE id=?) " +
                    "AND (SELECT COUNT(*) FROM attempts WHERE source=s.id) < s.allowance",
                    [auth, id, grant.job, grant.source, id]) === 1, "attempt_denied");
                const committed = Date.now();
                check(!sql.inTransaction() && committed >= now && committed < grant.expiresAt, "expired");
            },
            confirm(status: number) {
                check(sql.exec("INSERT INTO responses SELECT id,? FROM attempts WHERE id=?", [status, auth]) === 1,
                    "confirmation_failed");
            }
        };
    }
    return { grant, state, evidence, target, reserve };
}
