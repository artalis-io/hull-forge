// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/fault.ts";
import type { Prepared, Terminal } from "../verification/development.ts";
import type { Plan } from "./client.ts";
import { jobBody } from "./client.ts";
import { canonical, operation, profile, sha } from "./wire.ts";
import type { Doc } from "./wire.ts";

export type LedgerPhase = "planned" | "claimed" | "admitted" | "terminal" | "cleaned" | "failed";

export type VmRecord = Readonly<{
    operation: string,
    intent: string,
    phase: LedgerPhase,
    expires: number,
    stageOp: string,
    cancelOp: string,
    deleteOp: string,
    prepared: Prepared,
    plan: Plan,
    jobId: string | null,
    receipt: Terminal | null,
    cleanup: Doc | null,
    failureReason: string | null
}>;

export interface VmLedger {
    plan(entry: {
        prepared: Prepared, plan: Plan,
        stageOp: string, cancelOp: string, deleteOp: string
    }): VmRecord;
    claim(op: string, intent: string, now?: number): VmRecord;
    admit(op: string, intent: string, jobId: string): VmRecord;
    terminal(op: string, intent: string, receipt: Terminal): VmRecord;
    cleaned(op: string, intent: string, cleanup: Doc, receipt: Terminal): VmRecord;
    fail(op: string, intent: string, reason: string): VmRecord;
    get(op: string): VmRecord | undefined;
    unresolved(): VmRecord[];
}

function validateEntry(prepared: Prepared, plan: Plan, stageOp: string, cancelOp: string, deleteOp: string) {
    operation(prepared.operation);
    operation(stageOp);
    operation(cancelOp);
    operation(deleteOp);
    check(new Set([prepared.operation, stageOp, cancelOp, deleteOp]).size === 4, "duplicate_operation_ids");
    const body = jobBody(prepared.operation, plan);
    const { intent, ...fields } = prepared;
    check(prepared.workspace === plan.input && prepared.recipe === sha(canonical(plan)) &&
        prepared.policy === profile && intent === sha(canonical({ ...fields, body })), "intent_mismatch");
    check(Number.isSafeInteger(prepared.expires) && prepared.expires > 0, "invalid_expiry");
    return {
        operation: prepared.operation,
        intent,
        phase: "planned" as LedgerPhase,
        expires: prepared.expires,
        stageOp,
        cancelOp,
        deleteOp,
        prepared: { ...prepared, expected: [...prepared.expected] },
        plan: { ...plan, limits: { ...plan.limits }, exports: [...plan.exports] },
        jobId: null,
        receipt: null,
        cleanup: null,
        failureReason: null
    };
}

function cloneRecord(r: VmRecord): VmRecord {
    return JSON.parse(JSON.stringify(r)) as VmRecord;
}

function assertValidJobId(id: string) {
    check(/^j-[0-9a-f]{12}$/.test(id), "bad_job");
}

function assertReceiptMatches(r: VmRecord, receipt: Terminal, requireCleaned: boolean) {
    check(receipt.operation === r.operation && receipt.intent === r.intent &&
        receipt.tree === r.prepared.tree && receipt.overlay === r.prepared.overlay &&
        receipt.recipe === r.prepared.recipe, "receipt_mismatch");
    if (requireCleaned) check(receipt.cleaned === true, "cleanup_required");
}

// Durable SQLite controller ledger for VM5+. Persists canonical intent and
// consumes launch grants atomically before any runner mutation.
export function sqliteVmLedger(sql: Hull.DbConnection): VmLedger {
    check(sql.backendName === "sqlite", "sqlite_required");
    sql.exec("PRAGMA synchronous=FULL");
    check(sql.query<{ synchronous: number }>("PRAGMA synchronous")[0]?.synchronous === 2, "durability_required");
    sql.exec(`CREATE TABLE IF NOT EXISTS forge_vm_ledger_v1 (
        op TEXT PRIMARY KEY,
        intent TEXT NOT NULL,
        phase TEXT NOT NULL,
        expires INTEGER NOT NULL,
        stage_op TEXT NOT NULL,
        cancel_op TEXT NOT NULL,
        delete_op TEXT NOT NULL,
        prepared TEXT NOT NULL,
        plan TEXT NOT NULL,
        job_id TEXT,
        receipt TEXT,
        cleanup TEXT,
        failure_reason TEXT
    )`);

    type Row = {
        op: string, intent: string, phase: LedgerPhase, expires: number,
        stage_op: string, cancel_op: string, delete_op: string,
        prepared: string, plan: string, job_id: string | null,
        receipt: string | null, cleanup: string | null, failure_reason: string | null
    };

    function parseRow(row: Row): VmRecord {
        return {
            operation: row.op,
            intent: row.intent,
            phase: row.phase,
            expires: row.expires,
            stageOp: row.stage_op,
            cancelOp: row.cancel_op,
            deleteOp: row.delete_op,
            prepared: JSON.parse(row.prepared) as Prepared,
            plan: JSON.parse(row.plan) as Plan,
            jobId: row.job_id,
            receipt: row.receipt ? JSON.parse(row.receipt) as Terminal : null,
            cleanup: row.cleanup ? JSON.parse(row.cleanup) as Doc : null,
            failureReason: row.failure_reason
        };
    }

    function readRequired(op: string, intent: string): VmRecord {
        const row = sql.query<Row>("SELECT * FROM forge_vm_ledger_v1 WHERE op=?", [operation(op)])[0];
        check(row, "unknown_operation");
        check(row.intent === intent, "operation_conflict");
        return parseRow(row);
    }

    return {
        plan(entry) {
            const rec = validateEntry(entry.prepared, entry.plan, entry.stageOp, entry.cancelOp, entry.deleteOp);
            const changed = sql.exec(
                `INSERT OR IGNORE INTO forge_vm_ledger_v1
                 (op, intent, phase, expires, stage_op, cancel_op, delete_op, prepared, plan, job_id, receipt, cleanup, failure_reason)
                 VALUES (?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL)`,
                [rec.operation, rec.intent, rec.phase, rec.expires, rec.stageOp, rec.cancelOp, rec.deleteOp,
                    JSON.stringify(rec.prepared), JSON.stringify(rec.plan)]
            );
            check(changed === 1, "operation_exists");
            return cloneRecord(rec);
        },
        claim(op, intent, now = Date.now()) {
            readRequired(op, intent);
            const updated = sql.exec(
                `UPDATE forge_vm_ledger_v1 SET phase='claimed'
                 WHERE op=? AND intent=? AND phase='planned' AND expires>?`,
                [op, intent, now]
            );
            check(updated === 1, "expired_or_consumed");
            return readRequired(op, intent);
        },
        admit(op, intent, jobId) {
            assertValidJobId(jobId);
            const current = readRequired(op, intent);
            if (current.jobId !== null) {
                check(current.jobId === jobId, "job_conflict");
                return current;
            }
            const updated = sql.exec(
                `UPDATE forge_vm_ledger_v1 SET phase='admitted', job_id=?
                 WHERE op=? AND intent=? AND phase='claimed' AND job_id IS NULL`,
                [jobId, op, intent]
            );
            check(updated === 1, "invalid_transition");
            return readRequired(op, intent);
        },
        terminal(op, intent, receipt) {
            const current = readRequired(op, intent);
            assertReceiptMatches(current, receipt, false);
            const updated = sql.exec(
                `UPDATE forge_vm_ledger_v1 SET phase='terminal', receipt=?
                 WHERE op=? AND intent=? AND phase IN ('claimed','admitted')`,
                [JSON.stringify(receipt), op, intent]
            );
            check(updated === 1, "invalid_transition");
            return readRequired(op, intent);
        },
        cleaned(op, intent, cleanup, receipt) {
            const current = readRequired(op, intent);
            assertReceiptMatches(current, receipt, true);
            check(cleanup.vm === "reaped" && cleanup.slot === "freed", "cleanup_uncertain");
            const updated = sql.exec(
                `UPDATE forge_vm_ledger_v1 SET phase='cleaned', cleanup=?, receipt=?
                 WHERE op=? AND intent=? AND phase IN ('claimed','admitted','terminal')`,
                [JSON.stringify(cleanup), JSON.stringify(receipt), op, intent]
            );
            check(updated === 1, "invalid_transition");
            return readRequired(op, intent);
        },
        fail(op, intent, reason) {
            check(typeof reason === "string" && reason.length > 0 && reason.length <= 128, "invalid_reason");
            readRequired(op, intent);
            const updated = sql.exec(
                `UPDATE forge_vm_ledger_v1 SET phase='failed', failure_reason=?
                 WHERE op=? AND intent=? AND phase IN ('planned','claimed','admitted','terminal')`,
                [reason, op, intent]
            );
            check(updated === 1, "invalid_transition");
            return readRequired(op, intent);
        },
        get(op) {
            const row = sql.query<Row>("SELECT * FROM forge_vm_ledger_v1 WHERE op=?", [operation(op)])[0];
            return row ? parseRow(row) : undefined;
        },
        unresolved() {
            const rows = sql.query<Row>(
                "SELECT * FROM forge_vm_ledger_v1 WHERE phase IN ('claimed','admitted','terminal') ORDER BY op"
            );
            return rows.map(parseRow);
        }
    };
}

// Deterministic in-memory mirror with identical transition guards for offline tests.
export function memoryVmLedger(): VmLedger {
    const store = new Map<string, VmRecord>();
    function readRequired(op: string, intent: string): VmRecord {
        const rec = store.get(operation(op));
        check(rec, "unknown_operation");
        check(rec.intent === intent, "operation_conflict");
        return rec;
    }
    return {
        plan(entry) {
            const rec = validateEntry(entry.prepared, entry.plan, entry.stageOp, entry.cancelOp, entry.deleteOp);
            check(!store.has(rec.operation), "operation_exists");
            store.set(rec.operation, cloneRecord(rec));
            return cloneRecord(rec);
        },
        claim(op, intent, now = Date.now()) {
            const rec = readRequired(op, intent);
            check(rec.phase === "planned" && rec.expires > now, "expired_or_consumed");
            const next: VmRecord = { ...rec, phase: "claimed" };
            store.set(op, next);
            return cloneRecord(next);
        },
        admit(op, intent, jobId) {
            assertValidJobId(jobId);
            const rec = readRequired(op, intent);
            if (rec.jobId !== null) {
                check(rec.jobId === jobId, "job_conflict");
                return cloneRecord(rec);
            }
            check(rec.phase === "claimed", "invalid_transition");
            const next: VmRecord = { ...rec, phase: "admitted", jobId };
            store.set(op, next);
            return cloneRecord(next);
        },
        terminal(op, intent, receipt) {
            const rec = readRequired(op, intent);
            assertReceiptMatches(rec, receipt, false);
            check(rec.phase === "claimed" || rec.phase === "admitted", "invalid_transition");
            const next: VmRecord = { ...rec, phase: "terminal", receipt: JSON.parse(JSON.stringify(receipt)) as Terminal };
            store.set(op, next);
            return cloneRecord(next);
        },
        cleaned(op, intent, cleanup, receipt) {
            const rec = readRequired(op, intent);
            assertReceiptMatches(rec, receipt, true);
            check(cleanup.vm === "reaped" && cleanup.slot === "freed", "cleanup_uncertain");
            check(["claimed", "admitted", "terminal"].includes(rec.phase), "invalid_transition");
            const next: VmRecord = {
                ...rec, phase: "cleaned",
                cleanup: JSON.parse(JSON.stringify(cleanup)) as Doc,
                receipt: JSON.parse(JSON.stringify(receipt)) as Terminal
            };
            store.set(op, next);
            return cloneRecord(next);
        },
        fail(op, intent, reason) {
            check(typeof reason === "string" && reason.length > 0 && reason.length <= 128, "invalid_reason");
            const rec = readRequired(op, intent);
            check(["planned", "claimed", "admitted", "terminal"].includes(rec.phase), "invalid_transition");
            const next: VmRecord = { ...rec, phase: "failed", failureReason: reason };
            store.set(op, next);
            return cloneRecord(next);
        },
        get(op) {
            const rec = store.get(operation(op));
            return rec ? cloneRecord(rec) : undefined;
        },
        unresolved() {
            return Array.from(store.values())
                .filter(r => r.phase === "claimed" || r.phase === "admitted" || r.phase === "terminal")
                .sort((a, b) => a.operation.localeCompare(b.operation))
                .map(cloneRecord);
        }
    };
}
