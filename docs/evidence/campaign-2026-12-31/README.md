# Protocol Correctness & Budget-Sensitivity Campaign — 2026-12-31

> **Inference-Mode Provenance Correction (2027-01-01)**: Original run JSONs are preserved unmodified. Direct inspection of `spark-3eb0` (`hs-infer inspect mistral5-nano-e32-sm121-tp1 --json`, recipe `sha256: 128ebf89823164f9752c5aaea563a957ac229776d3c8bbdb3d415e84a39b565b`) confirmed that the served Mistral deployment launches with `--speculative-config {"method":"mtp","num_speculative_tokens":3}` while `/v1/chat/completions` reports `metrics.speculative_decoding: null` (tracked in `herdingsparks/herding-sparks#620`). **Do not treat these runs as confirmed non-speculative ordinary inference.**

Interleaved repeat of the frozen `ab55b7d` baseline alongside the decomposed
protocol-correctness fixes (`feat/protocol-correctness`, `3635a5d`) and a
three-point budget-sensitivity sweep (`4x8`, `8x16`, `16x32`).

## Configuration

- **Frozen base commit**: `ab55b7d04e0d032697f1f86301c7a4dc519c20ef`
- **Model / Endpoint**: `mistral5-nano-e32-sm121-tp1` via `api.sparks.herdingsparks.ai` (`ordinary` mode, `speculative_decoding: null`)
- **Fixed limits**: `--context 32768 --output 8192 --timeout 240`, reasoning effort unset (default)
- **Verifier**: Hull-VM `d70b959` macOS ARM64 VZ (`build-rootfs.ext4` `b852e7a4...`), socket-only, immutable external oracles, scheduled cleanly within the 64-input/hour quota (**0 quota refusals**, **0 verification infrastructure failures**).

## Summary Results

| Arm | Budget | Accepted | Verified | Regressions / Verified | Total Tokens | Tokens / Accepted | Tool Errors | Budget Exhausted | Agent Wall | Verify Wall | Wall / Accepted |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `baseline-4x8-r1` (orig) | `4 req / 8 calls` | 6/7 (85.7%) | 6/7 | 0/6 (0.0%) | 86,664 | 14,444 | 6/23 (26.1%) | 1/7 (14.3%) | 216.7 s | 28.2 s | 40.8 s |
| `baseline-4x8-r2` (interleaved) | `4 req / 8 calls` | 4/7 (57.1%) | 5/7 | 1/5 (20.0%) | 86,730 | 21,683 | 2/28 (7.1%) | 1/7 (14.3%) | 269.7 s | 27.5 s | 74.3 s |
| `proto-4x8-r1` (interleaved) | `4 req / 8 calls` | **5/7 (71.4%)** | 5/7 | **0/5 (0.0%)** | 95,750 | **19,150** | 4/19 (21.1%) | 2/7 (28.6%) | 238.8 s | 26.5 s | **53.1 s** |
| `proto-8x16-r1` | `8 req / 16 calls` | 3/7 (42.9%)\* | 4/7 | 1/4 (25.0%) | 173,408 | 57,803 | 1/36 (2.8%) | **0/7 (0.0%)** | 312.2 s | 23.4 s | 111.9 s |
| `proto-16x32-r1` | `16 req / 32 calls` | 5/7 (71.4%)\* | 6/7 | 1/6 (16.7%) | 215,600 | 43,120 | 5/46 (10.9%) | **0/7 (0.0%)** | 303.3 s | 52.9 s | 71.2 s |

## Outcome Taxonomy (Section 5)

| Arm | Accepted | Independently Rejected | Agent Task Failures | Transport Failures (`stream_io` / sleep `rc=130`) | Verify Infra Failures | Quota Refusals |
|---|---:|---:|---:|---:|---:|---:|
| `baseline-4x8-r2` | 4 | 1 (`sf-01`) | 1 (`bf-01`) | 1 (`tc-01`, `stream_io` 128 s) | 0 | 0 |
| `proto-4x8-r1` | 5 | 0 | 2 (`bf-01`, `tc-01`) | 0 | 0 | 0 |
| `proto-8x16-r1` | 3 | 1 (`sf-01`) | 0 | 3 (`tc-01` `stream_io`; `rf-01` & `mf-01` host-sleep `rc=130`\*) | 0 | 0 |
| `proto-16x32-r1` | 5 | 1 (`sf-01`) | 0 | 1 (`tc-01` host-sleep `rc=130`\*) | 0 | 0 |

\* **Host-sleep operational note**: During the 38-minute unattended sweep, macOS idle sleep paused `time.monotonic()` while `Date.now()` advanced past `--timeout 240`, causing Forge's turn timer (`rc=130`, `elapsedMs` 315–363 s in `forge_runs_v1`) to cancel `rf-01` and `mf-01` in `proto-8x16-r1` and `tc-01` in `proto-16x32-r1`. Preserved honestly in the operational record; future long sweeps on macOS should run under `caffeinate -i`.

## Key Findings

1. **Conditional empty `edit_batch` finalization verified live**: `bd-01` passed **3/3 (100%)** across `proto-4x8`, `proto-8x16`, and `proto-16x32`; the `proto-4x8-r1` journal explicitly shows Round 2 `edit` (`revision: 2`) -> Round 3 `edit_batch({ edits: [], completion: { complete: true, ... } })` -> `{"finalized":[{"path":"lib/hullvm/adapter.ts","revision":2}]}` -> independently accepted in Hull-VM.
2. **Interleaved `4x8` comparison**: `proto-4x8-r1` beat interleaved `baseline-4x8-r2` on acceptance (`5/7` vs `4/7`), verified regressions (`0/5` vs `1/5`), tokens/accepted (`19,150` vs `21,683`, -11.7%), and wall/accepted (`53.1 s` vs `74.3 s`, -28.5%).
3. **Budget sensitivity**: Raising budgets to `8x16` and `16x32` eliminated request-budget exhaustion (`0/7`) and recovered `bf-01`, **but dramatically inflated easy-task token consumption** (`fr-01`: `17.9k -> 25.5k -> 53.0k`; `bf-01`: `14.0k -> 40.9k -> 70.3k`; `rf-01`: `8.5k -> 13.9k`; `mf-01`: `7.5k -> 12.4k`), pushing tokens/accepted from `19,150` (`4x8`) to `43,120` (`16x32`, +125%).
4. **Echo probe accounting**: `ChatCompletions.qualify()` consumes 1 request per fresh process (25% of a 4-request budget, 12.5% of an 8-request budget). Qualification checks must remain intact; amortizing qualification belongs in a long-lived worker process rather than weakening trust checks.
5. **Transport `lifeMs: 120000`**: `baseline-4x8-r2` `tc-01` (128.4 s) and `proto-8x16-r1` `tc-01` again confirmed `stream_io` triggered by Forge's client `lifeMs: 120000` in `lib/egress/transport.ts`.
