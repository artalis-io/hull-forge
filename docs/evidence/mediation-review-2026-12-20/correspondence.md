# Disclosure model and runtime correspondence

This is a manual mapping for the December 20 review. It separates the facts checked by [Z3](../../../qualification/disclosure.smt2) from the runtime premises. It does not establish refinement.

| Abstract term | Runtime counterpart | Limit of correspondence |
|---|---|---|
| `valid`, `canonical` | [Kernel](../../../lib/disclosure/kernel.ts) checks revision, target syntax and provenance. [Policy](../../../lib/disclosure/policy.ts) checks exact canonical status encoding. | Z3 receives booleans. It does not parse JSON, validate syntax or construct a projection. |
| `parent`, `origin`, `purpose`, `label` | Trusted profile construction and policy choose an operator, worker or status origin. Session data always receives the project label. | The model assumes correct parent assignment. It cannot infer semantic origin or prove every input was labeled correctly. |
| `issue` | [Authority](../../../lib/disclosure/authority.ts) selects a grant matching discovery, checks the policy, then registers the ticket. | The session clock and issuance failure can further restrict real execution. The abstract guard alone cannot issue a ticket. |
| `saved` | [Receipt reservation](../../../lib/disclosure/receipts.ts) conditionally inserts the authorization. | Durability, autocommit and the shared revocation database are trusted. A failed reservation leaves no usable dispatch path. |
| `used` | The closure removes the original ticket from its identity set and compares time, URL, deployment and digest. | The model assumes authentic unused identity. A failed runtime comparison can still consume an identity. The abstraction tracks eligibility for dispatch, not the remaining set of tickets. |
| `live`, `attempted` | Conditional attempt insertion is the revocation cutoff. The transport checks expiry again immediately before opening the stream. | The model collapses both clocks and admission into predicates. An admitted request can expire before opening. Its record remains uncertain. |
| `sent` | [Transport](../../../lib/egress/transport.ts) passes immutable URL and body strings to the stream implementation. | Dispatch denotes invocation. It implies neither network delivery nor receipt of headers. Provider routing, wire encoding and recovery after interruption are outside the model. |

## Model controls

Run `python3 docs/evidence/mediation-review-2026-12-20/model_controls.py` from the repository root with Z3 available. The review coordinator ran these supplemental controls on macOS ARM64 with Z3 4.16.0. The independent reviewer's runtime tests are separate.

The original returned three reachable scopes and five unsatisfiable counterexample queries. Ten in-memory changes produced the expected differences without changing the source model or its queries.

| Deliberate change | Observed signal |
|---|---|
| Always refuse dispatch | All three reachability witnesses disappeared even though all five safety queries still returned unsatisfiable. |
| Ignore validity | Authorization soundness had a counterexample. |
| Assign the lower label to session data | Both authorization and classification had counterexamples. |
| Omit payload equality | Payload integrity had a counterexample. |
| Omit URL or deployment equality, independently | Each change produced a destination counterexample. |
| Omit freshness, reservation, identity or attempt admission, independently | Each change produced a refusal-safety counterexample. |

These controls show that the queries respond to the selected changes. A future refinement check must relate each concrete transition to an abstract step, including failed consumption, durable admission without transmission, concurrent contenders, revocation ordering and process restarts. Multiple attempts require explicit state for ticket ownership and consumption.
