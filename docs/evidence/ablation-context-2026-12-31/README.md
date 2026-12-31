# Context-Acquisition Paired Ablation — 2026-12-31

Paired ablation comparing generic context-acquisition improvements against the
frozen `forge-baseline-v0.1.2-mistral5-nano` baseline (`ab55b7d`) on identical
model (`mistral5-nano-e32-sm121-tp1`), immutable task snapshots, external
oracles, `ordinary` inference mode, and fixed limits (`--requests 4 --tool-calls 8 --context 32768 --output 8192 --timeout 240`, no budget inflation).

## Baseline Root-Cause Diagnosis

Inspecting the frozen baseline SQLite journals (`tc-01`, `bf-01`, `rf-01`, `bd-01`)
isolated why baseline incurred **6/23 (26.09%) tool errors** and why `tc-01` failed:

1. `engineeringRead` unconditionally advertised `functionName: { type: "string" }`
   even on selections with zero `.c`/`.h` files.
2. Mistral emitted `"functionName": ""` for optional fields, failing the entire
   batch with bare `invalid_arguments` in Round 1 of `tc-01`, `rf-01`, and `bd-01`.
3. In `bf-01` Round 1, Mistral supplied `functionName: "remove"` on `.ts` files,
   failing with `function_unresolved`.
4. `readPages` omitted explicit `end` and `eof` flags and divided `12,288 B`
   uniformly across files up front rather than returning unused bytes from short
   files to larger peers (still capped at `4,096 B/file`).
5. `selectionMessage` omitted file line counts and TS/JS symbol/test outlines.

## Variants Evaluated

- **`ctx-v1`** (selection-aware `functionName` omission, empty `functionName: ""` normalization on C selections, explicit `end`/`eof`, spare-budget `lines` + TS `symbolHints`). Two repeats on `spark-7468-api.herdingsparks.ai` (`ordinary`, `speculative_decoding: null`).
- **`ctx-v2`** (`ctx-v1` + water-filling batch byte redistribution in `readPages`, top-level `test("...")` outline hints in `selectionMessage`, and `edit` guidance preferring finalizable `edit_batch`). Two repeats via `api.sparks.herdingsparks.ai` (local route to `node-1`).
- **Operational rolling-maintenance records preserved**: Two initial attempts (`spark-3eb0` for `v1`, `spark-7468` for `v2`) returned immediate HTTP 503 `draining` with 0 tokens / 0 tool calls and are excluded from coding-effectiveness metrics but preserved in the run record.

## Results (Machine-Scored via `lib/benchmark/score.ts`)

| Arm | Accepted | Verified | Regressions (among verified) | Total Tokens | Output Tokens | Tokens / Accepted | Tool Errors | Budget Exhausted | Agent Wall | Verify Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Frozen baseline (`ordinary`) | **6/7 (85.71%)** | 6/7 | 0/6 (0.00%) | 86,664 | 11,753 | 14,444 | 6/23 (26.09%) | 1/7 (14.29%) | 216,721 ms | 28,226 ms |
| `ctx-v1-r1` | 5/7 (71.43%) | 5/7 | 0/5 (0.00%) | 93,635 | 10,632 | 18,727 | **1/21 (4.76%)** | 1/7 (14.29%) | 320,074 ms | 27,579 ms |
| `ctx-v1-r2` | 5/7 (71.43%) | 5/7 | 0/5 (0.00%) | 94,281 | 13,963 | 18,856 | 3/21 (14.29%) | 2/7 (28.57%) | 256,061 ms | 27,425 ms |
| `ctx-v2-r1` | 4/7 (57.14%) | 4/7 | 0/4 (0.00%) | 98,361 | 12,797 | 24,590 | 4/21 (19.05%) | 3/7 (42.86%) | 240,390 ms | 23,102 ms |
| `ctx-v2-r2` | 5/7 (71.43%) | 6/7 | 1/6 (16.67%) | 84,680 | 11,080 | 16,936 | **1/23 (4.35%)** | **0/7 (0.00%)** | 320,333 ms | 33,657 ms |

## Key Findings & Blocker Before Merge

1. **Read-tool errors were eliminated**: Tool-error rate dropped from **26.09%** to **4.35%–4.76%** in clean repeats (`r1` of `v1`, `r2` of `v2`), with **0 read errors** across all 4 repeats; `rf-01` dropped ~45% tokens (`8,435` vs `15,280`) and ~50% wall time (`18.0 s` vs `36.3 s`), and `bd-01` (`v2-r2`) dropped 41% tokens (`8,526` vs `14,522`) and 72% wall time (`12.0 s` vs `43.2 s`).
2. **Newly exposed harness interaction bug (`bd-01` failed 3/4 repeats)**: Because Round 1 reads succeeded on the first try, the model finished its fix via `edit` on Round 2 (`revision: 2`). Round 3 then forced `edit_batch` (`--required-final-tool`), which rejects `edits: []` with `complete: true` (`invalid_arguments` -> `terminal_call_failed`), discarding an already-complete valid edit! (In baseline, Round 1's `invalid_arguments` accidentally delayed editing until Round 3!)
3. **Remaining `tc-01` bottlenecks**:
   - With `--requests 4`, 1 request is spent on the `echo` tool probe, leaving only 2 read requests before the forced final `edit_batch`. `tests/test_s2.ts` is ~10.8 KB (`> 2 × 4,096 B`), so sequential reading from line 1 cannot reach EOF in 2 reads.
   - When `tc-01` reached Request 3, unconstrained reasoning generated >3,500 reasoning tokens (>120 s), hitting Cloudflare HTTP/2 `stream_io` in 2 of 4 repeats (`v1-r1`: 131.0 s, `v2-r2`: 125.4 s).

**Decision**: Hold this branch in **Draft** status (do not merge yet). First resolve the `edit`-vs-forced-`edit_batch` final-request interaction (either omitting `edit`/`write` when `--batch-edits --required-final-tool` is active, or allowing an already-dirty overlay to finalize cleanly) and re-run the paired ablation.
