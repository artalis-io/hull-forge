# Hull inference broker · L2.2 design and acceptance contract

This reusable service consumes the [v1 operation contract](inference-capability.md). The first client is Forge. Only the broker owns disclosure policy, trusted record resolution, the credential port, transport and durable attempt accounting. There is no agent, model selector, prompt generator, summarizer or evaluation loop in the service.

## Acceptance gates before deployment

| Property | Required observation |
|---|---|
| Identity authenticity | Only the trusted Hull channel supplies the peer tuple. Missing identity stops release. No identity fields in the request. |
| Instance isolation | A second application under the same uid and a new instance of the same application both fail to use the original grant. |
| Grant integrity | Operator provisioning fixes scope and destination. Client methods cannot issue, edit or renew grants. |
| Revocation | A committed revocation before atomic admission stops dispatch. Later revocation preserves an admitted operation for reconciliation. |
| Credential isolation | Only a separate broker domain can resolve the provider key. Replies, audit records and application inputs contain no key. |
| Projection integrity | Only an independently authenticated source can finalize job status. The exact outbound body contains a canonical terminal enum with fixed settings. |
| Replay safety | Duplicate and concurrent releases result in at most one attempt. Reissuing a grant cannot repeat the same job disclosure. |
| Failure isolation | Missing identity, unavailable policy, failed admission or unavailable credential produces zero sends. No direct or fallback route. |
| Lifecycle reconciliation | Broker restart retains revocations and unresolved attempts. Application restart requires fresh explicit authority. Uncertain delivery never causes replay. |

## Upstream request to Hull · execution identity

The launcher should admit the application and supply a private, non-transferable channel for one execution. The broker consumes a trusted channel binding on each exchange. The four fields have different owners and lifetimes.

| Identity | Source and required semantics |
|---|---|
| OS principal | Platform account in its security domain, distinct from the admitted application |
| Application | Hull admission identity pinned to the approved application and policy, stable across eligible launches |
| Instance | Fresh Hull execution identity on every launch, never recycled. This is v1's opaque workload principal. |
| Capability | The specific broker grant assigned by Hull to this instance. Hull installs the grant and operation references, keeping the channel scoped to that grant. |

Represent each field at this boundary by a platform-managed opaque reference. Do not derive identity from the request, environment, filesystem path, process name, uid alone or application-chosen values. Hull must authenticate the broker back to the client, prevent handle transfer and invalidate the channel on teardown. Fail startup if the platform cannot enforce a broker-only execution domain. Reconnecting an existing instance requires fresh platform validation. A new process cannot reclaim the previous instance identity. Broker administration and trusted terminal record ingestion require separate restricted channels.

Hull 0.30.3's local socket exchange is a transport primitive. A native binding must supply the above assurances before activation. Test two applications under the same account, concurrent instances of one application, restart, teardown, revocation and unavailable platform identity. Require native evidence independent of broker logs. No new application authentication scheme belongs in the broker.

## What a status releases

A terminal status can disclose whether a confidential predicate held. An observer can also learn that a job existed, when it finished and how often the operation was invoked. Even constant-length encodings would leave timing and request selection observable. Explicit approval must cover the particular operation, independently identified job, source, application instance, recipient, time range and permissible frequency. Approving a field name alone is insufficient.

The pilot permits one terminal-status attempt for a trusted source and job across grants, instances and destinations. Count uncertain attempts as spent. Repeated inspection is local. A new job requires a distinct trusted source record and operator approval. Apply a shared source release budget across jobs to limit adaptive requests. Never accept caller-selected predicates, model-generated redactions or text as proof of classification. No semantic confidentiality or noninterference claim follows from these controls.

## Implementation boundary

The [broker core](../broker/service.ts) has no Forge workflow, session, routing, tool or model inference dependency for policy decisions. Its native fixture is built separately from the Forge entries. It reuses the [v1 contract](../lib/inference/admission.ts) and the existing [authorized transport](../lib/egress/transport.ts). The transport constructs fixed headers, checks the exact canonical body and consumes an ephemeral ticket. The broker closes the response after headers and returns only a correlated acknowledgement. Even a confirmed response is no assurance that useful inference completed.

- The [registry](../broker/registry.ts) has separate administrative and record-ingestion functions. Initialize a new store explicitly. The wire handler has no provisioning command. The source allowance is a positive, operator-assigned lifetime count in that store. There is no automatic replenishment. The operator must keep the same source identity and ledger across applications and restarts. The source must maintain stable, unique job references.
- The [ledger](../broker/ledger.ts) reads the immutable grant and pre-registered deployment, then selects the final record for the bound source and job. The terminal record must match the instance principal. The broker accepts only a final status and constructs the canonical one-message request itself. An untrusted application must never control this store, its source-adapter credentials or its backups.
- The [service](../broker/service.ts) accepts at most 128 ASCII bytes. It checks the platform peer at binding, on each request and immediately before admission. A separate credential store resolves the pinned target inside the broker domain. The binding must authenticate both sides before supplying a channel. These ports are trusted interfaces and need native implementations.
- Each reservation stores the authorization and exact body digest under a unique ticket ID. One conditional SQLite insert both checks revocation and charges the lifetime allowance. Unique constraints cover each grant and each source/job pair. This write is the admission cutoff. A revoke committed earlier prevents dispatch. A later revoke cannot undo that admission. Response headers produce a separate confirmation. Missing storage or ambiguous state yields no affirmative reply. A failed transfer after admission leaves a spent, unconfirmed attempt. An authenticated original instance may inspect it. A restarted application cannot adopt the old identity.
- Grant and target registration are insert-only through the service's administration functions. A new broker process opens the same private durable SQLite store. It must never recreate missing state or restore an older ledger as new authority. Backup rollback, power-loss durability, physical deployment enforcement and malicious database writers remain outside the offline evidence.

## Offline qualification · 20 December 2026

Run `sh qualification/broker.sh` from the repository root. The [test-only entry](../qualification/broker/fixture.ts.in) supplies synthetic identity, records, credentials and a recording sink with an empty host grant. Its administration commands and synthetic identity selectors are test fixtures and must never be exposed to a client. There is no production listener or live provider in this build.

The [driver](../qualification/broker/check.py) runs separate Hull processes against temporary databases. On macOS ARM64 with Hull 0.30.3, eight concurrent deliveries of a single operation produced one recorded POST. The receiver matched the body digest and fixed status message. Caller identity changes, channel teardown between reservation and admission, expired or changed grants, missing records, target replacement and missing credentials blocked transmission. A second grant for the same job could not consume remaining capacity. Two distinct jobs contending for the last source allowance produced one attempt. Lost headers and failed confirmation remained uncertain after restart. A missing ledger did not start a fallback.

These checks exercise broker behavior given synthetic trusted inputs. They cannot establish native channel authentication, OS-enforced credential isolation, actual upstream provenance or blocked external communication. L2.3 and L2.4 require separate native evidence. Live frontier work remains deferred.

**Accepted scope.** The offline core demonstrated at-most-once transmission attempts for a given source and job under the trusted shared-ledger assumptions. Exactly-once remote execution remains unproven. An uncertain attempt consumes capacity even if no provider ran it. The fixture covers the terminal-status projection only. Neither external inference nor general confidentiality is qualified.
