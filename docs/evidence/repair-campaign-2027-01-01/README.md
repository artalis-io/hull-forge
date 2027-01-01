# Verification-Driven Repair & Bounded Stream-Lifetime Campaign (2027-01-01)

## Environment & Provenance

- **Host**: `control-mac` (`Darwin arm64`, Apple Virtualization `vz`, `caffeinate -i` active on all cohorts)
- **Hull-VM runtime**: Qualified `#72` (`0002a4c` / `2bda1b5`, `build-rootfs.ext4` `1d3f036f89f194a4ab13ba33dfb010d791d773bef206a5b800fdf2770fb82393`, runner `1089b8e2107e3dc781d146a3ebce554b205a748d0ed372c425a53893e386fcdb`)
- **Frozen corpus**: `benchmarks/forge-v1/corpus.json` (7 tasks, pinned at `ab55b7d04e0d032697f1f86301c7a4dc519c20ef`, immutable external oracles; held-out cohort `heldout.json` untouched)
- **Forge binary**: `forge-stream` built from `feat/bounded-stream-life` (`6f212ab`, includes protocol correctness `#27` + bounded `--stream-life 240 --timeout 240`)
- **Provider & model**: `api.sparks.herdingsparks.ai` / `mistral5-nano-e32-sm121-tp1` (`context=32768`, `output=8192`, `reasoningEffort=null`)
  - **Inference-mode provenance (`herdingsparks/herding-sparks#620`)**: Original JSONs retain `inferenceMode: "ordinary"` for schema continuity with the frozen `ab55b7d` baseline on the identical deployment, **but must not be treated as confirmed non-speculative ordinary inference**. Direct read-only inspection of `spark-3eb0` (`hs-infer inspect mistral5-nano-e32-sm121-tp1 --json`, recipe `sha256: 128ebf89823164f9752c5aaea563a957ac229776d3c8bbdb3d415e84a39b565b`, runtime `vllm-0.1.dev1+g16916ca8d.d20261218.precompiled+cp312+linux_aarch64+cu13+wheelset-16fca853d504`) confirmed that vLLM is configured with `--speculative-config {"method":"mtp","num_speculative_tokens":3}` while `/v1/chat/completions` returns `metrics.speculative_decoding: null` (configured speculation = `mtp(3)`, observed telemetry = `unavailable`).

## Profiles Evaluated (Explicit Request-Budget Breakdown)

Because these cohorts launched separate Forge processes for implementation and repair (prior to in-memory provider-session reuse), each fresh process performed `1` mandatory `echo("violet")` qualification probe. Gross provider requests, qualification probes, implementation requests, repair requests, and cumulative caps are reported separately so `3+1` and `4+2` are never conflated with different gross budgets:

| Profile | Exact Label | Impl Probe | Impl Task | Impl Gross | Repair Probe | Repair Task | Repair Gross | Cumulative Gross Cap | Cumulative Task Cap | Cumulative Tool Cap |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **A (Control)** | `control-4x8` (`--repair-profile none`) | 1 | 3 | **4** | 0 | 0 | **0** | **4** | 3 | 8 |
| **B (3+1, 2-proc)** | `reserved-3+1-two-process` (`--repair-profile reserved-3+1`) | 1 | 2 | **3** | 1 | 1 | **2** | **5** (3 if no repair) | 3 (2+1) | 8 (6+2) |
| **C (4+2, 2-proc)** | `extended-4+2-two-process` (`--repair-profile extended-4+2`) | 1 | 3 | **4** | 1 | 2 | **3** | **7** (4 if no repair) | 5 (3+2) | 12 (8+4) |

*(With bounded in-memory provider-session reuse, `Repair Probe` drops to `0`, reducing cumulative gross caps to exactly `4` for `reserved-3+1` and `6` for `extended-4+2`.)*

## Verified Cohort Results

| Metric | Profile A (`4x8`, control) | Profile B (`reserved-3+1`) | Profile C (`extended-4+2`) |
|---|---:|---:|---:|
| **Independently accepted** | **5/7** (71.4%) | **6/7** (85.7%) | **5/7** (71.4%) |
| Completed / Verified | 6/7 / 6/7 | 6/7 / 6/7 | 5/7 / 5/7 |
| Regressions (overall) | 1/7 (14.3%) | 0/7 (0.0%) | 0/7 (0.0%) |
| **Regressions among verified** | **1/6 (16.7%)** | **0/6 (0.0%)** | **0/5 (0.0%)** |
| **Total tokens** | 98,715 | **64,280** | 98,310 |
| **Tokens / accepted task** | 19,743 | **10,713** (-45.7%) | 19,662 |
| Agent wall time (ms) | 196,205 | 213,470 | 312,555 |
| Verification wall time (ms) | 31,976 (14.0%) | 32,836 (13.3%) | 27,592 (8.1%) |
| **End-to-end wall / accepted (ms)** | 45,636 | **41,051** (-10.0%) | 68,029 |
| Tool calls (errors / rate) | 21 (1 / 4.8%) | 15 (1 / 6.7%) | 20 (2 / 10.0%) |
| Request/output budget exhausted | 1/7 (`tc-01`) | 1/7 (`tc-01`) | 2/7 (`bf-01`, `tc-01`) |
| Transport `stream_io` / Sleep kills | **0 / 0** | **0 / 0** | **0 / 0** |
| Max `sleepDriftMs` (`caffeinate -i`) | `0 ms` | `8 ms` | `8 ms` |

### Per-Task Breakdown

| Task | Profile A (`none`) | Profile B (`reserved-3+1`) | Profile C (`extended-4+2`) |
|---|---|---|---|
| `bf-01-wire-timestamp` | Accepted (17,504 tok) | Accepted (10,530 tok) | Exhausted `terminal_call_failed` |
| `sf-01-diagnostic-excerpt` | **Rejected** (`regression=True`, existing test failed) | Accepted (10,342 tok) | Accepted (18,010 tok) |
| `rf-01-path-validation-unify` | Accepted (8,160 tok) | Accepted (8,536 tok) | Accepted (8,208 tok) |
| `tc-01-reconcile-negatives` | Exhausted `terminal_call_failed` | Exhausted `terminal_call_failed` | Exhausted `output_exhausted` (146.8s, 0 `stream_io`) |
| `bd-01-erasable-type-import` | Accepted (13,040 tok) | Accepted (9,925 tok) | Accepted (8,511 tok) |
| `mf-01-events-client-progress` | Accepted (7,799 tok) | Accepted (3,827 tok) | Accepted (7,953 tok) |
| `fr-01-seeded-failure-repair` | Accepted (17,398 tok) | Accepted (10,425 tok) | Accepted (17,923 tok) |

## Failure Breakdown (Operational vs Candidate Quality)

- **Agent task failures (no overlay produced)**: 4/21 (`tc-01` in A/B/C; `bf-01` in C).
- **Independently rejected implementations**: 1/21 (`sf-01` in Profile A: external oracle passed, candidate's new unit test in `tests/test_s2.ts` failed).
- **Verification infrastructure failures**: 0/21 in this verified run (41/64 Hull-VM inputs used, strictly within quota).
  - *Exploratory pre-pin sweep preserved*: In an earlier exploratory sweep run while `vm/verify.ts` still pinned `d70b959` against `control-mac`'s promoted `0002a4c` image, all 21 tasks received fail-closed `unqualified_image`. The repair policy correctly spent **0 repair requests** across all 21 infra refusals, proving candidate-rejection vs infra-failure isolation live.
- **Transport failures (`stream_io`)**: 0/21. Profile C's `tc-01` stream ran **146.84 s** without a premature `120 s` cutoff, surfacing the true underlying `output_exhausted` ceiling (`8192` tokens).
- **Quota refusals**: 0/21.
- **Successfully accepted implementations**: 16/21 (`5/7` A, `6/7` B, `5/7` C).

## Controlled Live Repair Proof (`sf-01`, Bound Overlay `e8771cc0...`)

Because all completed overlays in Profiles B and C passed independent verification on their first attempt, the repair cycle was separately exercised live against the genuinely rejected Profile A `sf-01` overlay (`e8771cc007b32e885516f4ca3de9a8da05252526c106b6dd0a38a85aaf03a20c`, `live-repair-sf01-proof.json`) under Profile C's repair cap (`3` gross requests = `1` echo probe + `2` repair task requests):

- Bound diagnostic excerpt sanitized to printable ASCII (`<= 1024` chars); non-weakening check confirmed (`tests/test_s2.ts`: 10 tests vs 9 baseline, `weakened: false`).
- Outcome: `repairForgeRc: 1` (`terminal_call_failed`, `3` gross requests, `7,493` input / `4,511` output tokens, `84.3 s`), fail-closed `independentlyAccepted: false`.
- **Key engineering insight**: Spending `1` of `3` repair requests on a fresh mandatory `echo("violet")` probe leaves only `2` task requests for diagnosis + edit. Amortizing provider qualification safely across bounded sessions (`docs/qualification-amortization-and-adaptive-budgets.md`) is therefore directly complementary to bounded single-cycle repair.

## Live Single-Session Automatic Repair Proof (`live-stdio-repair-proof.json`)

After implementing the bounded in-memory `QualificationSession` (`lib/providers/qualification-session.ts`) and live `--stdio` session mode (`scripts/benchmark-cohort.py --session-mode live-stdio`), a controlled end-to-end verification-driven repair cycle succeeded on `bf-01-wire-timestamp` inside ONE live `forge-session --stdio` process (`requestLimit: 6` = `4+2` cumulative cap):

- **Turn 1 (impl)**: `4` gross requests (`1` probe + `3` impl task), `14,463` in / `950` out (`2,816` cached), `21.8 s`, `probesExecuted: 1, probesReused: 0`. Isolated Hull-VM `0002a4c` verification genuinely rejected the candidate (`oracle_passed: false`, `existing_passed: true`, `accepted: false`).
- **Turn 2 (automatic repair, same live session)**: `2` repair task requests (`0` second probe — **`probesExecuted: 1, probesReused: 1`**), cumulative `6` gross requests (`29,648` in / `3,217` out, `5,632` cached), `41.4 s`. Fresh disposable Hull-VM `0002a4c` verification passed both the immutable external oracle (`oracle_passed: true`) and existing tests (`existing_passed: true`) with `weakened: false` -> **`ACCEPTED: true`**.

## Repeated `live-stdio` Cohort (`stdioA-r2`, `stdioB-r2`, `stdioC-r2`)

- **`stdioA-r2` (`control-4x8`, 100% verified)**: **6/7 independently accepted (85.7%)**, **7/7 completed**, **7/7 verified**, `1/7` regression (`tc-01` completed in `140.8 s` with `0` `stream_io` and failed existing tests), `101,426` tokens (`16,904` tokens/accepted), `0` budget exhaustions, `0` sleep drift.
- **`stdioB-r2` (`reserved-3+1-shared-session`) & `stdioC-r2` (`extended-4+2-shared-session`)**: `stdioB-r2` accepted `2/2` verified tasks (`bf-01`, `rf-01`, `0/2` regressions) before hitting Hull-VM's shared 64-input/hr quota (`Error: over_quota`, tracked in `artalis-io/hull-vm#75`) on task #5 (`bd-01`), which persisted through `stdioC-r2` (`0/7` verified). All quota refusals are preserved honestly in the operational record; the repair policy spent **0 repair requests** across all `over_quota` refusals.

## Interpretation & Statistical Caution

- **Do not attribute Profile B's 6/7 acceptance or token efficiency to automatic repair**: Every accepted candidate in Profile B (`6/7`) and Profile C (`5/7`) passed its **first** independent Hull-VM verification (`0` automatic repairs triggered in either cohort), and the separately exercised live `sf-01` repair failed closed.
- **Do not claim statistical significance** from single 7-task cohorts (`5/7` vs `6/7` vs `5/7` lies well within run-to-run variance on `n = 7`).
- **Keep verification-driven repair strictly opt-in (`--repair-profile none` default)** until in-memory provider-session reuse demonstrates successful automatic repair and multi-repeat / multi-model baselines establish net acceptance gain per token and wall-clock second.
- **Notable hypothesis for next repeats**: Profile B's tighter `3`-gross-request implementation cap (`1` probe + `2` impl task requests) achieved `6/7` first-pass acceptance at **10,713 tokens/accepted** (-45.7% vs Profile A) by curbing redundant read turns before `edit_batch`, warranting paired multi-repeat testing.
