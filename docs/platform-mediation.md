# Level 2 platform mediation · design draft

The [independent review](evidence/mediation-review-2026-12-20/README.md) conditionally passed the Level 1 application contract. This proposal starts a separate qualification effort. No platform enforcement or external trial is enabled.

## Proposed invariant

For the isolated profile, only the trusted broker can initiate external inference. A broker dispatch requires an authenticated principal, a current operator grant, a permitted projection, a specific destination and deployment, the exact authorized bytes and a durable attempt record. Forge, tools and guests receive no provider credential or external network capability. Unsupported enforcement prevents startup. There is no direct provider fallback.

The first profile assumes a trusted operator, OS and isolation runtime, broker, policy store, clock and deployment-binding gateway. Treat model responses, repository content, tools and job output as untrusted. A compromised coordinator must lack direct network authority. Its ability to request a permitted release is limited by the broker policy. Source-capable worker grants still permit intentional disclosure to the approved worker. The initial external projection is a fixed terminal status derived from trusted job state. Timing, traffic volume, downstream forwarding, malicious administrators and semantic noninterference remain separate claims.

## Ownership and boundary

| Owner | Proposed responsibility | Acceptance evidence |
|---|---|---|
| Forge | Call release or inspect through an assigned Hull capability. Treat an unknown outcome as unresolved. | All eight profiles run with no direct provider grant or key. |
| Hull | Enforce the coordinator's capability set and bind its local broker channel to a runtime identity. Keep broker credentials and policy storage inaccessible to applications. | Native profile reports enforced restrictions and refuses startup when the required isolation is unavailable. |
| Broker | Own operator policy, disclosure decisions, credential access, discovery, serialization, attempt ledger, revocation and transport. | An independent recorder agrees with every admitted body and target. Denial or failure before admission produces zero sends. |
| Hull-VM | Run offline disposable jobs with private inputs, bounded outputs and no broker access. | Signed native guest jobs on Linux x86-64 and ARM64 enforce the [job contract](jobs-v1.md). |
| Gateway | Bind the approved deployment to the actual request and report the serving identity. | Require an enforceable binding before qualification. Catalog metadata alone is insufficient. |

## Proposed transaction

1. A trusted operator provisions a bounded grant directly to the broker. Bind the caller, scope, permitted operation, evidence source, destination, deployment, expiry and resource limits. A caller-supplied label cannot create authority.
2. In v1, Hull supplies exactly the grant and operation references with the selected action and wire revision. The broker obtains the four [identity bindings](hull-inference-broker.md) from trusted platform state. Workflow identifiers, evidence, prompts, credentials, classification, destinations and headers are absent from the request.
3. The broker resolves the authorized evidence and constructs the permitted representation. For an external status update, read the status from a trusted source. If that source is unavailable, refuse. Keep the payload-bound ticket private to the broker. A Forge receipt or JavaScript object is never a cross-process capability.
4. Reserve the authorization and conditionally insert an attempt in the broker's shared ledger. Serialize revocation and admission against the same policy revision. Check expiry immediately before dispatch. Treat an admitted attempt as possibly transmitted until confirmed.
5. Return a correlated outcome enum to the Hull binding. Receipt IDs remain broker-private. Inspect after a lost acknowledgement. A repeated v1 release can reconcile an existing admission, never authorize a second attempt for that source and job. Richer requests, model answers and retry policies are outside v1.

Version 1 uses pinned registry entries. Any future discovery traffic also belongs to the broker. Constrain and account for credentialed metadata requests separately from inference. A broker outage, unavailable identity, uncertain policy state or missing durable storage blocks new dispatches.

## Qualification sequence

- **F1–F2.** Retain the single-attempt model and [model controls](evidence/mediation-review-2026-12-20/correspondence.md). Extend the abstract state with ticket identity, irreversible consumption and an admitted but unresolved state before claiming replay correspondence.
- **F3.** Compare synthetic runtime traces with model transitions, including failed consumption, competing redemption, revocation ordering and restart. Require explicit mapping for every transition and rejection of an inconsistent trace.
- **F4.** Use a controlled native test receiver, independent receipt reader and interruption tests around each durable transition. Require byte and target agreement, zero sends before admission, and no inferred delivery from a missing response.
- **F5.** Qualify a Hull profile limited to the broker channel. Demonstrate permitted broker traffic and platform refusal of direct external communication from the coordinator and tools. Require native evidence independent of Forge logs.
- **F6.** Repeat with signed native guests, no guest broker channel and offline verification. Require terminal and cleanup evidence on both Linux architectures.
- **F7.** Define the observation model, then compare paired confidential states with identical authorized projections. Treat size, attempts, timing and error channels explicitly before any restricted noninterference claim.

## First integration decision

The [L2.1 contract](inference-capability.md) narrows the initial operation to a broker-constructed terminal status. The platform binding owns both references. The application cannot provide release content. All other projections and arbitrary task requests are deferred.

Establish whether Hull can enforce a broker-only local channel with an identity distinct from untrusted applications under the intended deployment account. Resolve this before selecting the IPC transport. Keep the protocol and authorization semantics independent of the platform binding. The first demonstration should use a synthetic status-only operation and a local recording receiver.

At the reviewed [Hull-VM snapshot](https://github.com/artalis-io/hull-vm/blob/de4fc8e/docs/jobs.md), the process backend supports admission, recovery, cancellation and cleanup. Native guest job mode, separate stream events and artifact export remain pending there. Process-backend results do not qualify guest isolation. The existing jobs v1 single-operator assumption cannot establish same-user application isolation.
