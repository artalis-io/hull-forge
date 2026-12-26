# D4.6 and MCP6 pilot on Keel version accessors

On 2026-12-23 on macOS ARM64, Forge used an untouched archive of Keel `10fad338355998829987d9dd51244799fd4ef087`. The [assignment](prompt) adds a public runtime accessor, implementation and regression test. The selected files were `include/keel/keel.h`, `src/version.c` and `tests/test_version.c`, all writable in the overlay. Generated version macros and the test harness were available only to the external verifier. No Forge behavior or budget was changed for the assignment.

The evaluation catalog advertised `mistral5-nano-e32-sm121-tp1` with 1,048,576 context tokens. Both workers requested this ID via `api.sparks.herdingsparks.ai`. No response model ID was retained. Physical accelerator placement is unknown. The catalog limit did not change Forge defaults.

## Outcomes

| Metric | D4.6, scripted Codex MCP | MCP6 C, Forge alone via stdio |
|---|---:|---:|
| Requests including probe | 4 | 4 |
| Worker input tokens reported | 9,640 | 5,425 |
| Worker output tokens reported | 1,510 | 660 |
| Reported reasoning within output | 961 | 521 |
| Unsettled reservations | 0 | 7,358 tokens |
| Worker elapsed | 27.522 s | 37.446 s |
| End-to-end wall time | Unmeasured | 40.01 s |
| Serialized inference bodies | 38,565 B | 35,044 B |
| Missing-file read failures | 2 | 5 |
| Successful edit operations | 1 | 0 |
| Delivered proposals | 0 | 0 |
| Terminal result | suspended_budget | failed |

Each fresh job had four requests, 16,384 tokens, 4,096 maximum output per request, 90 seconds and the default eight tool calls. The tools were read, edit and edit_batch. No operator guidance, retry or frontier model turn occurred. Both first inference bodies matched across runs, as did both second bodies, by full recorded digest. Subsequent requests differed. Tool diagnostics identify missing files without preserving requested paths. All eight HTTP responses had status 200.

D4.6 used Codex CLI 0.179.0 as an MCP client without a reasoning turn. Three reads succeeded, two failed and a single edit operation advanced all three files to revision 2. The request allowance ended before a final response. The private overlay passed external checks, but there was no delivered patch. Score zero autonomous acceptances. The separately authorized continuation is counted below.

C used the same native Forge incremental worker via deterministic stdio calls without Codex. After three successful and five failed reads, the fourth response hit `call_limit`. It did not settle. The 6,085 reported tokens are a lower bound. Reserved capacity is not measured consumption. No edits or checkpoint survived. No cost per accepted task can be estimated from zero acceptances.

## Independent verification

Before inference the original version tests passed 2/2. The new [consumer](oracle.c) failed to compile against the unchanged API as expected. The [check script](check) and consumer were frozen before the attempt. The original task was scored on preserving existing tests and behavior, supplying the documented linked-library API, adding regression coverage and passing both C11 and C++17 consumers. The private overlay passed 3/3 tests in each of two builds, with empty and `rc.7` labels, and all four consumer checks. Only the version subsystem was tested. No edits were applied to Keel.

The following SHA-256 values identify the private candidate in the file order above.

```text
2d7fafad40abff2ba3b51fb4f78dab67c6eebcfe4dc768be8e9d10900de8ff67
c458f1895b2c76d03d454fedd2950336edc960a4b266279f7cccc31b4d9e3c0e
94214633d7681b60d3230beddd8f956e2daacecd9dd1e25e51cddd79130526c7
```

On macOS, run `bash verify.sh /path/to/keel /path/to/reviewed-candidate` from this directory. The wrapper requires three changed files and runs the frozen checks in a disposable archive. Review the diff for preserved assertions and scope separately. Only run trusted candidates. Compilation and test execution use the host without VM isolation. The private queue, raw transcripts and unreleased edits are excluded.

## Original MCP6 plan

A fresh Codex thread should solve the same assignment directly in A. In B a fresh thread on the same supervisor deployment should delegate the identical assignment to one fresh Forge worker with the same grant as C. Keep both threads blind to previous results and the verifier. Time each from submission through artifact retrieval. Use the same external verifier and record its time separately. Log supervisor input, cached input, output and reasoning, worker usage, rework, intervention, request bytes where available and independent acceptance. Missing usage remains unknown. Report any guided repair separately. Charge failures to the original arm. Compute total measured cost divided by accepted tasks only when price assumptions are explicit, accounting is complete and the denominator is positive.

## D4.6 continuation

One operator-authorized continuation used the same saved grant and four-request allowance. It made six successful reads and one additional edit operation, advancing all three files from revision 2 to 3. It clarified static storage in the documentation, used a function-local static array and added pointer stability and label assertions. The last response requested three reads. No final answer followed before request exhaustion. The new checkpoint remained private. Both builds again passed 3/3 tests each and all four external consumer checks.

| Attempt | Input | Output | Reasoning within output | Worker seconds | Body bytes |
|---|---:|---:|---:|---:|---:|
| Initial | 9,640 | 1,510 | 961 | 27.522 | 38,565 |
| Continuation | 10,830 | 1,832 | 1,224 | 47.737 | 43,083 |
| Total | 20,470 | 3,342 | 2,185 | 75.259 | 81,648 |

All eight requests settled. Both attempts ended in `suspended_budget`. No patch was released. The continuation used 12,662 additional tokens with zero failed operations. Fixing missing reads alone would not have guaranteed completion.

## Read scope control

The [offline control](scope.ts.in) reconstructed the initial project context with the original 2,048-token project allocation. Its estimate was 1,556 tokens, with zero omissions. All three selected paths read successfully. Reads of the unselected version header and test framework, including a repeated read, all returned `missing_file`. These paths are examples only. The live diagnostics cannot identify which paths were requested or whether requests were duplicates.

To reproduce from the Forge root on macOS, set `KEEL` to the Keel checkout path and use a disposable directory.

```sh
work=$(mktemp -d)
git -C "$KEEL" archive 10fad338355998829987d9dd51244799fd4ef087 include/keel/keel.h src/version.c tests/test_version.c | tar -xf - -C "$work"
cp -R lib app.ts tsconfig.json "$work/"
cp docs/evidence/keel-d46-2026-12-23/prompt "$work/"
cp docs/evidence/keel-d46-2026-12-23/scope.ts.in "$work/control.ts"
(cd "$work" && hull control.ts -d :memory:)
```

The system message lists editable paths. A missing read returns only the error code. A possible future control would explicitly state that only the three selected files can be read, with no additional discovery authority. Keep the existing baseline for matched comparisons.

## MCP6 observed results

Both fresh Codex CLI 0.179.0 subscription turns requested GPT-6.3 Astra at medium effort, with five minutes per turn, no subagents and no operator edits. A had a writable disposable workspace. B had read-only access plus Forge MCP. The three selected files and assignment text were identical. Instructions differed by role. A used direct edits. B was to delegate the exact prompt once, poll status and return the digest. A separate verifier would retrieve any released patch. The CLI logged model catalog refresh timeouts in both arms. Durations include startup and are not pure model latency.

| Metric | A direct | B supervised | C local |
|---|---:|---:|---:|
| Frontier input | 36,710 | 61,379 | 0 |
| Cached subset | 24,048 | 48,779 | 0 |
| Frontier output | 398 | 292 | 0 |
| Reported reasoning output | 0 | 0 | 0 |
| Worker tokens | 0 | 0 | ≥6,085 |
| Client seconds | 60.40 | 48.92 | 40.01 |
| Accepted | Yes | No | No |

A changed only the three selected files and extended the existing macro test. Review confirmed the original assertions and API were preserved. The external verifier took 6.00 seconds. Both builds passed 2/2 tests each and the C and C++ checks. No supervisor rework occurred.

B successfully inspected policy and attempted the exact assignment once. Codex cancelled `forge_delegate` because interactive approval was unavailable in exec mode. The subsequent result query returned `job_not_found`. The queue, task ledger and worker metrics each had zero rows. No local inference or resubmission occurred. B client timing excludes the wrapper's idle wait for a job that never started. Including setup and that wait, the wrapper took 145.85 seconds. Treat this as a client admission failure. Preserve the inference effect annotation and qualify an approval-capable client with a simulated worker before repeating B.

Frontier payload bytes and prices were unavailable. Count B's 61,671 reported frontier tokens as failed-attempt overhead in any later campaign. No accepted hybrid or local task exists in this pilot. Comparative cost per accepted task and savings remain unknown.

## Offline corrective qualification

On macOS ARM64 with Hull 0.30.3 and Codex CLI 0.179.0, a local synthetic Responses stream issued the same inference-effect tool call in three fresh Codex threads. The default denied it before admission. A per-tool override paired with a one-task Forge grant allowed one simulated job. Replay produced no second job. Changed request ID and prompt were refused by separate queue tests. No frontier inference or live worker request ran. The original MCP6 B failure and its token consumption remain charged.

Run `bash recover.sh /absolute/path/to/forge-mcp-recover /absolute/path/to/keel /absolute/private/backup-directory` with the original consistent backups at `jobs.db` and `resumed/jobs.db`. The control reads disposable copies only. Both attempts reproduced the three reviewed file hashes, passed release and prerelease checks and yielded byte-identical repeated private inspections for their respective digest. Wrong digests and changed baselines failed closed. Neither database contained a published proposal or patch release.

| Attempt | Private proposal digest | Completion | Delivery |
|---|---|---|---|
| Initial | `91660b52e3125a8dcd68788616d45b96dd1644a80a499709ac6afaa2372005f3` | Unfinished | Withheld |
| Resumed | `bcbed4709aa6083232f8f9704d0b2df72caf9baba7e85996e3a73d92e5bb248b` | Unfinished | Withheld |

The scope control now runs with and without the incremental inventory. Estimated project context increased from 1,556 to 1,681 tokens with no file omissions. Three unselected reads returned `outside_selection`. An opt-in path receipt control retained a synthetic failed path only in the private path table. These offline tests do not establish that a live model will request fewer unavailable files.
