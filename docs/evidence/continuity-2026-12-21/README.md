# Standalone continuity qualification · 21 December 2026

Base commit `ae078ce8f7b89220bf944f61d82de8bd40d35b39` plus the 23 files in [the manifest](files.sha256). From the repository root, run `shasum -a 256 -c docs/evidence/continuity-2026-12-21/files.sha256`. Evidence files are outside the source manifest.

## Independent review

One independent Codex reviewer inspected the frozen changes and exercised transitions in a disposable copy. The initial manifest digest was `05a6343281e6ba5d091003d048348d27deca62f6cbe686180a1957209446748e`. Both findings reproduced.

1. The first request after transfer showed the old source while tools saw the pending edit. The runtime now takes transferred source and symbols from the working snapshot. Instruction discovery stays on the selected checkout.
2. A client modifying the in-memory preview could affect grant checks, undo and carried task state. Reconciliation now separates presentation from the decision inputs, captures the target and supplies a fresh copy of the task and files on acceptance.

Independent re-review passed for `0a941787e7d521c13cabfe22357b7f534524fb6d0f240dbcba00b845b4595835`. The reviewer exercised four additional native controls. The final manifest digest is `2825ff113d383743a911a35f66e645bc9b42681c813bcdc54d711ccfd0b242f0` after correcting a shell line continuation in the operator guide. Executable sources and tests are identical.

## Local evidence

Hull 0.30.3 on macOS ARM64 passed 117 core tests, 64 staged tests and 11 persistence tests. Static checks covered 129 modules. Strict type checking, native package construction, host checker controls and an offline packaged transfer with streamed events passed. The wider offline suite also passed, including terminal, broker, simulated provider, mediation, supervision, routing, delegation, MCP and Z3 model checks.

| Transition | Observed behavior |
|---|---|
| Concurrent changes | Diverging content blocked transfer. Unrelated local edits survived. A rejection made an earlier plan stale. |
| Batch failure | An invalid final replacement left original bytes and revision counters intact. |
| Partial decisions | Approval required the current full diff and fresh write grants. Rejected implementation edits stayed out of transfer. |
| Transfer and recovery | The parent survived a failed child. The child retained the objective, constraints, decisions and obligations. Old evidence and verification records were discarded. |
| Disconnect and duplicate | After a lost approval reply, reopening recovered the approved file and required fresh review of remaining edits. Duplicate turn IDs in one connection did not trigger a second turn. |
| Acceptance | Approving a header and rejecting its implementation left the change set unverified. The operator's existing verification obligation survived. |

Review checks are scoped to a trusted local database, an accurate working directory and a stable capture. Preview comparison is file-level. IDs reset on reconnect. A lost reply requires inspection before retry. These tests do not establish hard-crash durability, exactly-once remote inference or engineering correctness of an approved patch.

## First offline engineering use

The packaged binary had SHA-256 `9b4bc3cc5d1a1f65f4f7bd0fdb5cf990ee48f8fbd7a49f3fbe3eb87be03e9b5f`. The [four query results](exploration.jsonl) cover two small selections. Source line checks were independent of Forge. All selected files retained their checksums.

| Subject | Scope | Expected and observed |
|---|---|---|
| Forge, reviewed sources | `lib/project/reconcile.ts`, `lib/standalone/cli.ts` | `reconcile` definition at line 10 and caller at line 79 |
| Keel, `10fad338355998829987d9dd51244799fd4ef087` | `src/allocator_default_stdlib.c`, `include/keel/allocator.h`, `tests/test_allocator.c` | `kl_allocator_default` definition at line 29 and test calls at lines 6 and 13 |

The operator selected paths and queries explicitly. No provider requests, inference tokens, retries or manual corrections were needed for the lookups. No patches were attempted. Recovery during real work and switching to another harness remain unmeasured. Future entries should record interventions, repeated work, recoveries, accepted changes, usage gaps and when a second harness was needed.
