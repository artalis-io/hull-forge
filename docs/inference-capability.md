# L2.1 · Hull inference capability contract, version 1

**Status.** Forge-side executable specification for Hull and broker implementers. This version authorizes one terminal-status projection per grant. It has no production endpoint. It introduces no network grant, provider key, agent tool or automatic delegation. [Level 1](disclosure.md) continues to govern the existing live profiles.

## Proposed Hull interface

The platform binds one opaque capability to a specific application instance and operation at launch. A broker-only profile must fail startup if Hull cannot enforce the restricted domain or authenticate both endpoints. The proposed application surface is deliberately small.

```ts
type Result = "denied" | "unused" | "unconfirmed" | "confirmed" | "unknown"

interface TerminalStatusCapability {
    release(): Promise<Result>
    inspect(): Promise<Result>
}
```

These methods take no application data. The binding holds the operation and grant references. Hull constructs the [wire request](../lib/inference/wire.ts) inside the trusted binding. Application code receives only the result enum. Possession of an identifier, a shared uid or a socket pathname is insufficient authority. No provider credentials or mutable policy enter the Forge process.

Hull 0.30.3 exposes [path-scoped Unix socket exchange](https://github.com/artalis-io/hull/blob/e102c1e85/docs/app_api_reference.md#unix-domain-socket-exchange-hullnetunix-socket). The exchange API alone supplies neither an authenticated application principal to the broker nor the restricted launch identity this contract requires. Keep raw sockets outside the Forge application interface. The initial binding candidate is a launcher-provisioned, non-transferable channel for a single verified process instance. Its implementation and enforcement require Hull qualification.

## Inputs by owner

| Owner | Trusted input or responsibility |
|---|---|
| Hull launcher and runtime | Authenticate the broker and associate the channel with an isolated workload principal. Refuse missing identity and close authority at workload teardown. Keep arbitrary egress and broker storage inaccessible. |
| Operator | Provision one immutable grant directly in the broker's policy store. Select the principal, job, trusted record source, destination and pinned deployment. Revoke through an independent administrative channel. |
| Trusted evidence source | Supply a final record bound to the exact principal and job. The source must have independent authority over the state transition. A caller-writable Forge database or a caller-provided digest cannot establish that fact. |
| Broker | Resolve all references, evaluate current policy, construct the projection, bind the exact provider request, hold the key and own the attempt ledger. Keep workflow orchestration, context management, ranking and evaluation in Forge. |

The broker issues unique 128-bit references encoded as 32 lowercase hexadecimal characters. References remain local. The [grant](../lib/inference/admission.ts) fixes revision 1, purpose `terminal-status`, grant and operation IDs, principal, source, job, destination and deployment IDs. A trusted registry pins each destination and deployment reference to an immutable target for the grant lifetime. Changed intent requires a new grant and operation. Never recycle an ID or retarget a grant. Version 1 limits each grant to one attempt and 64 output tokens. The validity interval is `[issuedAt, expiresAt)` in Unix milliseconds, at most ten minutes. These bounds are proposed pilot defaults.

## Wire format

One request and one correlated reply per authenticated exchange. Use canonical UTF-8 JSON with the exact field order below, no whitespace or trailing newline. All valid values are ASCII. Limit requests to 128 bytes and replies to 160 bytes before decoding. Reject malformed text, unknown revisions or fields, duplicate keys and invalid references. No user text, status, model, URL, classification, proof, credential or header is accepted from the application.

```json
{"v":1,"action":"release","grant":"dddddddddddddddddddddddddddddddd","operation":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"}
```

```json
{"v":1,"action":"release","grant":"dddddddddddddddddddddddddddddddd","operation":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","outcome":"unconfirmed"}
```

Only `release` and `inspect` are valid. A structurally invalid request is refused without disclosure. For a valid request the broker returns only the echoed action and references, revision and bounded outcome. Hull maps an absent, malformed or mismatched reply to local `unknown`. Treat it as a reason to inspect the same operation. Never retry a release automatically.

## Broker admission and recovery

The [reference transition](../lib/inference/admission.ts) models a single operation. Only the trusted broker may supply policy, current state, authenticated identity, trusted time and source evidence. The reference transition is pure. Running it twice on a stale state cannot provide single-use enforcement. The broker must serialize admission with revocation and persist the accepted state and exact receipt before invoking transport. A storage error prevents dispatch. The implementation must recheck expiry before sending and conservatively retain uncertainty after admission.

| Condition | Result | Permitted effect |
|---|---|---|
| Invalid identity, reference, policy or ledger binding | `denied` | None |
| Revoked or expired before first admission | `denied` | None |
| Inspect a valid unused grant | `unused` | None |
| Missing, nonterminal or mismatched trusted record on release | `denied` | None |
| First eligible release | `unconfirmed` | One broker-private proposal, subject to durable admission and payload authorization |
| Repeated release or inspection after admission | Recorded outcome | No new proposal, including after revocation or expiry |
| Response headers durably recorded | `confirmed` | No new proposal. This proves neither model completion nor task quality. |

The broker alone selects the content from `{"status":"completed"}`, `{"status":"failed"}` or `{"status":"cancelled"}`. Descriptions, job identifiers, reasoning and model-generated summaries are excluded. The provider envelope must contain one such user message with fixed settings and no tools. The broker must authorize the final serialized bytes and pinned target independently under the disclosure policy. A proposal is never a transport ticket.

Revocation is irreversible for this grant. Only an authenticated owner may reconcile an admitted operation. Retain the immutable operation binding and receipt through the recovery window. Deny missing ledger records on restart. Never treat a missing acknowledgement as evidence that nothing was sent.

## Information released

A terminal outcome can reveal a confidential condition. Even the choice to invoke an operation and the timing of that invocation are observable. Operators must explicitly approve the job and recipient and limit the frequency of disclosures across grants. A deterministic enum alone cannot establish noninterference. The [broker design](hull-inference-broker.md) sets a per-job limit and a shared source budget. An approval for one job grants no authority to pose additional questions.

## Conformance and remaining gates

Run `hull test .` for the six [contract tests](../tests/test_inference.ts) and `python3 qualification/architecture.py` for dependency checks. The contract modules have no I/O dependencies. The checks keep broker admission out of the Forge library's application paths. The tests use synthetic principals and records. They exercise policy bounds, projection, revocation, replay and response correlation without a live broker.

The [independent review](evidence/inference-contract-2026-12-20/README.md) passed for the offline specification. The [L2.2 broker core](hull-inference-broker.md) implements storage and admission with synthetic identity, key and record sources in qualification. Native credential custody and trustworthy record ingestion remain integration gates. L2.3 must supply the restricted Hull binding. L2.4 requires native evidence of application identity, denied external communication and independently observed broker dispatch. Until then no new profile is qualified. Timing, invocation selection, observation of job outcomes and other side channels remain outside this projection claim. Native guest isolation is a separate L2.5 dependency.
