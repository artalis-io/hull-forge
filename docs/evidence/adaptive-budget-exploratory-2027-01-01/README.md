# Exploratory Adaptive-Budget Wave 1 & Operational Records (2027-01-01)

> **Experimental Separation Notice**: These records come from the **pre-refinement exploratory candidate** (prior to max-1-impl-grant-per-round and unused-grant reclamation) and operational confounders (`r3-C` forced/lid-close host sleep; `exploratory-B` rolling Hull-VM `over_quota`). **They are preserved strictly as separate capability & operational evidence and are NEVER pooled with the frozen refined three-wave candidate.**

## Deployment Provenance

- **Host / Verifier**: `control-mac` (`Darwin arm64`, VZ `0002a4c`, `build-rootfs.ext4` `1d3f036f...`, `runner` `1089b8e2...`)
- **Provider / Model**: `api.sparks.herdingsparks.ai` / `mistral5-nano-e32-sm121-tp1`
  - Signed recipe `sha256: 128ebf89823164f9752c5aaea563a957ac229776d3c8bbdb3d415e84a39b565b`
  - Configured speculation: `--speculative-config {"method":"mtp","num_speculative_tokens":3}`; API telemetry returns `speculative_decoding: null` ([herdingsparks/herding-sparks#620](https://github.com/herdingsparks/herding-sparks/issues/620)). **Not confirmed non-speculative ordinary inference.**
- **Frozen corpus**: `benchmarks/forge-v1/corpus.json` (`ab55b7d04e0d032697f1f86301c7a4dc519c20ef`, immutable oracles; `heldout.json` untouched).

## Preserved Exploratory Capability Evidence (`exploratory-D`)

- **Independent acceptance**: **7/7 (100.0%)** — `5/7` first-pass (`bf-01`, `rf-01`, `bd-01`, `mf-01`, `fr-01`) + **`2/7` accepted after live single-session automatic repair** (`sf-01` and `tc-01-reconcile-negatives`).
- **First-ever `tc-01-reconcile-negatives` acceptance**: Two advancing `incomplete_source_read` grants (`tests/test_s2.ts@next=67`, `@next=128`) enabled full source acquisition and candidate overlay submission, followed by a `genuine_verification_rejection` repair inside the live qualified session (`qStats=1/1`, **0 second echo probe**, `7` gross requests = exact `hardMaxRequests` ceiling, `0` regressions, `weakened=false`).
- **`sf-01-diagnostic-excerpt` live repair**: Rejected on Turn 1 -> `authorizeRepair` granted `+1` repair request inside the live qualified session (`qStats=1/1`, **0 second echo probe**, `5` gross requests, `19.7 s` repair wall) -> accepted in fresh disposable Hull-VM guest.
- **Totals**: `155,543` tokens (`22,220` tok/accepted), `396.4 s` wall (`56.6 s`/accepted), `0` regressions, `0 ms` sleep drift (`caffeinate -is`).
- **Motivation for refinement**: Single multi-file `read_batch` calls on easy tasks (`bf-01`, `fr-01`) granted `+2` impl requests simultaneously in one round, inflating easy-task token consumption (`bf-01`: `23.2k`, `fr-01`: `26.2k`) and prompting the frozen refined candidate's **max-1-impl-grant-per-round** + **unused-grant reclamation** rules.

## Preserved Operational & Partial Records

- **`exploratory-A` (`control-4x8`, clean)**: `6/7` accepted (`85.7%`, `0/6` regressions, `102,569` tok, `17,095` tok/accepted, `53.0 s`/accepted, `tc-01` exhausted).
- **`exploratory-B` (`reserved-3+1`, quota-confounded partial)**: `3/3` accepted on verified tasks (`bf-01`, `sf-01`, `rf-01`, `0/3` regressions) before hitting Hull-VM's rolling 64-input/hr quota (`over_quota`, `artalis-io/hull-vm#75`) at task #5 (`bd-01`); preserved honestly as an incomplete quota-confounded cohort.
- **`r3-C` (`extended-4+2`, host-sleep confounded)**: `4/4` accepted on awake verified tasks (`0/4` regressions); `sf-01` (`200.3 s` drift), `tc-01` (`518.5 s` drift), and `mf-01` (`907.9 s` drift) were disrupted by forced/lid-close host sleep and are retained honestly in the operational record.
