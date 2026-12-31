# P3 disposable jobs · Forge decisions

**Decision · 27 December 2026.** Hull-VM is the primary development execution backend. Implement the Forge adapter behind [DevelopmentJobs](../lib/verification/development.ts) using existing Hull capabilities. No new native development broker is required in Hull. If a VM requirement cannot be met, report the blocker and preserve the proposal. Never run the workload on the host as a fallback.

Forge acknowledged [`hull-vm-jobs/1` at e0378d0](https://github.com/artalis-io/hull-vm/blob/e0378d0bd12578a1a1adc0b9ded3d76b95d99d4d/docs/jobs.md) on 26 December. The runner implements guest jobs. Its [qualification record](https://github.com/artalis-io/hull-vm/blob/b98b9b1/docs/forge-contract.md) tracks outstanding assurance work separately from Forge consumer conformance. Check the newer image-pin behavior before targeting a newer runner revision.

## Forge integration gates

- Use [HTTP streaming over an authorized Unix socket](hull-vm-integration.md). Check HTTP framing, deadlines, the 64 KiB JSON body ceiling and bounded binary reads. Refuse an export that cannot be retrieved and validated within the transport limits.
- Require a VM-backed runner, approved image digest, supported program and host enforcement of mandatory limits before importing data. The initial `hull-build-test-v1` profile permits only `hull test .` and `hull build .`. General C builds require another profile.
- Authorize the complete build input separately from the inference selection. Materialize only approved files and overlay changes in private staging. Bind the input manifest, recipe, limits and overlay to the operation. Refuse stale inputs. Preserve the checkout and index.
- Test A1–A5. Distinguish excessive limits from unenforceable limits. Reconcile a lost staging reply and detect a cleaned-up input after restart. Keep per-stream cursors, handle gaps and require a terminal result. Validate each declared export independently of exit status.
- Treat guest output as untrusted. Release only explicitly authorized, bounded diagnostics to a repair turn. Bind each repair to a fresh approved revision and recheck it independently before crediting acceptance.

## Acceptance workflow

1. Compare the advertised image digest with the approved installation pin. Check supported programs, limits and enforcement. Refuse missing mandatory limits before staging a synthetic Hull app. Forge supplies no gateway credentials, host mounts or network grants.
2. Run `hull test .` offline. Consume stdout and stderr by event sequence and per-stream byte offset. Require a terminal receipt. A disconnected stream leaves the outcome unresolved.
3. Run `hull build .` as a separate job on a private copy of the same immutable input. Retrieve only the declared `app` artifact. Check its length and digest. Do not execute it on the host.
4. Delete both jobs, verify cleanup receipts and check that quotas were reclaimed. Require native KVM evidence on Linux x86-64 and ARM64. Qualify macOS separately.

## Ownership and limits

Hull-VM owns the protocol, reference client, image policy, validation, admission, recovery and delegation enforcement. Forge owns its adapter, approvals and workflow policy. Version 1 assumes a single trusted operator account with no untrusted applications sharing its uid. Persistent workspaces, leases, snapshots and same-uid application isolation are deferred to v2. Coordinate launcher support with Hull.

| Resource | Runner defaults and ceilings |
|---|---|
| Active jobs | One per user, one VM per job |
| Exports | Up to 16 files, 64 MiB total |
| Output | 1 MiB per stream |
| Wall time | 10 minutes, maximum one hour |
| Disk | 1,024 MiB including the private input copy, maximum 4,096 MiB |
| Guest memory and vCPUs | Build guest configuration within host caps |
| Retention | One hour for terminal jobs, operation records for 24 hours after cleanup |

## Recovery rules

Every request carries `Hull-VM-Protocol: hull-vm-jobs/1`. A body repeats the matching protocol identifier. Bind mutation IDs to the caller uid, verb, object and canonical request digest. Reuse with changed intent is a conflict. Persist intent before effects. Resolve lost acknowledgements by operation ID before any new action. Never automatically relaunch a job. An unconfirmed VM exit leaves the slot fenced and the outcome unknown.

Process-backend tests and Forge mocks do not qualify isolation. Apply [Q6](qualification-plan.md) on real hardware before enabling a runner profile.
