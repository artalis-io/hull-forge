# P3 proposal · isolated execution

Historical proposal. Follow the [current integration](hull-vm-integration.md) for disposable jobs.

The [agreed v1 scope](jobs-v1.md) starts with disposable jobs. The following original proposal includes longer-term workspace features.

Review the independent [Hull-VM workspace and job contract](hull-vm-workspace-proposal.md) first. No VM API is assumed available. Require maintainer decisions on the sidecar capability, supported platforms, runner and image provenance, quotas, lease recovery and artifact policy.

1. Qualify an independently supplied runner with a disposable workspace. Deny missing capabilities, incompatible versions, excess resource requests and unavailable isolation before importing any input.
2. Add a Forge execution adapter behind the existing dispatcher. Keep provisioning authority in the host, separate from model calls. Map operation IDs to leases and jobs. Scope grants to workspace, immutable input revision, operation and expiry. Keep gateway keys and approval state outside guests.
3. Exercise session and task leases, two independent overlays, bounded artifact transfer, ordered stdout and stderr, deadlines, cancellation and cleanup. Stop on lost acknowledgments. Reconcile job status before any human-authorized retry. Never fall back to host execution.
4. Gate acceptance on Q6 real hardware evidence with runner restart, client death, quota refusal, artifact validation, credential isolation and verified reclamation. Repeat P1 and P2 controls unchanged. Record each supported host separately.

A passing adapter would establish isolated job execution. General repository editing, persistence and self-hosted engineering require further qualification.
