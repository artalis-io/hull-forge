# P3 disposable jobs · Forge decisions

Forge and Hull-VM agreed on `hull-vm-jobs/1` on 19 December 2026. This records the integration target. The runner implementation and native qualification remain pending. The [earlier workspace proposal](hull-vm-workspace-proposal.md) describes longer-term work.

## Acceptance workflow

1. Discover the runner's signed image, supported programs, limits and enforcement. Refuse missing mandatory limits before staging a synthetic Hull app. Forge supplies no gateway credentials, host mounts or network grants.
2. Run `hull test .` offline. Consume stdout and stderr by event sequence and per-stream byte offset. Require a terminal receipt. A disconnected stream leaves the outcome unresolved.
3. Run `hull build .` as a separate job on a private copy of the same immutable input. Retrieve only the declared `app` artifact. Check its length and digest. Do not execute it on the host.
4. Delete both jobs, verify cleanup receipts and check that quotas were reclaimed. Require native KVM evidence on Linux x86-64 and ARM64. Qualify macOS separately.

## Ownership and limits

Hull-VM owns the protocol, reference client, image policy, validation, admission, recovery and delegation enforcement. Forge owns its adapter, approvals and workflow policy. Version 1 assumes a single trusted operator account with no untrusted applications sharing its uid. Persistent workspaces, leases, snapshots and same-uid application isolation are deferred to v2. Coordinate launcher support with Hull.

| Resource | Pilot default |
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

The first Hull-VM change depends on the runner privilege split in [PR #32](https://github.com/artalis-io/hull-vm/pull/32). Process-backend tests and Forge mocks do not qualify isolation. Apply [Q6](qualification-plan.md) on real hardware before enabling a runner profile.
