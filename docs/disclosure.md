# Supervisor disclosure boundaries

The supervisor keeps project evidence in the operator's trust boundary. Captured facts and worker summaries have a `project-only` label. File and evidence references bind their origin and label into the digest. A reference identifies content and grants no permission to forward it. Treat the local database, request digests and MCP responses as sensitive. The client controls any onward sharing of MCP data.

## Authorization before transport

The [decision function](../lib/disclosure/kernel.ts) has no dependencies, clock or I/O. It takes an adapter-supplied release description and versioned operator policy. Missing fields, unknown revisions and unrecognized combinations deny release. These are the only permitted combinations.

| Origin | Classification | Purpose | Required authority |
|---|---|---|---|
| Worker session | `project-only` | Worker inference | Exact job fingerprint, configured HTTPS destination and requested model |
| Trusted status projection | `terminal-status` | Progress | Exact approved payload digest, configured HTTPS destination and requested model |

The [adapter](../lib/disclosure/policy.ts) checks that the status body exactly matches a canonical one-message request containing only a fixed terminal status. Even an approved digest of an arbitrary summary fails this check. The worker policy trusts Forge's scoped session construction and explicitly authorized gateway. It covers the session's input and tool exchanges, without establishing semantic confidentiality of their contents. In particular an operator must not configure an untrusted external host as the worker gateway.

An authorization decision permits one serialized request to reach the receipt writer. A digest alone establishes no permission. The [transport wrapper](../lib/providers/disclosure.ts) reserves a receipt before sending that same body. New confirmations use a separate insert, leaving the original reservation unchanged. This provides append-only behavior in the application. An operator with database write access could still modify records.

## Audit a step

- `forge-supervise --hull-d tasks.db --history PLAN STEP` returns the workflow revision, origin, label and evidence digest. The same SQLite transaction charges the context budget and saves the reference. Failed reads leave no record.
- `forge-supervise --hull-d tasks.db --receipts PLAN STEP` returns one row per inference POST, including probes, tool follow-ups and retries. The adapter checks the HTTPS destination and requested model before opening the stream. It records the operator's job fingerprint, purpose, exact serialized body SHA-256 digest and byte length, ordered message digests and optional tool schema digest. It does not record credentials, prompts, source bodies or answers in this table.

A reservation must succeed before transport. An HTTP status means the transport returned response headers. A missing confirmation remains `unconfirmed`, which can mean a response was lost. Never infer that a request was safe to replay. Receipts let an operator compare an independently retained candidate payload against the recorded digest. They cannot reconstruct content, prove which deployment served it, or establish that a remote service discarded it.

The scoped worker receives the operator-approved task, selected files and tool results at the configured gateway. Operators must exclude secrets from approved prompts and files. Host and model checks alone cannot prove gateway locality. The worker path does not automatically classify arbitrary text or detect every embedded secret. These receipts cover `forge-supervise --delegate`. Other standalone profiles retain their existing behavior.

## Synthetic disclosure test

Run `sh qualification/supervise.sh`. The [recording transport](../qualification/test_disclosure.ts.in) captures serialized JSON at the real Herding Sparks adapter's HTTP boundary. Both destinations are simulated. No live frontier service, real proprietary repository or real key participates. The fixture has one 32-byte ASCII source line, a synthetic project identifier, an excluded credential marker, and a mock worker response deliberately repeating the sensitive values.

| Marker in inference payload | Direct control | Assisted status-only request |
|---|---:|---:|
| Planted source bytes | 32 | 0 |
| Credential markers | 1 | 0 |
| Internal identifiers | 1 | 0 |
| Unauthorized requests reaching transport | 0 | 0 |

The direct control deliberately sends the synthetic source and a fake credential marker to an in-process recorder. The test asserts their presence there before checking exclusion. The scoped worker receives the selected source and excludes the credential file. The simulated external supervisor receives only a fixed task-status enum. The policy requires the exact approved body. It rejects a raw answer, extra messages, extra fields, invalid output limits, a changed endpoint and a changed model. The kernel tests also vary provenance, purpose and classification independently. A failed receipt write also prevents transport. No authorization headers are included in the disclosure counts. This experiment measures the planted markers for a status update only. It cannot establish that a frontier model can solve the same coding task from that update.

## Gates for a heterogeneous trial

The operator will provide a frontier endpoint, model, protected key-file location and spending ceiling separately. Preserve the same fixtures, acceptance oracle and matched task IDs. Predeclare permitted fields for each destination. Inspect serialized payloads at each boundary, count source bytes, credentials and identifiers separately, and include denied attempts and request coverage. Keep frontier credentials separate from worker credentials. A production trial also needs a provider-specific adapter, spend admission and a useful approved representation of task evidence. The offline status-only test grants no live frontier authority.

Independent verification is still gated on [Hull-VM disposable jobs](jobs-v1.md). The local Hull-VM source documents capability discovery and staging, with job execution, events, export and cleanup receipts pending. Forge does not run proposed code on the host as a substitute.

## Assurance limits

The transport test does not exercise a live frontier endpoint. It establishes neither complete mediation across all profiles nor semantic noninterference. A future restricted information-flow proof should quantify over pairs of confidential inputs with identical authorized projections, policy and public metadata. The proof must name every observable channel in scope, including body size, destination, attempts, errors, timing and side effects. The existing routing proof does not cover disclosure.
