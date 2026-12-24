# Delegated editing on a fresh Keel error API task

On 2026-12-24 the first attempt delivered a patch that passed external acceptance. Forge `90af33b`, Hull 0.30.3 and Codex CLI 0.179.0 ran on macOS ARM64. The [assignment](prompt) required an integer validity predicate, reuse in existing error lookup, preservation of error messages and tests for both integer extremes. The worker received the prompt without its final newline. No implementation was supplied.

The Keel pin was `10fad338355998829987d9dd51244799fd4ef087`. The selection contained only `include/keel/error.h`, `src/error.c` and `tests/test_error.c`. Its baseline was `841a26182428b718203f5b0e7876c0cc97fe7e84eaa836365fb70b0c64334f55`. The verifier and expected messages stayed outside the selection.

## Execution and delivery

One read-only Codex subscription turn requested GPT-6.3 Astra at medium effort. It inspected policy once, delegated once and requested the result three times with 20,000 ms waits. It returned the correct digest without editing. No retries, continuations or operator guidance occurred.

The scoped worker requested `mistral5-nano-e32-sm121-tp1` through the Herding Sparks evaluation profile. Served identity, reasoning setting and physical placement were not independently recorded. Limits were four requests, 16,384 total tokens, 4,096 maximum output per request, eight tool calls and 90 seconds. The worker used a probe, three reads and one final batch. All three inference responses returned HTTP 200. No tool failed. The operator grant was revoked after retrieval.

| Metric | Observed |
|---|---:|
| Supervisor input including cached | 78,293 |
| Cached input | 73,158 |
| Supervisor output | 469 |
| Worker input | 7,041 |
| Worker output including reasoning | 3,166 |
| Worker reasoning subset | 2,396 |
| Worker request body bytes | 28,823 |
| Worker seconds | 50.122 |
| Supervisor seconds including worker | 67.210 |
| Total seconds through retrieval | 73.532 |

The verifier retrieved 40 pages with matching digest and offsets. Proposal digest `10d24d996c2a309050c57f88b1b25db5b8612ea5217e62e2312e26333ceef59f`. Delivered patch SHA-256 `de072dcd160b1c46f48720f9dc4e78382d52dd6eed75ba7a66d73241fab4821e`. Private database, patch and transcripts are excluded from this report.

## Independent checks

Before inference the original error suite passed 11/11. The [external consumer](oracle.c) failed to compile because the API was missing. The verifier saved the 28 original messages in enum order. Their combined SHA-256 including newlines was `ec11cf10aa06525c03e3beebfb21fef154116291c65759b6c3d504fb180ef3a4`.

The delivered patch applied cleanly in a disposable copy. Inspection confirmed the enum and message table were unchanged, the declaration remained inside the C linkage block, the lookup reused the new predicate and the original assertions were preserved. A fresh archive built with `make -j4 tests/test_error` passed 13/13. Separate C11 and C++17 consumers linked against the resulting library, checked all 28 codes and six invalid inputs and reproduced the original messages byte for byte.

These were host-side checks outside Forge. The checkout stayed unchanged. This extends the evidence to another three-file C task in the same repository. It does not measure unrelated repository work, integrated repair, repeatability or cost relative to a direct run.

## Public harness comparison

The [Harness Leaderboard results](https://huggingface.co/buckets/harness-hub/harness-leaderboard/tree/results) are a separate experiment. See [input hashes](public-data.sha256) for release 0.1.22. The two benchmark filenames without a prefix contain mini-swe-agent trials. The other pair contains Codex trials, all for NemoChonk-Nano-95B-A7B-Preview at high effort.

For each task, compare counts of passing scored attempts out of three. On DeepSWE mini-swe-agent led on 25 tasks, tied on 60 and trailed on 23. On Terminal-Bench 2.1 the respective counts were 12, 62 and 13. The macro difference was +1.04 percentage points. An exploratory paired bootstrap resampled tasks with replacement within each benchmark, retaining all three attempts per harness, and averaged the two benchmark differences equally. Across 10,000 draws with seed 20261224 the central 95% interval was approximately −2.9 to +5.0 points. This comparison does not account for selection among 25 harnesses.

Summing the two mini-swe-agent trial files including infrastructure rows gave 3,579,663,360 cached input tokens out of 3,637,186,906 reported input tokens. Cached tokens are a subset of input. The public model and settings have not been established as equivalent to the local deployment.
