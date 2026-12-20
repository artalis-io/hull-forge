# Independent M1–M5 source review · 20 December 2026

**Conditional pass for Level 1 under trusted application composition.** A separate Codex reviewer reported no blocking finding within that contract. The review grants no commit sign-off, automatic review delegation, frontier access or general confidentiality qualification.

The reviewer inspected the pending increment against P0 `12cb8813f5d47885678d8d7ae520bc2b130016f9`. The [snapshot check](snapshot.py) identifies 166 files including new modules and entry templates. The evidence package and [Level 2 proposal](../../platform-mediation.md) are separate from the reviewed inputs.

## Conclusions by contract

| Area | Finding | Source |
|---|---|---|
| Authority authenticity | Only the original identity from the boundary's private authority is redeemable there. Another issuer or a deserialized receipt cannot confer authority. | [authority.ts](../../../lib/disclosure/authority.ts#L14-L37) |
| Payload immutability | The exact string serialized once reaches the stream invocation. Ticket freezing is shallow. The nested message-digest array remains mutable in memory and is advisory metadata. The transmitted body and its binding use immutable strings. | [provider](../../../lib/providers/herding.ts#L164-L189), [transport](../../../lib/egress/transport.ts#L24-L46) |
| Mediation | Chat and saved chat enter via live, three project variants via project CLI, and worker, supervisor and diagnostic paths via scoped composition. All eight reach one native sink. Credentialed discovery GETs have a separate allowlist outside the inference claim. | [profiles](../../../lib/egress/profiles.ts), [transport](../../../lib/egress/transport.ts#L17-L23) |
| Concurrency | Synchronous deletion precedes the first asynchronous wait. Attempt IDs are unique in the shared database. Separate authorized requests can have identical bodies. | [authority](../../../lib/disclosure/authority.ts#L32-L36), [attempts](../../../lib/disclosure/receipts.ts#L22-L25) |
| Revocation | The attempt insert is the cutoff. The process checks expiry again immediately before dispatch. Assumes a trusted clock and a shared policy database. | [admission](../../../lib/disclosure/receipts.ts#L9-L25) |
| Persistence | Reservation and attempt failures stopped dispatch. Failed confirmation left one uncertain attempt and closed the stream. | [transport](../../../lib/egress/transport.ts#L24-L34) |
| Recovery | Restart could not redeem a persisted authorization. Replay of session history restores no prior authority. Exactly-once delivery remains outside the claim. | [recovery](../../../lib/sessions/recovery.ts), [authority](../../../lib/disclosure/authority.ts) |
| Provenance | Conditional on trusted origin assignment. Worker fingerprints identify scoped contents and settings. They exclude task ID and delivery key. The provenance digest provides no token-level lineage. | [task](../../../lib/delegation/task.ts#L65-L69), [policy](../../../lib/disclosure/policy.ts#L38-L58) |
| Destination | Configured URL, requested model and discovery identity agree at the application boundary. Physical routing and deployment identity still depend on the gateway. | [discovery](../../../lib/providers/herding.ts#L144-L156), [kernel](../../../lib/disclosure/kernel.ts#L27-L34) |
| Formal model | Conditional for one dispatch. A failed comparison consumes identity in code while the abstract state remains saved. Replay, concurrency and crash recovery need a richer model. | [Correspondence and limits](correspondence.md) |

## Independent evidence

Run `sh docs/evidence/mediation-review-2026-12-20/run.sh` from the reviewed checkout. Use Hull 0.30.3, Python 3 with assertions enabled and Z3. The coordinator reproduced the controls on macOS ARM64. Tests stage a temporary copy with no outbound host grant. They use synthetic data and a SQLite recording sink. No live model or external endpoint participates.

The reviewer supplied [the test entry](control.ts.in) and [the driver](check.py). Copied and consumed identities, changed bytes, expiry at exactly five seconds, wrong target, malformed JSON and post-restart reuse were refused. Eight sends with up to four concurrent processes produced eight unique IDs, matching digests and eight confirmations. A database trigger revoked the destination after reservation. The attempt and a new process both failed to send.

| Injected SQLite failure | Reservations | Attempts | Confirmations | Sends |
|---|---:|---:|---:|---:|
| Reservation | 0 | 0 | 0 | 0 |
| Attempt | 1 | 0 | 0 | 0 |
| Confirmation | 1 | 1 | 0 | 1 |

The coordinator added [a same-ticket test](contenders.ts.in). Exactly one of 32 scheduled contenders redeemed a ticket in a single JavaScript runtime. This exercises event-loop scheduling. The independent database test exercises separate processes. Neither establishes behavior under power loss or a compromised runtime.

The coordinator also checked [ten deliberately altered models](model_controls.py). All produced the expected signals. The original model and application sources remained unchanged. [The correspondence note](correspondence.md) records the distinction between those results and implementation refinement.
