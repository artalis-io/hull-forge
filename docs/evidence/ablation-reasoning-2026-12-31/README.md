# Reasoning Effort (`reasoning_effort=low`) Paired Ablation — 2026-12-31

> **Inference-Mode Provenance Correction (2027-01-01)**: Original run JSONs are preserved unmodified. Direct inspection of `spark-3eb0` (`hs-infer inspect mistral5-nano-e32-sm121-tp1 --json`, recipe `sha256: 128ebf89823164f9752c5aaea563a957ac229776d3c8bbdb3d415e84a39b565b`) confirmed that the served Mistral deployment launches with `--speculative-config {"method":"mtp","num_speculative_tokens":3}` while `/v1/chat/completions` reports `metrics.speculative_decoding: null` (tracked in `herdingsparks/herding-sparks#620`). **Do not treat these runs as confirmed non-speculative ordinary inference.**

Paired ablation comparing opt-in `--reasoning-effort low` against the frozen
`forge-baseline-v0.1.2-mistral5-nano` baseline (`ab55b7d`) with **all
context-acquisition changes disabled** so effects are attributed independently.

## Configuration

- **Frozen base commit**: `ab55b7d04e0d032697f1f86301c7a4dc519c20ef`
- **Model**: `mistral5-nano-e32-sm121-tp1` (`hs_reasoning: { version: 1, efforts: ["low"] }`)
- **Endpoint**: `api.sparks.herdingsparks.ai` (fleet local route; `ordinary` mode, `speculative_decoding: null`)
- **Limits**: `--requests 4 --tool-calls 8 --context 32768 --output 8192 --timeout 240 --reasoning-effort low`
- **Verifier**: Hull-VM `d70b959` macOS ARM64 VZ (`build-rootfs.ext4` `b852e7a4...`), socket-only, immutable external oracles.

## Results (Machine-Scored via `lib/benchmark/score.ts`)

| Arm | Accepted | Verified | Regressions (among verified) | Total Tokens | Output Tokens | Tokens / Accepted | Tool Errors | Budget Exhausted | Agent Wall | Verify Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Frozen baseline (`ordinary`, default) | **6/7 (85.71%)** | 6/7 | 0/6 (0.00%) | 86,664 | 11,753 | 14,444 | 6/23 (26.09%) | 1/7 (14.29%) | 216,721 ms | 28,226 ms |
| `forge-low-r1` (`--reasoning-effort low`) | 2/7 (28.57%)* | 3/7* | 1/3 (33.33%) | 81,613 | 10,890 | 40,807 | 5/21 (23.81%) | 2/7 (28.57%) | 213,574 ms | 22,987 ms |
| `forge-low-r2` (`--reasoning-effort low`) | 0/7 (0.00%)* | 0/7* | n/a (0 verified)* | 84,911 | 6,241 | n/a | 3/23 (13.04%) | 3/7 (42.86%) | 131,567 ms | 3,783 ms |

\* **Hull-VM input quota disclosure (genuine upstream gap)**: Starting on `forge-low-r1` `mf-01` `existingVm` (the 65th staged input within 1 hour across the day's ablation runs on `control-mac`), Hull-VM `d70b959` returned `Error: over_quota` because `hull-vm-jobs/1` caps `inputs_per_user: 64` with `retention.input_s: 3600` and provides no `DELETE /v1/inputs/{id}` route. Tasks whose verifier returned `over_quota` are honestly marked `verified: false` (never treated as regressions or as regression-free).

## Independent Attribution & Verdict

Even strictly examining the **pre-quota / non-seeded agent runs**:

1. **Speed and output-token wins on simple tasks that succeeded**:
   - `bf-01` (`r1`): 12,211 tok (-13%), 25.1 s (-32% agent wall).
   - `rf-01` (`r1`): 9,845 tok (-36%), 13.7 s (-62% agent wall).
   - `mf-01` (`r1`, oracle passed 2/2 before `existingVm` hit `over_quota`): 3,680 tok (-54%), 15.3 s (-42% agent wall).
   - Overall `r2` output tokens fell **46.9%** (`6,241` vs `11,753`) and agent wall time fell **39.3%** (`131.6 s` vs `216.7 s`).
2. **Clear quality / completion regression**:
   - `sf-01` (`r1`): spent only 12 reasoning tokens on the final request and called `read` instead of `edit_batch` (`unavailable` -> `terminal_call_failed`).
   - `bd-01` (`r1`): completed its edit via `edit` on Request 2, then collided with forced final `edit_batch` (`edits: []` -> `invalid_arguments`).
   - `tc-01` (`r1`): still spiked to 5,924 reasoning tokens (120.3 s) and submitted a failing test (`9/10`, 1 real regression among 3 verified tasks).
   - `bf-01` (`r2`): prematurely declined (`complete: false`) with 248 reasoning tokens despite having already read both files.
   - Non-seeded completion fell from **5/5** (`bf-01`, `sf-01`, `rf-01`, `mf-01`, plus `bd-01`) in baseline to **3/5** (`r1`, `tc-01` broken) and **3/5** (`r2`, `bf-01` and `tc-01` failed before verification).

**Decision**: Keep `--reasoning-effort low` strictly **opt-in** and fail-closed on explicit `hs_reasoning: { version: 1, efforts: ["low"] }` discovery. **Do not adopt as a universal default.**
