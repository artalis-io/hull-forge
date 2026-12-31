# VM5 · Controlled Forge Self-Dogfooding Architecture

VM5 moves Forge from synthetic VM4 fixtures to real, bounded Forge TypeScript
engineering tasks under explicit operator control. No automatic merging, pushing,
or production deployment is permitted without human approval.

## Required Controls & Implementation Map

| Requirement | Forge Module / Tool | Invariant Enforced |
|---|---|---|
| Dedicated worktree, index & branch per agent | [scripts/vm5-worktree.sh](../scripts/vm5-worktree.sh) | Creates `vm5/<task-id>` worktree under `$HOME/.cache/forge-vm5/<task-id>` with private `index` file and `writable.list`. Primary checkout and index stay untouched. |
| Explicit task & capability boundaries | [lib/hullvm/materialize.ts](../lib/hullvm/materialize.ts), `scripts/vm5-worktree.sh verify` | Refuses out-of-scope edits, symlinks, path escapes, prefix conflicts, and Linux `/tmp` staging (`PrivateTmp=yes`). |
| Durable operation identity & crash recovery | [lib/hullvm/ledger.ts](../lib/hullvm/ledger.ts) | SQLite `PRAGMA synchronous=FULL` ledger persists canonical intent and consumes single-use grants atomically before runner mutations; interrupted controllers reconcile via `GET /v1/operations/{op}` without duplicate submission. |
| Bounded untrusted guest diagnostics | [lib/hullvm/diagnostics.ts](../lib/hullvm/diagnostics.ts) | Strips ANSI/control/BiDi bytes, caps excerpts at 2048 B, tags truncation, binds diagnostics to `(tree, overlay, recipe)`, and refuses stale repair prompts. |
| Independent verification & signed provenance | `scripts/vm5-worktree.sh verify`, [lib/verification/development.ts](../lib/verification/development.ts) | Distinguishes completion from independent acceptance (`cleaned: true` + oracle checks); verifies `Signed-off-by:` trailers on every commit beyond `base.sha`. |

## Execution Sequence (When Live Herding Sparks Approval Is Granted)

1. `sh scripts/vm5-worktree.sh init <task-id> HEAD <writable-files...>`
2. Run Forge against the task's explicit read/write selection in the worktree with approved Herding Sparks deployment and token/request budgets.
3. Materialize the authorized closure + approved overlay into a private non-`/tmp` staging root using `materializeClosure`, record intent in `sqliteVmLedger`, and execute `hull test .` / `hull build .` via Hull-VM `d70b959`.
4. If verification fails, explicitly authorize releasing only the bounded `extractGuestDiagnostic` summary via `vmRepairPrompt` for a fresh overlay repair and re-verification.
5. Run `sh scripts/vm5-worktree.sh verify <task-id>` and present the diff, oracle receipts, and usage accounting for human review before any merge.
