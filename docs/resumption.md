# Forge maintenance checkpoint · 20 December 2026

Historical checkpoint. The enterprise track remains paused. Standalone execution follows the [Hull-VM plan](hull-vm-integration.md).

**Paused until explicit owner instruction.** All seven workstreams are on hold, including offline qualification. Preserve evidence. No publication, frontier benchmarking or automatic review delegation. Upstream readiness alone does not resume work.

## Accepted local baseline

| Scope | Revision and evidence |
|---|---|
| Level 1 | `a3ac11d6cfa1ce78a67c174883a92338a2d008b9` · [Trusted application mediation](evidence/mediation-review-2026-12-20/qualification.md) |
| L2.1 | `8a0d283fd21e23d579fe29a133b93f231107c38c` · [Reviewed offline capability specification](evidence/inference-contract-2026-12-20/README.md) |
| L2.2 | `77b0bcccf2be07a95b98e2677f1a25e04bcfa972` · [Offline broker](hull-inference-broker.md), last implementation change |
| L2.3 | Signed commit introducing this file on `feat/typed-review-disclosure` · [Identity proposal](hull-execution-identity.md), [protocol](admission-recovery.md), [bounded model](../qualification/admission_recovery.py) |

Recover the exact checkpoint ID with `git log -1 --diff-filter=A --format=%H -- docs/resumption.md`. The model explored 864 configuration-state pairs and 22,464 local transitions. Runtime refinement remains unproven.

Forge is a [snapshot coding pilot](project-qualification.md). Live profiles still hold credentials and network authority. Provenance is session-level and deployment identity depends on the gateway. The offline broker releases only trusted terminal status. At-most-once attempts do not guarantee exactly-once execution. Uncertain delivery stays charged. Native isolation, trustworthy record ingestion and general confidentiality remain unqualified.

## Dependency baseline and resumption gates

Build runtime Hull `v0.30.6`. [CI](../.github/workflows/ci.yml) pins Linux x86_64 SHA-256 `49c1c56296e7394df96a4b9ce86d9107941be26ed491061b0dc400d4cc2fa30b`. The source revisions below are design review snapshots.

| Dependency | Required evidence before the engineering pilot |
|---|---|
| Hull `e102c1e85129881af5a10fc2ceaf8b8d189defb8` | Trusted application, artifact, instance and issuer identity on revocable capability-bound channels. Restricted launch and broker-only egress. |
| Hull-VM `de4fc8e4ed69f6f6c96aef374fddc38c8148f3ec` | Isolated build and test with scoped permissions, private copies, bounded exports and no guest networking. |
| Herding Sparks | Reliable inference and structured tool calls. The pilot used alias `hs-chat`. No immutable deployment pin was established. Record the actual deployment at resumption. |

## Backlog after explicit resumption

1. Verify the three gates against fresh pins and satisfy the [native release criteria](native-qualification.md), including approval of a useful engineering operation before live use.
2. Prioritize a real multi-file assignment through brokered inference, isolated build and test, and independently reviewed patch export. Record correctness, authority enforcement and disclosure separately.
3. Use observed gaps to prioritize recovery, trace correspondence, policy parity, session reliability and corpus expansion. Keep further simulation secondary.
