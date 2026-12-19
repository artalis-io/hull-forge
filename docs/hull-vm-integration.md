# Hull-VM integration review

**P3 is blocked on an execution contract.** The current product reviews and runs signed Hull applications. A disposable build guest also builds Hull source packages. Neither provides the persistent workspace and job operations required here.

## What the sources establish

- cli/app.ts declares HTTP Unix sockets. cli/lib/runner.ts sends JSON over http+unix using hull:http-client. Select one operator-approved socket explicitly, verify /v1/health and reject an absent or incompatible runner. Handle a missing response as indeterminate. Never resend a mutation to a different endpoint.
- runner/src/manager.c registers GET health, POST stage, GET stages/:id, POST builds and builds/:id/sign, POST and GET runs, GET runs/:id and its logs, and POST grants, revoke and stop under /v1. cli/lib/review.ts and runner/src/{stage,verify,policy}.c separate signature trust, staged bytes and review binding. Forge approval cannot override runner policy.
- docs/architecture.md and runner/src/{backend_fc,backend_vz,disk_ext4,images}.c describe separate run and build drives, kernel and rootfs, VMM backends and confinement. Firecracker links or copies the shared rootfs and marks it read-only. Run drives include read-only package, writable data and optional read-only input. Build uses source and output drives. The build extractor handles a limited package output set. No general repository synchronization or workspace export endpoint was identified.
- runner/src/config.c defines profiles including vCPUs, memory, data size, log cap, boot/build deadlines and stop grace. admission.c checks per-user and host counts. Linux has cgroup controls. macOS guest limits and helper-account capacity differ. No per-job admission receipt for requested CPU, memory, storage and wall time was found.
- No guest NIC or shared host directories in the isolated profile. broker.c provides granted HTTPS origins with expiry and revocation. Keep all egress closed initially. The application ingress URL and logs are insufficient for authenticated job control with independently ordered stdout and stderr.
- hv_manager_recover in manager.c reaps previous work, sweeps staging/build state and removes drives for interrupted active runs, marking them aborted. This is cleanup. A retained session cannot rely on its writable drive surviving runner restart.

## Proposed separate runner and guest work

| Requirement | Reuse | Addition and exit condition |
|---|---|---|
| Session or task workspace | signed stage, review, run ID and stop | owner-bound idempotent acquire, inspect, expiry, destroy and explicit retain. A lost response must be reconcilable by caller operation ID |
| Shared base and independent writes | common image configuration and per-run disks | versioned immutable development image with compiler, Git and tools. Qualify private writable volumes or overlays and detached snapshots across restart |
| Resource admission | host profiles and owner quotas | runner returns enforced limits or refuses before boot. Guest job deadlines and output caps must hold even when Forge exits |
| Import and export | staging and bounded build extraction | content-addressed repository snapshot and selected artifact manifests with byte, file and path limits. Verify digest, reject special files and escaping links, review before host application |
| Process lifecycle | VM stop and run log retrieval | approved guest service using a runner-mediated channel, structured argv, cwd, stdin, clean env, sequenced stdout/stderr, exit status, timeout and cancel with acknowledgment |
| Recovery | run records and reaping | external lease journal, durable job status, restart reconciliation and idempotent cleanup. Unknown effects require review |

Forge stays on the host. A session lease can be reused only by its owner and generation. A task lease expires after reviewed export or failure. On cancellation stop the job, wait a bounded grace period, then request VM stop if the lease is dedicated and policy allows it. Quarantine unresolved leases. Never kill a shared workspace to cancel one task without explicit authority. Do not expose runner credentials, provider keys, approval records or the runner socket inside the guest. The process test double cannot qualify isolation.

## Distribution

Hull's app VFS could carry a signed guest package as bytes in principle. guest/images/build-images.sh and guest/init/hull-vm-init.c show that boot also depends on a compatible kernel, image and guest contract. Runner image selection and trust are host administration. There is no verified one-file image ingestion path. Keep a separately installed runner and pinned image first. Never serve a VM image from public static assets.

Evaluate a private bundle with architecture, runner protocol, package signer, image and kernel digests, license notices and size limits. Measure link limits, cold start, peak memory, disk use, atomic staging, verification, rollback and cleanup at actual image size. Require operator installation or approved import into runner-owned storage. A single distribution file cannot supply hardware virtualization, privileges, service accounts or trust roots.

Candidate hosts from upstream README and docs/backends.md are Linux x86-64 or ARM64 with KVM, Firecracker, jailer, cgroup v2 and the supported systemd configuration, and Apple silicon with Virtualization.framework, sandboxed helper accounts and launchd. Both require installed service, authorized socket access and trust configuration. Upstream app-launch qualification does not qualify Forge. See [Q6 and Q9](qualification-plan.md).

## P1 design workstream

The [general-purpose workspace and guest job proposal](hull-vm-workspace-proposal.md) expands the runner contract, sidecar capability and private VFS investigation. It is independent of the pilot and awaits review.
