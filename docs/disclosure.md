# Inference disclosure boundaries

The supervisor keeps project evidence in the operator's trust boundary. Captured facts and worker summaries have a `project-only` label. File and evidence references bind their origin and label into the digest. A reference identifies content and grants no permission to forward it. Treat the local database, request digests and MCP responses as sensitive. The client controls any onward sharing of MCP data.

## Authorization before transport

The [decision function](../lib/disclosure/kernel.ts) has no dependencies, clock or I/O. It takes an adapter-supplied release description and versioned operator policy. Missing fields, unknown revisions and unrecognized combinations deny release. These are the only permitted combinations.

| Origin | Classification | Purpose | Required authority |
|---|---|---|---|
| Operator session | `project-only` | Session inference | Explicit CLI host and model, process session fingerprint |
| Worker session | `project-only` | Worker inference | Exact job fingerprint, configured HTTPS destination and requested model |
| Trusted status projection | `terminal-status` | Progress | Exact approved payload digest, configured HTTPS destination and requested model |

The [adapter](../lib/disclosure/policy.ts) checks that the status body exactly matches a canonical one-message request containing only a fixed terminal status. Even an approved digest of an arbitrary summary fails this check. The worker policy trusts Forge's scoped session construction and explicitly authorized gateway. It covers the session's input and tool exchanges, without establishing semantic confidentiality of their contents. In particular an operator must not configure an untrusted external host as the worker gateway.

## Level 1 · Forge mediation

The Level 1 invariant covers inference POSTs from supported Forge entries under trusted application composition. The proposed endpoint, deployment ID and exact serialized body must satisfy the current policy before each transport attempt. An explicit invocation grants the chosen gateway access to the entire selected session, including history, tool results and later steering. Use only a gateway trusted for that data. Automatic review delegation stays disabled.

1. [Preparation](../lib/providers/herding.ts) serializes the request once. The adapter has no credential, authorization issuer or default network implementation. Discovery permits only bodyless GETs to the configured HTTPS host at `/v1/models` and `/v1/hs/key`. They carry a credential and are outside the inference receipt count.
2. [Profile composition](../lib/egress/profiles.ts) binds operator choices or a scoped job to the [authority](../lib/disclosure/authority.ts). The target must match the requested ID. A different advertised deployment, routed model or missing discovery result fails closed. When the catalog omits `hs_serves`, the catalog model ID serves as the deployment ID. The gateway must enforce that mapping for the lifetime of the request. Forge cannot independently attest the physical deployment.
3. The authority binds an immutable proposal to a fresh object identity. A copied ticket or serialized receipt cannot be consumed. The ticket records a random authorization ID, policy revision, exact URL, deployment, body digest, purpose, provenance digest and expiry. The provenance digest covers origin, classification, grant fingerprint and body digest. It identifies the session and request, without reconstructing the derivation of individual tokens.
4. The [transport](../lib/egress/transport.ts) reserves a receipt, consumes the ticket exactly once, checks the recorded destination and payload, atomically admits the attempt against database revocations and checks time again before invoking the native stream. It builds fixed headers including the operator credential. Each retry, probe, compaction, nested review or continuation needs a fresh authorization. Derived session contents retain `project-only` throughout. The only lower-class release is a separately constructed, exact terminal-status projection in the offline experiment.

## Revocation and recovery

All live profiles now require a writable SQLite database for inference metadata, including profiles that keep conversation history in memory. Use `--hull-d FILE` before application arguments to select a private, persistent database. Otherwise Hull selects its default database. Protect the file and sidecars. Keep the same database for all invocations governed by the same revocations.

Run `forge-supervise --hull-d FILE --revoke HOST MODEL` to revoke revision 1 for that destination in that database. The command is local, idempotent and needs no gateway key. The current CLI has no undo. The transition that inserts an attempt is the cutoff for revocation. A revocation committed before this transition prevents dispatch, including retries. An admitted attempt may already be in flight. Revocation cannot retract it, stop discovery GETs or affect a different database. Authorizations expire after at most five seconds. The session grant expires ten minutes after construction. Start a fresh invocation to renew operator intent.

| Receipt status | Interpretation |
|---|---|
| `reserved` | Authorization persisted, no attempt admitted |
| `unconfirmed` | An attempt was admitted and transmission is possible. Historical receipts without confirmation also use this state. |
| HTTP status | Response headers arrived. Stream completion and task acceptance are separate. |

The reservation, attempt and response are separate inserts. A failed reservation or attempt prevents transmission. A failed confirmation closes the stream and leaves an uncertain attempt. Never infer replay safety from missing headers. These records are append-only under trusted application code. A database writer could modify them.

## Audit a step

- `forge-supervise --hull-d tasks.db --history PLAN STEP` returns the workflow revision, origin, label and evidence digest. The same SQLite transaction charges the context budget and saves the reference. Failed reads leave no record.
- `forge-supervise --hull-d tasks.db --receipts PLAN STEP` returns one row per inference POST, including probes, tool follow-ups and retries. The adapter checks the HTTPS destination and requested model before opening the stream. It records the operator's job fingerprint, purpose, exact serialized body SHA-256 digest and byte length, ordered message digests and optional tool schema digest. It does not record credentials, prompts, source bodies or answers in this table.

For standalone profiles, inspect `forge_disclosures_v1` with its attempt and response tables joined by `seq`. The reserved flow names are `@conversation`, `@project`, `@worker` and `@diagnostic`. Request digests allow comparison against a separately retained payload. They do not prove remote deletion or detect secrets in arbitrary operator inputs.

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

## Release checks and trusted premises

| Check | Evidence and scope |
|---|---|
| M1 · `python3 qualification/architecture.py` | Static import dialect and runtime module allowlist across library and staged entries. Only the transport may import the native HTTP value. Provider dependencies exclude authorization. Unknown runtime modules require review. |
| M2–M3 · `sh qualification/supervise.sh` | Single-use identity, changed payload, origin and destination, expiration, storage failures, interrupted attempts, revocation between reservation and attempt, retry IDs and separate confirmations. |
| M4 · `python3 qualification/mediation.py` | Builds seven real entry templates with no host grant and a SQLite recorder replacing native I/O. Checks synthetic request bytes against receipts, then repeats with a revoked target and requires zero inference POSTs. Covers chat, saved chat, project, saved project, delegation, supervision and review diagnostics. Evaluation drivers use those same entries. |
| M4 · `sh qualification/terminal.sh` | Optional TUI build, simulated steering, follow-up, cancellation and revocation during a response. Requires the Hull TUI feature. |
| M5 · `sh qualification/prove-disclosure.sh` | Z3 checks three reachable scopes and five counterexample queries in the [abstract transition model](../qualification/disclosure.smt2). Native tests compare all 81 combinations of scope, origin, purpose and three labels including an unknown label. |

The model checks authorization soundness, classification monotonicity, payload integrity, destination integrity and refusal safety for one attempt. It assumes correct origin assignment, an independently constructed canonical status, digest equality identifying exact bytes, fresh object identity, reliable clocks, atomic durable SQLite admission, and faithful transport of the authorized request. The model abstracts syntax validation and time checks as predicates. It does not prove equivalence of TypeScript, SQLite, the gateway or the runtime to the model. The static checks assume trusted source, build tooling and supported import forms. Marker tests exercise representative inputs at the boundary. They do not prove semantic confidentiality.

### Local qualification · 2026-12-20

On macOS ARM64 with Hull 0.30.3 and Z3 4.16.0, the offline regression run passed 132 native tests and dependency checks across 87 modules. The synthetic profile matrix exercised both allowed and revoked requests. A simulated HTTP 429 produced two byte-identical requests with separate authorization IDs when permission remained valid. Revoking the destination during the first response left only one recorded POST. The recorder saw no provider error text in the retry. This run used no live inference service. The optional terminal check ran locally with the TUI feature installed.

## Level 2 · Platform mediation remains pending

Hull and Hull-VM must enforce isolation of workers and tools and confine network access to an approved egress boundary. Level 1 assumes trusted modules, a trusted operator database and a gateway honoring the configured destination. It excludes arbitrary host programs, downstream MCP clients, malicious runtime code, transport internals, timing and other side channels. No general confidentiality qualification, formal noninterference claim or live frontier result follows from these checks.
