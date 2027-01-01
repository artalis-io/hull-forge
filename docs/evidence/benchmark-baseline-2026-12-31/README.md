# Forge VM5 Self-Dogfooding & `forge-benchmark-v1` Baseline, 31 December 2026

> **Inference-Mode Provenance Correction (2027-01-01)**: The original `verified-runs.json` and `summary.json` records below are preserved unmodified. Later direct inspection of `spark-3eb0` (`hs-infer inspect mistral5-nano-e32-sm121-tp1 --json`, recipe `sha256: 128ebf89823164f9752c5aaea563a957ac229776d3c8bbdb3d415e84a39b565b`, runtime `vllm-0.1.dev1+g16916ca8d.d20261218.precompiled+cp312+linux_aarch64+cu13+wheelset-16fca853d504`) revealed that the deployment launches vLLM with `--speculative-config {"method":"mtp","num_speculative_tokens":3}` even though `/v1/chat/completions` returns `"metrics.speculative_decoding": null` (tracked upstream in `herdingsparks/herding-sparks#620`). Accordingly, **these runs must not be treated as confirmed non-speculative ordinary inference**; they represent `mistral5-nano-e32-sm121-tp1` with MTP configured and unavailable per-request speculative telemetry.

**Baseline established on `main` at `ab55b7d` using Hull `0.30.6`, Herding Sparks
(`mistral5-nano-e32-sm121-tp1`, ordinary inference mode), and isolated Hull-VM
`d70b959` VZ guests.** No automatic merges or host execution of candidate code
occurred.

## Environment & Configuration

| Parameter | Value |
|---|---|
| Base commit | `ab55b7d` (`main` after PR #19 merge) |
| Forge binary | Standalone `Hull Forge 0.1.2` built with verified Hull `0.30.6` (`a3285074…`) |
| Inference provider | Herding Sparks (`spark-3eb0-api.herdingsparks.ai` for cohort, `spark-7468-api.herdingsparks.ai` / `api.sparks.herdingsparks.ai` for exploratory VM5 runs) |
| Model & mode | `mistral5-nano-e32-sm121-tp1`, `ordinary` inference mode (evaluation key `6cf2f16e86f5`, `hs_usage.cached_tokens: true`, `hs_tool_choice.required_single: true`) |
| Forge CLI profile | `--provider herding --headless --engineering --batch-edits --required-final-tool --requests 4 --tool-calls 8 --context 32768 --output 8192 --timeout 240` |
| Isolated verifier | Hull-VM `d70b959` macOS ARM64 VZ (`hull-vm-runner` `1089b8e2…`, `build-rootfs.ext4` `b852e7a4…`) via [vm/verify.ts](../../../vm/verify.ts), [scripts/vm5-verify-guest.sh](../../../scripts/vm5-verify-guest.sh), and durable SQLite `sqliteVmLedger` |

## 7-Category Baseline Results ([verified-runs.json](verified-runs.json), [summary.json](summary.json))

Every task ran in an isolated `scripts/vm5-worktree.sh` worktree. Every delivered
overlay was materialized outside the checkout and verified inside two fresh
disposable Hull-VM `d70b959` guests: (1) immutable external oracle + suite, and
(2) existing suite alone to measure regressions separately.

| Task ID | Category | Completed | Independently Accepted | Regression | Oracle VM Job | Requests | Tokens (in / out / cached) | Tool Calls (err) | Wall ms |
|---|---|---:|---:|---:|---|---:|---|---:|---:|
| `bf-01-wire-timestamp` | `bug_fix` | Yes | **Yes** | No | `j-ec90581d9b63` | 4 | 12,927 (11,813 / 1,114 / 2,816) | 3 (1) | 33,527 |
| `sf-01-diagnostic-excerpt` | `small_feature` | Yes | **Yes** | No | `j-88e30854be38` | 4 | 18,451 (13,077 / 5,374 / 2,816) | 3 (0) | 87,920 |
| `rf-01-path-validation-unify` | `refactoring` | Yes | **Yes** | No | `j-f371ec87ca0b` | 4 | 10,246 (9,109 / 1,137 / 2,816) | 4 (2) | 21,204 |
| `tc-01-reconcile-negatives` | `test_creation` | No | **No** | No | — | 4 | 9,560 (9,076 / 484 / 2,816) | 3 (2) | 15,014 |
| `bd-01-erasable-type-import` | `build_diagnosis` | Yes | **Yes** | No | `j-5b0db24c6b93` | 4 | 11,009 (10,260 / 749 / 2,816) | 4 (1) | 11,435 |
| `mf-01-events-client-progress` | `multi_file` | Yes | **Yes** | No | `j-4ee17acaf89e` | 3 | 7,667 (6,069 / 1,598 / 0) | 2 (0) | 20,155 |
| `fr-01-seeded-failure-repair` | `failed_attempt_recovery` | Yes | **Yes** | No | `j-df1c667a7ced` | 4 | 16,804 (15,507 / 1,297 / 2,816) | 4 (0) | 27,471 |

### Aggregate Baseline Metrics (`lib/benchmark/score.ts`)

- **Completion / Correctness / Independent Acceptance:** **6/7 (85.71%)** (`6/7` verified; unverified `tc-01` is excluded from verified regression denominator)
- **Regression rate:** **0/6 among verified tasks (0.00%)** (`0/7` overall)
- **Recovery success rate (`fr-01`):** **1/1 (100.00%)** — seeded ANSI-stripping defect failed inside Hull-VM `d70b959`, bounded untrusted diagnostic excerpt was supplied to Forge, and the repaired overlay passed inside fresh guest `j-df1c667a7ced`.
- **Total tokens:** **86,664** (74,911 input incl. 16,896 cached input + 11,753 output; 0 missing reports)
- **Tokens per independently accepted task:** **14,444**
- **Supervisor tokens:** **0** (direct Forge standalone baseline arm)
- **Tool calls & error rate:** **23** total, **6** denied/failed (**26.09%** tool-error rate)
- **Request-budget exhaustion rate:** **1/7 (14.29%)** (`tc-01-reconcile-negatives`)
- **End-to-end wall-clock time:** **244,947 ms** total (**216,721 ms** agent + **28,226 ms** independent Hull-VM verification; **11.52%** verification overhead; **40,825 ms** end-to-end per accepted task)
- **Human interventions:** **0** (**0.00** per accepted task)
- **Inference cost:** `unreported` (7/7 `null`; evaluation key has no monetary price table)

## Reproducibility

```sh
stage=$(mktemp -d)
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --arch=arm64
hull build "$stage/src" -o "$stage/forge"
python3 scripts/benchmark-cohort.py \
  --forge-bin "$stage/forge" \
  --api-key "$HOME/.local/state/hscli-mistral-eval/api-key" \
  --out-dir "$stage/baseline-out" \
  --arm forge-baseline-v0.1.2-mistral5-nano \
  --base-commit ab55b7d04e0d032697f1f86301c7a4dc519c20ef
```

All tasks run in dedicated `scripts/vm5-worktree.sh` worktrees checked out from
the immutable baseline commit `ab55b7d04e0d032697f1f86301c7a4dc519c20ef`.
Candidate overlays never execute on the host and cannot access or modify the
immutable external oracles.

## VM5 Self-Dogfooding End-to-End Check (`bf-01-wire-timestamp`)

In addition to `hull test .` (`j-ec90581d9b63`), Forge's authored 2-file patch for
`bf-01-wire-timestamp` (`lib/hullvm/client.ts` + `tests/test_hullvm.ts`) passed:

1. Dedicated worktree boundary check (`scripts/vm5-worktree.sh verify vm5-dogfood-bf01`)
2. Static architecture & egress boundary check (`qualification/architecture.py`, 171 modules)
3. Isolated `hull build .` inside disposable Hull-VM `d70b959` guest `j-505e4106e1a5` ([vm5-bf01-build.json](vm5-bf01-build.json)): exit 0 in 995 ms, verified 4,421,784 B `app` artifact (`f67161b629dac2ed3f4fbb67bc2813e6a493d173f486a928f31af3e6b626c754`), confirmed cleanup (`vm: reaped`, `slot: freed`).

## Unsuccessful / Exploratory Attempts Retained in Cost Record

Before locking the 4-request `--engineering --output 8192` baseline parameters,
five exploratory runs on `vm5-01-diagnostic-format` failed to deliver a patch
(~100,192 reported tokens + 2 unreported timed-out/dropped final streams):

1. `aIwm3x9fmanBxDk67LkRpw` (`--output 4096 --requests 6`): `output_exhausted` (27,992 tok, 91.4s) — 4,096 output cap too small for reasoning + 2-file `edit_batch`.
2. Resumed `aIwm3x9fmanBxDk67LkRpw` (`--output 8192 --requests 4`): `stream_io` on final request (18,098 reported tok + 1 unreported, 172.5s).
3. `SS9zmFsTzanLQxOKaHUG5g` (default 4,096 output, `--requests 6`): `output_exhausted` after 13 redundant `read`/`ls`/`find` calls (39,117 tok, 131.2s).
4. `Ff-LhHkibaRRcOohFJfAFg` (`--timeout 120 --output 8192`): `cancelled` at 120s while streaming final request (9,638 reported tok + 1 unreported).
5. `-8_tIEE6IrGam9V2UYvXiA` / `blwQnFipiqRzA3G2YbTT7A` (`--requests 4`): `terminal_call_failed (incomplete)` (15,749 / 16,134 tok, 18–26s) — Forge's per-read page cap left lines 134–135 of `tests/test_vm5.ts` unread before the final-request edit gate, so the model declined rather than guessing.
6. `IZuVfUXotQ0u6MbP1Qj2uw` (`--requests 5 --output 8192`): `stream_io` on request 5 (16,447 reported tok + 1 unreported, 130.8s).

## Key Engineering Takeaways for Next Optimization Phase

1. **Output ceiling vs reasoning budget:** `mistral5-nano-e32-sm121-tp1` reliably delivers 2-file `edit_batch` patches under `--output 8192` (~1,100–5,400 output tokens), while `--output 4096` frequently clips on reasoning models. Exposing `hs_reasoning` (`reasoning_effort: "low"`), already discovered in `lib/providers/herding.ts`, is a high-leverage candidate for paired testing against this baseline.
2. **Read paging vs request budget (`tc-01` failure):** Multi-file tasks with large test files (>150 lines) can exhaust a 4-request budget on read paging before `edit_batch`. Comparing `--requests 5` or larger single-read budgets against this baseline is measurable directly via `compareAgainstBaseline`.
3. **Model role separation:** Only `mistral5-nano-e32-sm121-tp1` (`ordinary` mode) is currently deployed on the evaluation Herding Sparks key. Evaluating larger supervisor/review models or speculative inference arms requires deploying/authorizing additional Herding Sparks endpoints and comparing paired arms with `lib/benchmark/score.ts`.
