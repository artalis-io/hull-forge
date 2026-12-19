# Threat model and authorization review

## Scope and trust

Protect source and generated artifacts, provider credentials, session contents, budget, operator identity, runner privileges and workspace isolation. Assume an authenticated single operator initially. Host administrators, Hull runtime, installation, reviewed Forge bundle and configured VM isolation service are trusted. A compromised host or malicious privileged administrator is outside this profile. Network peers are trusted only for their declared service and permitted data. Model replies, user-uploaded data, repository instructions, tool output, guest state, imported traces and extension suggestions are untrusted.

The host holds policy, session authority and gateway credentials. Only the provider adapter may send approved model input. The runner receives a bounded workspace request. The guest receives selected source and job data. The browser receives a sanitized projection. A model-generated claim of permission has no standing.

## Required decision path

1. **Intent.** Record the model proposal and provider call ID as untrusted data. Apply byte, nesting, operation-count and time bounds before processing. Reject incomplete, duplicate, disabled and unknown calls.
2. **Invocation.** A registered planner resolves the exact operation, target identity, before-state digest, workspace generation, argv or change preview, data destination and limits. Derive a stable operation ID independent of model text. No raw implementation function is exposed.
3. **Authorization.** Check the intersection of manifest, operator policy, principal ownership, session scope, backend constraints, remaining budget and valid grant. Deny by default. A challenge includes ID, actor, session, branch, workspace generation, backend, tool version, canonical plan digest, readable consequences, resource ceiling, expiry and permitted scope. Display trusted labels separately from quoted untrusted text.
4. **Grant.** Only an authenticated operator command may approve. Bind a one-use grant to the operation, or an expiring session grant to a narrowly defined action, root, backend and maximum cumulative budget. Recheck policy and target immediately before use. Reject stale, altered, revoked or replayed approvals. Revoke on branch, workspace generation or relevant policy change. No unattended implicit consent.
5. **Execution.** Atomically reserve budget, consume applicable authority and journal the start before calling the selected adapter. A refused, unavailable or unqualified isolated backend fails closed. Never retry by changing backend. Apply the same gate to context reads, shortcuts, transfers and extension proposals. Provider egress separately requires a configured origin and data-release policy on every request.
6. **Observation.** Bound and sanitize output. Record decision, actor, policy revision, plan digest, timestamps, backend ID, outcome, resource use and result digest. Keep raw secrets out of all events. Unknown outcomes stay unresolved. No replay path possesses execution ports.

## Risks and required controls

| Scenario | Control and verification |
|---|---|
| Repository text asks for more access, tool output impersonates an approval | Treat as data, isolate trusted UI controls, test an adversarial transcript across all interfaces |
| File changed after review or export escapes destination | Restrict root and file kinds, verify expected revision and destination, reject unsafe links, reject ambiguous archives, cap expanded size. Disable writes if guarantees are unavailable |
| Credential copied to model, guest, child process or diagnostics | No inherited environment or credential files in workspace. Explicit import allowlist, isolated secret source, endpoint binding, no cross-origin redirect, canary checks before enabling each backend |
| Unplanned remote inference or network egress | Default closed guest network. Require separate approval for data class and destination before sending source, summaries or tool output. No automatic route escalation |
| Resource exhaustion or stalled clients | Bound token, byte, queue, retry, concurrency, wall time, CPU, memory and storage budgets where applicable. Reject unenforceable requests. Exercise cancellation and cleanup |
| Browser or terminal content changes presentation or invokes actions | Escape markup, strip unsafe controls including OSC, restrict links, default clipboard off. Loopback web binding, authentication, origin and CSRF checks, restrictive content policy, session ownership on every cursor and mutation |
| Plugin bypass or trace import | No external executable code in app realm. Validate declarative changes before planning. Imported records are inert, never grants |
| Crash after side effect or duplicated request | Unique command ID, journaled start, fenced writer, reconcile by operation ID. Prove no automatic second invocation |

SQLite events provide application-level auditability. A host owner can alter the database. Protect local state with operator-only access, define retention and explicit redacted export before deployment. An append-only application policy alone provides no tamper evidence. Multi-user service, executable plugins, unrestricted host commands and ambient project trust are excluded pending separate design review.
