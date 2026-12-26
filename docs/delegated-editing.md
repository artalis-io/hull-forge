# Codex and Forge delegated editing

## Live trial, 2026-12-22

Codex CLI 0.179.0 on macOS ARM64 called Forge over stdio through its app-server. No frontier model turn ran. The operator supplied the assignments, granted worker authority and ran independent verification. The worker used Hull 0.30.3 and the named evaluation profile at api.sparks.herdingsparks.ai. The requested model was `mistral5-nano-e32-sm121-tp1`. Receipts bind the requested deployment. They do not independently attest the physical serving node.

The trial used the locally installed profile launcher and worker from the profile increment on top of `0652a66`, before the review fixes and citation integration. Files came from that commit. Only `lib/project/activity.ts` and `tests/test_activity.ts` were selected. The two jobs ran on separate temporary copies with separate grants. Each allowed one job, exact edits and reads, 4 requests, 16,384 combined tokens, 4,096 maximum output per request and 90 seconds. No retries or mid-job guidance. The checkout and index received no model edits.

| Assignment | Requests | Worker input | Worker output | Worker time | Serialized request bodies | Outcome |
|---|---:|---:|---:|---:|---:|---|
| D3 restore an estimated-context marker | 4 | 9,084 | 485 | 13.805 s | 35,253 B | Accepted externally |
| D4 extract a shared display constant | 3 | 6,939 | 4,408 | 71.665 s | 26,672 B | Output exhausted, no proposal |

Body counts sum the disclosure receipts, including probe traffic and repeated context. They exclude HTTP headers and responses. Times are worker elapsed times, excluding setup, patch retrieval and verification. The two trials consumed 20,916 worker tokens per one accepted assignment counting both attempts. There was no matched direct Codex model baseline. Frontier usage and relative savings remain unmeasured.

### D3 single-file repair

The operator seeded a regression by replacing the estimated tilde with an empty string at `lib/project/activity.ts:24`. The assignment named the symptom and expected marker, restricted editing to the implementation and required preservation of exact counts. It did not supply the edit. The baseline was `13b6d08d49183822bdf46b3a4bb619f56d919301b715e55a76064cfebcacad6b`.

Codex retrieved 12 pages for proposal `20bb960a3cac4eda28956544fda72d5e19b7d568fc9d875e23241aaee7148544`. Independent verification checked applicability with Git, applied the proposal in a temporary checkout and compared the repaired file byte for byte with the original. The core suite went from 140/141 with the expected activity regression to 141/141. The staged suite passed 66/66 both before and after and therefore did not independently detect this particular defect.

This establishes one bounded repair on a seeded defect. It does not establish independent diagnosis or autonomous execution of verification.

### D4 two-file refactor

The assignment requested an exported `missingUsageMarker` shared by the narrow display and test assertion, preserving behavior and all other assertions. The unmodified two-file baseline was `9e6880f266be811fddbe9eeffcd062f627d15275ccdf6b7ad5d9cefb7b7f4d2e`. Both files were writable in the overlay. The job failed with `output_exhausted`. The output count spans three requests. No artifact was available for independent verification.

### D4 failure attribution

The local disclosure receipts retain request issue times, serialized body sizes and message digests. The task ledger retains the terminal time and aggregate usage. Subtracting successive issue times and then the terminal time gives the following intervals. They include client work and possibly gateway queueing. They do not measure accelerator time.

| D4 stage | Issued after start | Messages | Request bytes | Until next issue or termination |
|---|---:|---:|---:|---:|
| Before first authorization | — | — | — | 359 ms |
| Tool capability probe | 359 ms | 1 | 398 | 1,090 ms |
| First task request | 1,449 ms | 4 | 9,169 | 5,959 ms |
| Second task request | 7,408 ms | 7 | 17,105 | 64,257 ms |

All three received HTTP 200. The last interval accounts for 89.7% of worker time. The first four message digests of the second task request match the first task request exactly. In this unsteered job, the three appended messages correspond to one assistant batch and two tool results. The 7,936-byte increase is consistent with reading the two files. The receipts cannot establish the operations or whether either succeeded. The final stream ended in `output_exhausted` before Forge could dispatch any further operations. Forge constructs the final patch locally. No proposal or resumable intermediate overlay survived the failure.

The 4,408 reported output tokens span all three requests. The ledger lacks per-request finish reasons, token splits and fragment counts. It cannot establish whether the last stream exhausted its allowance in reasoning, response text or tool arguments. A single response covering the entire refactor was never required. Do not infer model intent or increase standard budgets from this result.

### Offline representation control

Run `sh qualification/d4-batch.sh` in a trusted clone containing the pinned commit. The script runs Forge's existing standalone batch editor in a disposable copy with no model or provider. Four operator-authored exact replacements at revision 1 used 546 bytes of JSON arguments. They generated a 13,545-byte two-file Git patch with digest `56c595b8d5c6dc672b35e9c8efc7dce4dd19deb1ac841624c0d5a3227a7c6c7c`. Git accepted the patch and all 141 pinned core tests passed. The live grant included only read and edit. This control demonstrates a compact representation, without measuring model success or token savings.

### Incremental D4 rerun, 2026-12-22

On macOS ARM64, Codex CLI 0.179.0 submitted the original D4 prompt to a fresh native Forge queue built with Hull 0.30.3. The two-file baseline matched the original digest above. The grant added `edit_batch` and the incremental completion contract. The original per-attempt limits remained in force. The operator allowed one extra attempt only after a recorded budget suspension.

The worker returned `model_unavailable` after 542 ms. A separate discovery-only check with the same `hscli-mistral-eval` profile at `api.sparks.herdingsparks.ai` returned an empty model list. No inference request, source-bearing POST, token charge recorded by Forge, edit, checkpoint or continuation occurred. No frontier turn ran. The untouched pinned tree passed 141/141 tests. This was an availability failure before engineering work began. Exclude it from comparisons of editing effectiveness. The reason for the empty catalog remains unknown.

### Mistral availability retry, 2026-12-23

Discovery listed `mistral5-nano-e32-sm121-tp1` for the evaluation profile before the retry. Codex submitted the same D4 prompt to a fresh queue with the same baseline and incremental grant. The worker returned `model_unavailable` after 618 ms. A subsequent catalog check on the same profile returned no models. The ledger recorded zero inference requests, tokens and disclosure attempts. There was no checkpoint, continuation or patch. The availability change remains unexplained. This retry provides no evidence about editing performance.

### Live incremental D4, 2026-12-23

The evaluation catalog again listed `mistral5-nano-e32-sm121-tp1`. Codex submitted the original prompt to a new queue with the same two-file baseline, incremental contract and per-attempt limits as the availability retry. The operator preauthorized one continuation on confirmed suspension. No mid-task coaching or frontier inference occurred.

| Attempt | Requests | Input | Output | Worker time | Body bytes | Outcome |
|---|---:|---:|---:|---:|---:|---|
| Initial | 4 | 12,276 | 2,231 | 38.804 s | 47,000 | Suspended at request limit |
| Continuation | 4 | 12,413 | 1,185 | 25.873 s | 47,694 | Incomplete change set |
| Combined | 8 | 24,689 | 3,416 | 64.677 s | 94,694 | No proposal released |

The initial attempt recorded one failed operation and then one successful edit operation. Both files reached revision 2. The continuation recorded three reads, no further edits and a normal stream stop. Several completion checks share `incomplete_change_set`. The counters cannot identify which check failed. The worker consumed 28,105 tokens including both probes.

For diagnosis only, the operator inspected the private checkpoint and copied its two files into a disposable tree at `0652a66`. The display retained the original space and asterisk. The named import and suffix assertion used the new constant, with a redundant `trimEnd()` that kept its leading space. All 141 pinned core tests passed. No patch was retrieved through MCP, approved or applied to the working repository. Count this as a failed delivery. The original refusal cannot be attributed to an individual predicate because the final response and per-condition outcomes were not retained.

### Offline recovery of the saved D4 checkpoint

On macOS ARM64 with Hull 0.30.3, the offline inspector reconstructed two changes from the original suspended parent checkpoint. The failed child had no local mutations. Its attempt ID matched the parent checkpoint binding. The baseline and file coverage checks passed. The internal proposal digest was `d3400c400e32d40ea761fac9d734c413f9862a7b622889099cd3bb6cbe24f1b9`. Three fresh runs returned identical metadata. A changed baseline was refused. An injected read interruption on a separate fixture left the same private proposal recoverable.

Reproduce with a consistent private database backup from this exact trial. The backup, source snapshots and transcripts stay outside the repository.

```sh
bash qualification/d4-recovery.sh "$HOME/.local/bin/forge-mcp-recover" "$backup"
```

The inspector produced no releasable artifact. The original D4 result remains a failed delivery. New attempts retain structured completion failures without storing raw model responses. No inference was used for recovery.

### Reviewed completion diagnostics and live D4 repeat, 2026-12-23

The source review separated failed non-edit operations from edit failures and interruptions. Independent review identified two further issues. Storage read exceptions could be misreported as inconsistent overlays, and a fully reverted proposal could lose its diagnostics during Git formatting. Re-review cleared both fixes. The local source manifest produced by `git ls-files --cached --others --exclude-standard lib qualification stage-forge.ts scripts tests | xargs shasum -a 256` had SHA-256 `138b27120d9bfc9b7ddb9168551a2216582f38ee8baed18ea177428dd3f6792d` before staging.

On macOS ARM64 with Hull 0.30.3, the rebuilt profiles passed offline recovery of the original D4 checkpoint, simulated incremental refusal and release checks, and both Codex interoperability checks. The core suite passed 148/148, delegation 11/11 and queue 2/2. Strict TypeScript checks and the architecture checks across 156 modules passed.

Codex submitted the original prompt to a fresh queue for the same two files at `0652a66`, with the same Mistral evaluation profile, incremental grant and limits. Both attempts used the requested deployment `mistral5-nano-e32-sm121-tp1`. No frontier model turn ran. The operator allowed one continuation only on confirmed suspension.

| Attempt | Requests | Input | Output | Worker time | Body bytes | Outcome |
|---|---:|---:|---:|---:|---:|---|
| Initial | 4 | 12,545 | 1,760 | 32.017 s | 48,063 | Request limit, suspended |
| Continuation | 3 | 7,495 | 775 | 16.062 s | 28,874 | Invalid completion response |
| Combined | 7 | 20,040 | 2,535 | 48.079 s | 76,937 | No proposal released |

One edit operation changed both files. The continuation preserved the exact snapshot, reported no tool failures and stopped normally. Both the local receipt and MCP result recorded only `invalid_completion_response`. This indicates that the final answer could not be parsed as the required JSON object with a string summary and an array of string questions. The retained codes cannot distinguish invalid JSON from invalid field types or missing fields. They cannot establish why the earlier D4 run failed.

Two private recovery runs reproduced digest `5d9dc557542f9709be27a02087f255406293bda74a5e2a9ebe5fb07a5afa3345` with no overlay failures. The constant retained the leading space and asterisk. The named import and suffix assertion used it directly. The disposable copy passed 141/141 pinned tests. The delivery remains unsuccessful, with no MCP artifact, approval or engineering acceptance.

### D4.1–D4.3 offline qualification

On macOS ARM64 with Hull 0.30.3, the offline review command reproduced both historical two-file changes. No provider, frontier turn, manually extracted SQLite source or checkout write was needed. The two private database backups remain outside Git. Run from a trusted checkout with the offline inspector built from this increment.

```sh
for backup in "$first_backup" "$repeat_backup"; do
  bash qualification/d4-recovery.sh "$bin/forge-mcp-recover" "$backup"
done
```

| Historical attempt | Original diagnostic | Digest prefix | Exact file hashes | Pinned tests |
|---|---|---|---|---|
| First | `incomplete_change_set` | `d3400c400e32` | 2/2 matched | 141/141 |
| Repeat | `invalid_completion_response` | `5d9dc557542f` | 2/2 matched | 141/141 |

Each replay used a fresh archive of `0652a66`. The control checked deterministic metadata and changed spans, refused an incorrect digest and a changed baseline, and checked that no delivery receipt or published proposal appeared. It reconstructed only the two expected files from the private review spans, checked their SHA-256 values against the historical snapshots, then ran the pinned tests. The trials remain failed deliveries. Neither record contains the original final response, so neither acquired a new explanation for its historical refusal.

New incremental attempts record distinct JSON, object, field and completion diagnostics. The [operator guide](codex-mcp.md#review-the-saved-changes-locally) describes the private review boundary. Delivery through Codex remains a separate qualification.

The offline worker fixture returned identical private changes for malformed JSON and a syntactically valid response with missing confirmation, an empty summary and an unresolved question. Both refused MCP patch retrieval. The core suite passed 148/148, delegation 12/12 and queue 2/2. Both simulated Codex profiles passed. The native standalone executable built and reported version 0.1.1.

The standard staged suite passed 68/69. The 100-turn continuity test exceeded Hull’s five-second timeout twice and also timed out in isolation on the pre-D4.1 source. A diagnostic copy with only that test’s timeout raised to 20 seconds passed 69/69. The repository retains the original timeout.

### D4.4 live trial and offline delivery control

On 2026-12-23 on macOS ARM64 with Hull 0.30.3, independent preflight review found that the incremental instructions allowed prose before a final JSON object. The parser requires the entire answer to be JSON. The revised worker instructions require a single object and give an example. Re-review cleared the change. The original task, files at `0652a66`, incremental grant and limits stayed fixed. Core tests passed 148/148, delegation 13/13 and queue 2/2. Strict TypeScript, architecture across 156 modules, both simulated Codex profiles and incremental checks passed.

Codex submitted one job via the native MCP queue to `mistral5-nano-e32-sm121-tp1` at `api.sparks.herdingsparks.ai` under the evaluation profile. Deployment identity relies on the gateway. All four inference responses returned HTTP 200.

| Request | Observed operation outcome | Reported reasoning tokens |
|---|---|---:|
| 1 | Capability probe | 71 |
| 2 | Two successful reads | 305 |
| 3 | One failed operation | 249 |
| 4 | One failed operation | 516 |

The worker recorded 12,267 input and 1,479 output tokens including 1,141 reasoning tokens, 47,067 request body bytes and 28.166 seconds. It exhausted four requests before the 16,384-token or 90-second cap. The private error was `request_budget_exhausted`. MCP returned `failed` with `worker_failed`. No edit succeeded, no checkpoint existed and the final response gate was never reached. Only a recorded suspension permitted continuation. No continuation ran. The retained counters cannot identify the failed operations or their causes. Live delivery remains unqualified.

A separate offline control used a disposable simulated worker with the same pinned files and original prompt. It supplied the four exact replacements from `qualification/d4-batch.ts.in` in one batch followed by valid completion JSON. Codex retrieved all 27 MCP pages. The two-file proposal digest matched the offline representation control. The assembled 13,545-byte patch had SHA-256 `3d92eee4602d93f1bdcd655e86d80100366837a4fa9ccecfb705f2023b4d1b98`. MCP reported `verified: false`. External Git applicability checks and 141/141 tests passed in a fresh archive. This establishes delivery for scripted valid operations only. No live patch was available for verification.

### D4.5 live delivery, 2026-12-23

On macOS ARM64 with Hull 0.30.3, the evaluation catalog offered only `mistral5-nano-e32-sm121-tp1`. The standard profile listed no models. The gateway did not identify a physical DGX. Codex CLI submitted the original prompt via the native MCP queue with the private diagnostics increment, the same two files from `0652a66` and the D4.4 limits of four requests, 16,384 total tokens, 4,096 output per request and 90 seconds. No continuation, manual edits or frontier inference turn ran.

| Request | Observation | Output tokens | Of which reasoning |
|---|---|---:|---:|
| 1 | Capability probe | 75 | 62 |
| 2 | Two reads | 330 | 279 |
| 3 | One edit operation covering both files | 528 | 251 |
| 4 | Normal stop, completion accepted | 239 | 173 |

The worker completed in 23.244 seconds with 12,596 input and 1,172 output tokens (13,768 total), 48,285 serialized inference body bytes and zero failed operations. Both files advanced from revision 1 to 2. All 27 MCP pages shared proposal digest `5d9dc557542f9709be27a02087f255406293bda74a5e2a9ebe5fb07a5afa3345`. The assembled 13,540-byte patch had SHA-256 `38f32e48224ba85acd3b29268a75959413e11c5131866786db7b013c2ce02398`.

MCP reported `verified: false`. External verification applied the retrieved patch to a fresh archive after Git applicability checks. Both file hashes matched the previously recorded repeat in `qualification/d4-recovery.sh`. The diff exported the original space and asterisk as `missingUsageMarker` and reused it in rendering and the named-import test assertion. All 141 pinned tests passed. The checkout was untouched.

This qualifies live delivery and external acceptance for one pinned task. It does not explain the earlier two failures, establish that diagnostics improved performance or demonstrate autonomous verification.

### Worker measurements

The local worker records numeric stream and operation counts in `forge_worker_metrics_v1` in its private database after the terminal report. Samples remain outside MCP results. Each reservation carries its start offset, message count and effective output ceiling. Settled samples include elapsed time and reported input and output tokens. Reasoning and non-reasoning tokens are split only when the provider supplies valid reasoning usage. Non-reasoning tokens include tool calls. Text, reasoning and tool argument sizes count UTF-16 code units, not tokens. Call fragments are distinct from completed edits and reads. A missing sample after interruption is not authority to retry a job.

New worker samples include up to eight terminal failures per request in observation order. Each entry contains an allowlisted tool, phase (`denied`, `failed` or `interrupted`) and reason. Unknown names and reasons become `other`. The difference between `failedOperations` and the length of `failures` gives the omitted count. Older samples without this field have no reason data. The worker observes journal events directly. Public progress omits reasons. No arguments, source, paths or free-form messages enter these entries.

To inspect an operator-owned worker database locally after the job ends, select only the relevant attempt by ID.

```sql
SELECT samples FROM forge_worker_metrics_v1 WHERE id = ?;
```

For example, an `edit_batch` failure with `no_match` means an exact replacement did not find its target. It does not identify which text was absent. The historical D4.4 counters cannot establish this diagnosis.

On macOS ARM64 with Hull 0.30.3, the offline incremental fixture forced a missing target. The worker recorded one failed batch in the second of three samples, zero edits and no proposal. The MCP result omitted both the reason and the unmatched text. Both simulated Codex profiles passed. Core tests passed 149/149, delegation 13/13 and queue 2/2.

## Other gates

The previous explanation completed with 5,675 worker tokens but gave two incorrect caller lines. Only one of three locations was correct. An offline replay of the saved summary using the new [citation checks](citations.md) verified the existence of line 22 and contradicted lines 77 and 81. The actual calls were on lines 57 and 61. The incomplete shorthand reference to line 83 lacked its own file path and was not checked. A new D1 result with verified citations and a distinct D2 diagnosis remain open. D5 awaits authorized Hull development execution.

For a matched comparison, replay the identical initial files, prompts, permitted writes and acceptance tests in two fresh Codex threads using the same supervisor deployment and limits. Give the direct arm access to the selected source and the assisted arm access to the scoped Forge tools. Preserve the same external verifier and record any intervention. Count all attempts, including failed jobs. Record supervisor input, cached input, output and reasoning separately from worker usage. Measure total elapsed time from assignment through external acceptance as well as worker duration. Report disclosure bytes by destination. If supervisor accounting or payload capture is unavailable, mark it unknown and withhold the corresponding savings claim.
