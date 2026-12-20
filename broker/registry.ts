// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { check } from "../lib/protocol/fault.ts";
import { provision } from "../lib/inference/admission.ts";
import type { Grant, TerminalRecord } from "../lib/inference/admission.ts";
import { reference } from "../lib/inference/wire.ts";

export type Workload = Readonly<{ account: string, application: string, instance: string }>
export type Peer = Workload & Readonly<{ capability: string }>
export type Target = Readonly<{ destination: string, deployment: string, host: string, model: string }>

// Trusted administration only. The client entry never initializes an absent store.
export function initialize(sql: Hull.DbConnection) {
    check(sql.backendName === "sqlite" && !sql.inTransaction(), "storage_required");
    sql.batch(() => {
        sql.exec("CREATE TABLE sources (id TEXT PRIMARY KEY, allowance INTEGER NOT NULL)");
        sql.exec("CREATE TABLE destinations (id TEXT PRIMARY KEY, host TEXT NOT NULL)");
        sql.exec("CREATE TABLE deployments (id TEXT PRIMARY KEY, destination TEXT NOT NULL, model TEXT NOT NULL)");
        sql.exec("CREATE TABLE grants (id TEXT PRIMARY KEY, operation TEXT UNIQUE NOT NULL, account TEXT NOT NULL, application TEXT NOT NULL, policy TEXT NOT NULL)");
        sql.exec("CREATE TABLE revoked (id TEXT PRIMARY KEY)");
        sql.exec("CREATE TABLE terminal (source TEXT, job TEXT, principal TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(source,job))");
        sql.exec("CREATE TABLE reservations (id TEXT PRIMARY KEY, grant_id TEXT NOT NULL, receipt TEXT NOT NULL)");
        sql.exec("CREATE TABLE attempts (id TEXT PRIMARY KEY, grant_id TEXT UNIQUE NOT NULL, source TEXT NOT NULL, job TEXT NOT NULL, UNIQUE(source,job))");
        sql.exec("CREATE TABLE responses (id TEXT PRIMARY KEY, status INTEGER NOT NULL)");
    });
}

export function registerSource(sql: Hull.DbConnection, source: string, allowance: number) {
    check(reference(source) && Number.isSafeInteger(allowance) && allowance > 0, "invalid_source");
    sql.exec("INSERT INTO sources VALUES (?,?)", [source, allowance]);
}

export function registerTarget(sql: Hull.DbConnection, target: Target) {
    const { destination, deployment, host, model } = target;
    check(reference(destination) && reference(deployment) && typeof host === "string" &&
        /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) && typeof model === "string" &&
        /^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model), "invalid_target");
    sql.batch(() => {
        sql.exec("INSERT OR IGNORE INTO destinations VALUES (?,?)", [destination, host]);
        check(sql.query("SELECT id FROM destinations WHERE id=? AND host=?", [destination, host]).length, "destination_conflict");
        sql.exec("INSERT INTO deployments VALUES (?,?,?)", [deployment, destination, model]);
    });
}

export function issue(sql: Hull.DbConnection, owner: Workload,
    scope: Pick<Grant, "job" | "source" | "destination" | "deployment" | "issuedAt" | "expiresAt">) {
    check(reference(owner.account) && reference(owner.application), "invalid_owner");
    const { source, job, destination, deployment, issuedAt, expiresAt } = scope;
    const grant = provision({ revision: 1, purpose: "terminal-status", principal: owner.instance,
        grant: crypto.randomToken(16, "hex"), operation: crypto.randomToken(16, "hex"),
        source, job, destination, deployment, issuedAt, expiresAt });
    check(sql.exec("INSERT INTO grants SELECT ?,?,?,?,? FROM sources s, deployments d " +
        "WHERE s.id=? AND d.id=? AND d.destination=?", [grant.grant, grant.operation, owner.account,
        owner.application, JSON.stringify(grant), source, deployment, destination]) === 1, "unknown_scope");
    return grant;
}

export function revoke(sql: Hull.DbConnection, capability: string) {
    check(reference(capability), "invalid_capability");
    sql.exec("INSERT OR IGNORE INTO revoked VALUES (?)", [capability]);
}

// Only the independently authenticated source adapter may call this port.
export function finalize(sql: Hull.DbConnection, source: string, record: TerminalRecord) {
    check(reference(source) && source === record.source && reference(record.job) && reference(record.principal) &&
        ["completed", "failed", "cancelled"].includes(record.status), "invalid_record");
    check(sql.exec("INSERT INTO terminal SELECT id,?,?,? FROM sources WHERE id=?",
        [record.job, record.principal, record.status, source]) === 1, "unknown_source");
}
