// SPDX-License-Identifier: AGPL-3.0-or-later
// One worker policy revision per private queue. Evaluate the clock inside the
// conditional write so waiting for a writer lock cannot extend a grant.
export const workerPolicyRevision = 1;

export function revocations(sql: Hull.DbConnection) {
    sql.exec("CREATE TABLE IF NOT EXISTS forge_disclosure_revocations_v1 (host TEXT, model TEXT, revision INTEGER, PRIMARY KEY(host,model,revision))");
    return (host: string, model: string, revision: number) => {
        sql.exec("INSERT OR IGNORE INTO forge_disclosure_revocations_v1 VALUES (?,?,?)", [host, model, revision]);
    };
}

export function policyCondition(host: string, model: string, revision: number, expiresAt?: number) {
    const active = "NOT EXISTS (SELECT 1 FROM forge_disclosure_revocations_v1 WHERE host=? AND model=? AND revision=?)";
    return expiresAt === undefined ? { active, args: [host, model, revision] } : {
        active: active + " AND round(unixepoch('subsec') * 1000) < ?",
        args: [host, model, revision, expiresAt]
    };
}
