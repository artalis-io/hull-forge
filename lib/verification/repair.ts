// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { digest, ledger } from "./ledger.ts";
import { repair } from "./config.ts";

import type { Checkpoint } from "../project/checkpoints.ts";
import { Snapshot } from "../project/snapshot.ts";
import { review } from "../project/review.ts";

// Only a fresh checkout or approved overlay failure for the exact selected config can initiate a bounded
// repair. Repaired overlays need independent review and a new verification operation.
export function claimRepair(sql: Hull.DbConnection, operation: string, session: string,
    directory: string | undefined, baseline: string, content: string, saved?: Checkpoint) {
    check(directory && directory.startsWith("/"), "missing_directory_identity");
    const prior = ledger(sql).receipt(operation);
    const scope = prior.intent.scope;
    let expected = content;
    if (saved) {
        const original = new Snapshot([{path: "tsconfig.json", content}]);
        const approved = Snapshot.load(saved.approved);
        const file = approved.get("tsconfig.json");
        check(file && approved.paths().length === 1 && !saved.undo.length &&
            !review(approved, Snapshot.load(saved.working)).patch.length, "pending_edits");
        check(scope?.overlay === review(original, approved).digest, "stale_overlay");
        expected = file.content;
    }
    check(prior.phase === "finished" && prior.result?.verdict === "failed" &&
        prior.intent.recipe === "strict-noemit-v1" && scope?.session === (saved ? session : null) &&
        scope.path === "tsconfig.json" && scope.directory === digest(directory) &&
        scope.baseline === baseline && scope.inputDigest === digest(expected), "no_current_failure");
    sql.exec(`CREATE TABLE IF NOT EXISTS forge_repairs_v1 (
        operation TEXT PRIMARY KEY, session TEXT NOT NULL UNIQUE)`);
    check(sql.exec("INSERT OR IGNORE INTO forge_repairs_v1 VALUES (?,?)", [operation, session]) === 1,
        "repair_already_claimed");
    return repair;
}
