# Supervised Forge trial · 21 December 2026

[Continuity PR #12](https://github.com/artalis-io/hull-forge/pull/12) passed sign-off, offline and native Linux ARM64 and x86-64 checks. The merge tree at `5bc79a4` matches the tested head `5907706`. The trials used disposable source copies, the [qualified build](../continuity-2026-12-21/README.md), standard budgets and no context planning or read reuse.

Six supervised turns took 414 seconds from start to final receipt, including operator time. [Turn receipts](turns.jsonl) cover 30 requests to api.sparks.herdingsparks.ai. All reported the requested model `qwen38-flash-fp4l-sm121-tp1`. Physical placement was not independently verified. Forge reported 97,564 input and 8,854 output tokens, with 268.176 seconds of summed turn time. The totals include the failed probe and retry.

| Turns | Assignment and intervention | Independent assessment |
|---|---|---|
| 1, 6 | Explain the first request after reconciliation. After output exhaustion, resume with four function names, an 80-word limit and no further tools. | Correct working source and map, checkout instructions and fresh approval semantics. Failed exact citation requirement. The returned method in reconcile.ts is `accept`, not the reported `apply`. |
| 2, 3 | Extract changedRange from pendingFiles. Operator specified the helper signature, behavior and batch operation. Retried unchanged after tools_unverified. | Model recovered from an unchanged batch. Export passed the scoped checks below without manual code edits. |
| 4 | Diagnose missing efi_uefi.h after U4 tests moved. Operator supplied the symptom, production distinction and U3 comparison. | Correct missing KEEL_CFLAGS includes and production exception. One invalid grep recovered. The header lives in the parent directory, contrary to the answer. |
| 5 | Fresh Keel session. Operator supplied the exact flags, target array and preservation requirements. | Guided change matched the historical fix byte for byte. The explanation repeated the header location error. |

## Independent checks

- Forge selected runtime.ts, reconcile.ts, prepare.ts and context.ts for explanation, then lines.ts and presentation.ts for editing, all under lib/project. The operator recorded a joint verification obligation, reviewed the patch and approved lines.ts alone. After stdin EOF, offline review showed one approved file, one pending file and the obligation. Reusing the pending digest on reconnect returned `review_required`. Fresh review enabled the second approval. The obligation remained open. This covered disconnect between operations only.
- Export SHA-256 `87a923bd68c4207b097b7a00fde72146b60b4c3f0ddf20f746c1b7c47c85a2bb` passed git apply --check. A separate copy with the patch passed type checking and 118/118 Hull core tests. One temporary test compared changedRange and pendingFiles to the old changedLines projection over 56 pairs including creation, blank lines, Unicode and CRLF.
- Expanding selection to changes.ts kept both proposed paths and the obligation with no conflicts. A concurrent edit to lines.ts then produced a conflict on that path alone. The preview retained presentation.ts and the obligation. Ordinary resume returned session_origin_mismatch. The concurrent file hash stayed identical.
- Keel used `fb54a8a4d3c4cb9aa74384bf465856f297c10ef7` with build_u3.sh, build_u4.sh and u4_selftest.c in integrations/platform/uefi/tests. Only build_u4.sh was writable in turn 5. The proposed file matched `cbb4fbc42836efe081bbb30e64a94fc3a9f5bf12` and passed bash -n. Clang dependency scanning with -MM -MG changed six unresolved headers to parent-directory paths when given -I. -I.. manually. No generated shell was executed or firmware built.

## Operator friction

Codex coordinated all trials, checked source, supplied guidance and performed external verification. Neither patch required a second harness to rewrite it. This setup cannot measure independent daily substitution. One provider probe retry and one guided resumption were needed. Offline CLI review required dropping the editing-only --batch-edits option. No changes were applied to either real checkout. Integrated build and repair remain open.

## Finding for later prioritization

Two explanations gave useful reasoning alongside inaccurate references. At Forge `5bc79a4`, `reconcile` returns an object with an [accept method](https://github.com/artalis-io/hull-forge/blob/5bc79a4dfd24dea80cb3651903e4b3c6e6fa1f69/lib/project/reconcile.ts#L47). At the Keel parent revision above, the header is `integrations/platform/uefi/efi_uefi.h`, one directory above the selected scripts. The header itself was outside the model's selection.

Consider checking names, paths, spans and indexed caller relationships against the exact working revision. Preserve the original assertion and distinguish confirmed references, contradictions and insufficient evidence. A missing entry in a partial index cannot establish absence. Architectural interpretation still requires review.

## Follow-up measurement

These six turns covered four inference assignments. Disconnect and conflict checks used the existing refactor session without additional inference. Count retries and resumptions against the original assignment.

For the next 20–30 real assignments, record one entry per assignment with the repository revision, acceptance criteria, independent result and outstanding checks, operator interventions, any switch to another harness and why, total requests and tokens including retries, missing usage, elapsed time and missing capabilities. Record external verification separately from Forge-run checks. Track how often Forge completes the whole assignment without switching harnesses.
