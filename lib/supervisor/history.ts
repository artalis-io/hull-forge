// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import { revision, projectLabel } from "../supervision/context.ts";

// Only references leave the response transaction. No source, answers or query arguments.
export function history(sql: Hull.DbConnection, flow: string, step: string) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_evidence_v1 (flow TEXT, step TEXT, revision INTEGER, origin TEXT, label TEXT, ref TEXT, PRIMARY KEY(flow,revision))");
    return {
        append(rev: number, origin: "capture" | "worker", value: unknown) {
            const label = projectLabel;
            let ref = revision([origin, label, value]);
            if (record(value) && Object.hasOwn(value, "ref")) {
                check(value.origin === origin && value.label === label && typeof value.ref === "string" &&
                    /^[a-f0-9]{64}$/.test(value.ref), "invalid_reference");
                ref = value.ref;
            }
            check(sql.exec("INSERT INTO forge_evidence_v1 VALUES (?,?,?,?,?,?)",
                [flow, step, rev, origin, label, ref]) === 1, "history_failed");
        },
        list() {
            return sql.query("SELECT revision,origin,label,ref FROM forge_evidence_v1 WHERE flow=? AND step=? ORDER BY revision",
                [flow, step]);
        }
    };
}
