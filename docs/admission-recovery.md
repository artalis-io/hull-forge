# Proposed native admission and recovery protocol

For review alongside [Hull execution identity](hull-execution-identity.md). The [L2.2 core](hull-inference-broker.md) is the offline baseline. This document proposes stronger lifecycle, queue and accounting requirements before native integration.

## Contract

The unit of admission is one transmission attempt. At most one broker handoff is allowed for the bound operation and for a given terminal source/job, including across grants or destinations. One handoff may result in zero, one or an unknown number of remote effects. Exactly-once remote execution is outside the contract. Disable implicit provider retries, redirects, route changes and transport fallback. If an adapter cannot enforce those conditions, it is ineligible.

Define an immutable binding `B` containing OS principal, application, artifact, instance, issuing authority, capability, policy revision, operation, service audience, channel generation, source/job, projection version, target/deployment, validity interval and quota references. Capture these from trusted registration and runtime state. No application request changes any field. Carry only the [v1 references and action](inference-capability.md) on the wire.

Let `K` be the immutable operation key, `J` the trusted source/job pair, `P` the exact serialized projection and `D` its pinned destination and deployment. For every applicable budget `b`, let `cost(b,P)` be the predeclared charge and `used(b)` the sum of durably admitted charges. V1 charges one attempt against a lifetime source allowance and caps output at 64 tokens. Additional byte, time-window or spend budgets require explicit implementation before they can be claimed.

## Transition rules

| Transition | Required guard | Durable result and permitted effect |
|---|---|---|
| Provision | Authenticated issuer, permitted grant, fresh references and pinned target | Insert immutable binding and initial state once. Refuse replacement or missing state during recovery. |
| Queue | Authenticated live channel and exact binding | Queue only bounded operation references. No key, ticket, payload authority or capacity is assigned by waiting. Inspection never queues a send. |
| Prepare | Current policy, verified terminal evidence, identity match and permitted frequency | Resolve trusted evidence again at dequeue. Construct the exact projection and reserve a receipt binding B, digest and length of P, D, policy and reason. A reservation alone cannot send. |
| Admit | All guards below hold at the serialized decision | Atomically claim K and J, transition the reservation to admitted, record the ticket ID and debit every applicable budget. An unsuccessful commit confers no dispatch right. |
| Handoff | Original process holds the unique, unconsumed dispatch right for that committed attempt. Deadline and channel still valid. Bytes and target unchanged. | Consume the right once, immediately before the sole native transport invocation. No right can be reconstructed from a receipt. |
| Confirm | Authentic response headers correlate to that attempt | Append the response record once. A 429 or 500 is still confirmed disclosure. Completion and engineering acceptance are separate. |
| Reconcile | Authenticated surviving owner or separately authorized auditor | Return recorded outcome only. A restarted application has a different instance and receives no old capability. |
| Invalidate | Expiry, revocation, termination, channel loss, policy replacement or failed trusted liveness | Fence pending work. Deny new admission. Preserve spent charges, in-flight uncertainty and existing confirmations. |

The admission predicate must hold at the transaction's serialization point:

```text
eligible = verified(B, channel) AND live(instance, generation)
        AND authority_active(B) AND issuedAt <= now < expiresAt
        AND projection_allowed(B, evidence, P, D)
        AND K absent from attempts AND J absent from attempts
        AND for every b, used(b) + cost(b,P) <= limit(b)
```

Coordinate the trusted lifecycle fence with the broker's admission owner. Queue and admission are separate. Recheck after every wait, including lock acquisition. An invalidation ordered before admission wins. A committed attempt is charged even if a later invalidation prevents handoff. Require a final serialized handoff gate against the same generation. If termination or revocation is observed before that gate, suppress transmission. Once the handoff wins, later invalidation cannot retract a disclosure. Do not equate time of process death with time the broker learned of it. Demonstrate platform ordering or refuse the profile.

The offline broker serializes its conditional SQLite insert against revocation and quota. Its synthetic peer callbacks and clock checks do not prove the native lifecycle ordering above. A wall clock that regresses, lost trusted control channel, or unknown ledger generation must prevent new admission until reconciled.

## Recovery semantics

| Interruption point | Durable interpretation | Recovery action |
|---|---|---|
| Before reservation or in queue | No committed attempt | Drop volatile work. Require a new explicit request and full validation. |
| After reservation, before admission | Reserved only | Retain audit history. Never resume the old ticket. Reconcile against attempts before allowing a fresh request. |
| Commit acknowledgement lost | Admission unknown | Reopen authoritative storage and query K and J. Fence while storage is unavailable or inconsistent. |
| After admission, before handoff | Charged, possibly unsent | Report unconfirmed. Never dispatch during recovery. |
| During send, after provider receipt or after headers before confirmation | Charged, possibly delivered | Report unconfirmed. Preserve event history. No replay, refund or assumed success. |
| Confirmation durable, client acknowledgement lost | Confirmed | Return the prior correlated outcome on authorized inspection. No new send. |
| Broker restart, application restart or stale backup | Old channel and tickets unusable | Require a fresh platform binding. Recover committed rows before serving. Refuse stale or missing storage. No automatic regrant. |

Reserved, admitted without confirmation and confirmed remain distinct audit states. Unknown describes what a client can establish when reconciliation is unavailable. It is never a new spending entitlement.

## Disclosure accounting

For every decision retain a bounded reason code and trusted references. For admitted requests bind the ordered content origins, projection version, body digest and byte size, exact target, charge vector, parent operation, attempt ID, policy and identity references. Record confirmation and later completion separately. Do not put keys, raw prompts, raw errors, tool results or proprietary identifiers in routine logs. Treat even digests and timing as sensitive. Audit access and retention need operator policy.

| Data or event | V1 broker rule | Evidence required for any later scope |
|---|---|---|
| Terminal status | One trusted final enum, one attempt per source/job, shared source allowance | Include explicit recipient, observation purpose, time window and aggregate budget. Count uncertain attempts. |
| Tool results, worker findings, compacted history | Refuse arbitrary text. No external forwarding. | Independently sourced lineage, permitted projection and effective classification for every contributing result. A digest alone gives no classification. |
| Provider errors and diagnostics | Retain bounded local categories. No error text in inference. | Any approved error projection needs separate authorization and accounting. |
| Retry, probe, redirection or fallback | No implicit retry, provider probe, redirected target or fallback in v1. A duplicate reconciles only. | Each permitted inference attempt needs its own fresh decision, charge, ticket and receipt linked to its parent. Record blocked requests separately. |
| Credentialed discovery | V1 uses pinned registry entries. | If enabled later, independently account for the operation, credential scope and approved metadata destination without recording the credential. |
| Local and remote providers | Same binding, authorization, admission and accounting path. | Compare matched decisions across target classes. An explicit recipient policy may differ. Locality alone never grants release. |

Level 1's broader session receipts cannot be retroactively treated as this source-level accounting. Status, request timing, frequency and omission can reveal conditions. No semantic confidentiality guarantee follows.

## Executable design check

Run `python3 qualification/admission_recovery.py`. The finite model explores two operation slots competing for one source, shared or distinct jobs, capacities one and two, interruption of either slot and simultaneous restart. Each slot has a single ordered handoff gate. Invalidation collapses four causes to an irreversible flag. The send counter is an observation used for checking, unavailable to recovery. The model tracks whether a charge exists and abstracts away individual reservation rows.

Required invariants include spend within capacity, uniqueness per job, at most one handoff per slot, no handoff without admission, no new charge or handoff after invalidation, and idempotent recovery preserving charges. Witnesses require both successful confirmations and uncertain outcomes with zero and one send. One model step represents an atomic operation. The model assumes correct binding, projection, target and storage. It does not verify the runtime, process-death detection, SQLite implementation, physical transport or unbounded concurrency.
