# Forge Harness Effectiveness Benchmark Suite (`forge-benchmark-v1`)

Repeatable benchmark specification and scoring harness for evaluating Forge
harness changes and Herding Sparks model roles against a frozen baseline before
introducing optimizations or routing policies.

## Corpus Coverage ([benchmarks/forge-v1/corpus.json](../benchmarks/forge-v1/corpus.json))

10 representative Forge TypeScript engineering tasks spanning all 7 required classes:

| Category | Task IDs | Scope |
|---|---|---|
| `bug_fix` | `bf-01-wire-timestamp`, `bf-02-usage-settlement` | Timestamp validation & duplicate usage settlement guards |
| `small_feature` | `sf-01-diagnostic-excerpt`, `sf-02-activity-compaction-indicator` | Bounded diagnostic excerpts & narrow activity counters |
| `refactoring` | `rf-01-path-validation-unify` | Cross-module relative path validation deduplication |
| `test_creation` | `tc-01-reconcile-negatives` | Negative-path reconciliation & undo isolation tests |
| `build_diagnosis` | `bd-01-erasable-type-import` | Erasable TypeScript / architecture boundary build failure |
| `multi_file` | `mf-01-events-client-progress`, `mf-02-cli-option-validation` | Coordinated 3-file event/client and CLI option changes |
| `failed_attempt_recovery` | `fr-01-seeded-failure-repair` | Recovery from a seeded defective patch using bounded diagnostics |

## Measured Metrics ([lib/benchmark/contracts.ts](../lib/benchmark/contracts.ts), [score.ts](../lib/benchmark/score.ts))

1. Task completion and correctness (`completed`, `correct`)
2. Independent acceptance rate (`independentlyAccepted`, requiring `completed && correct && !regression`)
3. Total tokens (`totalTokens`, preserving `null` when unreported)
4. Supervisor tokens (`supervisorTokens`)
5. Tool calls (`toolCalls`, `failedToolCalls`)
6. Wall-clock execution time (`wallMs`, `meanWallMs`, `p95WallMs`)
7. Inference cost (`inferenceCostMicros`, preserving `null` when unreported)
8. Human interventions (`humanInterventions`)
9. Recovery success (`recoveryAttempts`, `recoverySuccesses`, `recoveryRateBps`)
10. Regression rate (`regressions`, `regressionRateBps`)

## Role & Inference Mode Discipline

- Every run records explicit per-role usage across `supervisor`, `implementation`, `review`, and `repair` (`model`, `deployment`, `provider`, `requests`, tokens, `wallMs`, `costMicros`).
- `ordinary` and `speculative` inference modes are strictly segregated: `summarizeArm` refuses mixed modes inside one arm, and `compareAgainstBaseline` refuses cross-mode comparisons unless `allowCrossMode = true` is explicitly passed and tagged in the output.
- Large models are benchmarked exclusively through the Herding Sparks API (never deployed on the control Mac). Automatic delegation or routing policies remain disabled until paired benchmark evidence demonstrates gains under approved controls.
