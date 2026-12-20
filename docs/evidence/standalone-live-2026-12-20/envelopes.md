# Matched execution envelopes · 20 December 2026

| Assignment | B0 | B1 | B2 | B3 | B4 |
|---|---|---|---|---|---|
| Two-file rename | Calls | Accepted | Calls | Accepted | Accepted |
| Historical fix | Output | Output | Output | Time | Time |
| Approval explanation | Output | Output | Calls | Calls | Time |
| Probe diagnosis | Unrun | Unrun | Unrun | Unrun | Unrun |

Calls and Output denote harness limits. Time denotes a 180-second turn deadline. Ceiling denotes the global campaign guard. Unrun cells are excluded. Incomplete attempts cannot be graded for semantic correctness.

## Engineering outcomes

**One distinct two-file refactor was independently accepted under B1, B3 and B4.** Each proposal matched the same reviewed patch. The three successes are observations of one task. Forge produced the changes without intervention. Verification was independent and external. No checkout application or automatic repair occurred.

The two eight-call profiles stopped at the call limit. B2 recorded five edits before the attempt ended, with no proposal available for grading. B1, B3 and B4 logged 12, 9 and 13 tool operations respectively, including refused operations. Each successful attempt completed five edits. Two larger profiles also produced tool errors. In this small sample, extra calls helped the rename and extra output alone did not. No general budget optimum follows.

The accepted proposal digest was `0b852f004444e12e0e9964553cde1365ca39ba3ba4ae4bd707a84fd9e57c2392`. Both files were identical across accepted attempts. Verification used a fresh archive of the original S1 implementation and passed strict type checking, 88/88 core and 38/38 staged checks. The after-image SHA-256 values were `798310bc83e787fbf859812abce9e4949b1ea4ca5dc93addf623e581d8a4fc46` for lines.ts and `267f78f36f42811c89a1ab659dd61c6034be7d1cbb17bf089019a64c2d79793f` for tools.ts.

**No repair attempt reached an edit.** All 35 tool operations were inspection attempts. B0, B1 and B2 ended with length finishes. The last generation in each spent the full allowance on provider-reported reasoning (1,536, 1,536 and 3,072 respectively). B3 and B4 hit the 180-second turn deadline. Across the 30 reported streams, 19,722 out of 21,324 completion tokens were reasoning (92.5%). Two streams lacked usage. Independent tests can judge a proposal, but a post-edit test loop alone cannot correct an attempt that never proposes a change.

**Approval explanation remained incomplete in every profile.** Both 1,536-output attempts reported reasoning consuming the entire final generation. B2 and B3 stopped at the call limit. B4 exhausted the turn deadline. There is no complete answer to grade for accuracy here. The separate historical diagnosis assignment was scheduled last and has no observations.

### Decision

Retain the standard limits. For a bounded rename like this one, B1 is a candidate for replication on additional pinned tasks. For diagnosis and repair, first test whether a small, verified set of file spans and a persistent record of prior reads can reduce repeated exploration. Hold the model, output, turn time and tools fixed. Measure first useful edit and independently accepted outcomes. No results here establish that context repetition caused a failure or that feedback from a build would solve pre-edit stalls.

Each attempt used the same disclosure boundary. The SQLite ledger reconciled 112 attempts to 112 HTTP 200 response records and 15 standalone receipts. A successful response header does not guarantee a completed stream. No undisclosed usage was treated as zero.

## Accounting

15 attempts in scheduled order, 112 inference requests, 112 matching served labels and 25.35 minutes summed run time. The shared guard stopped before diagnosis with 118,632 tokens and 88 requests remaining. A single 512-output probe requires a reservation of 131,584. The five diagnosis cells were left unrun. The 45-minute ceiling was not reached.

Reported input 390,480, output 47,272, total 437,752. The provider classified 38,758 output tokens as reasoning (82.0% of reported output, 105 reports). 7 requests lacked usage. The ledger charged 1,381,368 tokens including 943,616 outstanding reservations. No inference price or energy measurement was available.

| Attempt | Tool operations | Completed edits | Input | Output | Reasoning | Requests | Missing | Seconds |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| B3-refactor-serial | 9 | 5 | 24,371 | 2,569 | 1,654 | 8 | 0 | 64.3 |
| B1-refactor-serial | 12 | 5 | 31,070 | 3,874 | 2,751 | 9 | 0 | 95.7 |
| B2-refactor-serial | 7 | 5 | 12,140 | 2,476 | 1,895 | 6 | 1 | 58.6 |
| B4-refactor-serial | 13 | 5 | 26,917 | 2,370 | 1,328 | 9 | 0 | 61.0 |
| B0-refactor-serial | 8 | 4 | 12,059 | 1,464 | 952 | 6 | 1 | 39.2 |
| B2-fix | 5 | 0 | 13,346 | 5,266 | 5,074 | 5 | 0 | 143.2 |
| B4-fix | 9 | 0 | 19,593 | 5,007 | 4,557 | 7 | 1 | 180.0 |
| B0-fix | 6 | 0 | 17,734 | 3,284 | 3,056 | 6 | 0 | 115.5 |
| B3-fix | 9 | 0 | 25,876 | 5,730 | 5,243 | 8 | 1 | 180.0 |
| B1-fix | 6 | 0 | 15,499 | 2,037 | 1,792 | 6 | 0 | 61.1 |
| B1-explain | 12 | 0 | 55,380 | 2,738 | 2,186 | 9 | 0 | 78.0 |
| B0-explain | 6 | 0 | 26,545 | 3,048 | 2,781 | 6 | 0 | 79.8 |
| B4-explain | 16 | 0 | 44,944 | 4,218 | 3,374 | 11 | 1 | 180.0 |
| B2-explain | 8 | 0 | 20,651 | 1,315 | 995 | 7 | 1 | 71.5 |
| B3-explain | 16 | 0 | 44,355 | 1,876 | 1,120 | 9 | 1 | 113.4 |

## Context composition

Repeated repository messages and repeated tool text together accounted for 59.9% of 1,700,088 measured bytes. This makes reuse worth testing. Repetition alone does not establish that omitting evidence would be safe.

| Field | Bytes | Share |
|---|---:|---:|
| system | 32,469 | 1.9% |
| definitions | 164,452 | 9.7% |
| task | 69,845 | 4.1% |
| history | 137,275 | 8.1% |
| source | 59,945 | 3.5% |
| repeatedSource | 341,398 | 20.1% |
| tool | 217,767 | 12.8% |
| repeatedTool | 676,937 | 39.8% |

## Protocol

One serial attempt per profile per assignment, one session per attempt, no guidance, no automatic review and no deployment changes. The executable was frozen before the campaign. It uses the original agent loop, request projection, tool contracts, provider discovery, disclosure boundary, and reviewed overlay workflow. All runs target the direct `qwen38-flash-fp4l-sm121-tp1` ID at `api.sparks.herdingsparks.ai` via Forge. Requested and provider-reported names are included in [the per-attempt receipts](envelopes.jsonl). They cannot attest the physical deployment. No local or frontier models were started.

Use the [same two source trees](README.md#revisions) and [headless task arguments](tasks.json) as the prior campaign. Each invocation adds `--provider herding --headless --experiment Bn`. The output argument of 1,536 is the base value. The experiment sets the actual per-generation limits below. Echo probes retain their 512-token cap. Context stays at 16,384. A larger completion reservation leaves less input space and can change compaction timing. Each experimental turn has a common 33-round ceiling to allow 32 sequential calls and a final response. Normal Forge defaults remain eight calls and 12 rounds. The existing 180-second turn deadline remains in effect.

| Profile | Tool calls per turn | Output per generation |
|---|---:|---:|
| B0 | 8 | 1,536 |
| B1 | 16 | 1,536 |
| B2 | 8 | 3,072 |
| B3 | 16 | 3,072 |
| B4 | 32 | 6,144 |

The scheduled order groups assignments with editing first and rotates profile order. Refactor B3/B1/B2/B4/B0, repair B2/B4/B0/B3/B1, explanation B1/B0/B4/B2/B3 and diagnosis B0/B3/B1/B2/B4. There is one observation per cell at most. Time-varying fleet load and decoding variability remain uncontrolled.

A shared private SQLite ledger reserves one request and the provider’s 131,072-token prompt ceiling plus the requested completion cap before each stream, including probes and compactions. A valid usage report refunds the difference. Missing reports retain the full reservation. The campaign stops when the next reservation cannot fit, 200 requests have been reserved, or 45 minutes elapse, whichever comes first. The approved token ceiling is 1,500,000 input and output combined. Discovery GETs are outside the inference count. Reported token totals are lower bounds. Reservations represent budget accounting, not measured inference.

The frozen native executable SHA-256 was `41a5735a93397bd115f2e5bf714665dba669fee86115010da70d8fa3d587471e`. Subsequent work added task suspension, stricter malformed-index reporting and the repair handoff without changing the running binary. In this build `call_limit` means a fragment index was outside the remaining allowance. Sparse or malformed indexes can share that code. A completed tool log cannot show the contents of the rejected fragment. A length finish is counted only where the provider actually reported it.

### Independent acceptance

- Refactor requires precisely the specified rename in the two files, including all references, no unrelated edits and preserved behavior. Compare both before-images to a fresh archive of `f469180`, reverse the rename byte-for-byte, check the exact changed identifiers against the prior reviewed solution, then run strict native TypeScript checking, Hull root tests and staged provider/project checks on the proposal in a disposable copy. The harness sees none of those results during generation.
- Repair requires fixing descriptor aliasing on the pre-review tree while preserving types, tool qualification and deployment checks. An independent regression calls discovery three times and counts echo probes. The original source produced two probes and failed one of 39 tests. The known fix produced one probe and passed 39/39. A tested known fix is not a candidate result.
- Explanation requires correct approval and resume semantics plus exact source locations. Diagnosis requires the cached mutable model, the first qualification changing its signature for discovery two, stabilization and a safe fresh-descriptor fix. Assess only complete answers. Report omissions separately from limits and provider failures.

### Measurement limits

The recorded byte fields count serialized UTF-8 message objects and tool definitions. Classification uses role and the known project and task projection prefixes. Exact repeated repository messages and tool text are counted separately from first observations within an attempt. A repeated tool result includes ordinary replay of history. This does not measure new calls to the same tool, semantic redundancy or cache hits. Tool messages can contain source. The task bucket covers the full persistent task projection, including any evidence. No operator evidence was added in these fresh sessions. History includes ordinary user and assistant messages. Envelope punctuation, transport headers and server templates are excluded. The provider reports prompt tokens only in aggregate. No byte-to-token conversion is assumed. Reasoning tokens are a subset of reported output and are never added twice.
