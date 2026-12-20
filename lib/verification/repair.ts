// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { digest, ledger } from "./ledger.ts";
import { repair } from "./config.ts";

// Only a fresh checkout failure for the exact selected config can initiate a bounded
// repair. Repaired overlays need independent review and a new verification operation.
export function claimRepair(sql: Hull.DbConnection, operation: string, session: string,
    directory: string | undefined, baseline: string, content: string) {
    check(directory && directory.startsWith("/"), "missing_directory_identity");
    const prior = ledger(sql).receipt(operation);
    const scope = prior.intent.scope;
    check(prior.phase === "finished" && prior.result?.verdict === "failed" &&
        prior.intent.recipe === "strict-noemit-v1" && scope?.session === null &&
        scope.path === "tsconfig.json" && scope.directory === digest(directory) &&
        scope.baseline === baseline && scope.inputDigest === digest(content), "no_current_failure");
    sql.exec(`CREATE TABLE IF NOT EXISTS forge_repairs_v1 (
        operation TEXT PRIMARY KEY, session TEXT NOT NULL UNIQUE)`);
    check(sql.exec("INSERT OR IGNORE INTO forge_repairs_v1 VALUES (?,?)", [operation, session]) === 1,
        "repair_already_claimed");
    return repair;
}
