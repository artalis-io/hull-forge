// SPDX-License-Identifier: AGPL-3.0-or-later
import { digest } from "./ledger.ts";
import { unavailable } from "./development.ts";

// Join receipts locally by session and measured revision. No verifier data goes to a model.
export function verificationStatus(sql: Hull.DbConnection, id: string, directory: string | undefined,
    baseline: string, overlay: string, content: string | undefined, pending: boolean) {
    const build = { ...unavailable, scope: "project" };
    if (!sql.query("SELECT name FROM sqlite_master WHERE name='forge_host_v1'").length)
        return { build, config: [] };
    const recent = sql.query<{ id: string, intent: string, phase: string, result: string | null, expires: number }>(
        `SELECT id,intent,phase,result,expires FROM forge_host_v1
        WHERE json_extract(intent,'$.scope.session')=? ORDER BY rowid DESC LIMIT 16`, [id]);
    const config = recent.map(row => {
        const { scope, recipe } = JSON.parse(row.intent);
        const current = !pending && content !== undefined && directory?.startsWith("/") &&
            recipe === "strict-noemit-v1" && scope.path === "tsconfig.json" && scope.directory === digest(directory) &&
            scope.baseline === baseline && scope.overlay === overlay && scope.inputDigest === digest(content);
        const result = row.result ? JSON.parse(row.result) : undefined;
        const outcome = !current ? "stale" : row.phase === "planned" ?
            (row.expires > Date.now() ? "awaiting_approval" : "expired") :
            row.phase !== "finished" ? "uncertain" : result?.verdict === "passed" ? "accepted" :
            result?.verdict === "failed" ? "rejected" : result?.verdict === "cancelled" ? "cancelled" :
            result?.verdict === "stale" ? "stale" : "inconclusive";
        return { operation: row.id, scope: "strict-noemit-v1", outcome };
    });
    return { build, config };
}
