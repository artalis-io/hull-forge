# Hull-VM workspace and guest job API

Historical proposal. Follow the [current integration](hull-vm-integration.md) for disposable jobs.

**Proposed for independent maintainer review. No runner, guest, Hull or Keel changes.** This draft supports isolated builds, batch processing, interactive tools and long-running application services. Every route and manifest field below is a proposal unless identified as existing.

## Starting point and design choice

The existing runner serves /v1 over local HTTP on a Unix socket. It uses kernel peer credentials, owner checks, signed staging, review digests, host admission and isolated application VMs. See hull-vm cli/lib/runner.ts and runner/src/{manager,admission,images,backend_fc,backend_vz}.c. Existing recovery removes active drives. Preserve that behavior for ordinary runs. Introduce a separate persistent workspace object whose lifetime is independent of a VM instance.

The privileged runner owns image policy, admission, disks, boot, confinement, deadlines, job reconciliation and cleanup. Parent Hull applications consume an authenticated, versioned subset of operations. No parent launches a hypervisor, sets kernel arguments, passes VMM flags or inherits runner administration rights.

## Identity and lifecycle

A workspace has an opaque runner-generated ID, owner, application identity, profile revision, immutable image digest, private volume ID, generation, creation and expiry times, retention policy and state. A lease is a short-lived opaque handle bound to that owner, application, workspace generation and allowed verbs. Log identifiers separately from bearer material.

- Provisioning verifies signed inputs and reserves capacity before allocating any disk. State advances through allocating, stopped, starting and ready. Failures enter cleanup-pending or quarantined with an inspectable reason.
- Initial profile permits one writer lease and one running job. Idempotent renewals must stay within the parent grant. On lease expiry stop accepting jobs, terminate active work after a configured grace period, then stop and retain or destroy as declared.
- Stop drains work, flushes and detaches the volume. Reattach increments the generation and invalidates previous handles. Snapshot only while quiescent. Fork creates a new volume and identity from a sealed snapshot. Never share writable mappings.
- Destroy is idempotent and terminal. A tombstone preserves operation receipts for a bounded reconciliation period. Retained storage is charged until deletion. A background reaper retries cleanup and reports quarantined resources without releasing their quota prematurely.

## Images and execution profiles

Select a signed image by digest and architecture from a runner-owned catalog. A descriptor binds kernel ABI, read-only Linux root, guest service version, optional signed application bundle, supported backends, filesystem format and minimum resources. The runner decides which images may boot. Firecracker already supports a read-only rootfs and distinct data disks. Reuse an immutable base through read-only attachment or verified copies. Use a private writable volume, optionally a backend-supported copy-on-write layer. Record the base digest for every snapshot and prevent garbage collection while referenced.

Admission intersects host, owner, application, profile and requested ceilings. Include vCPU count, CPU time or quota where supported, memory MiB, allocated and logical disk bytes, pids, open files, number of jobs, wall milliseconds, stdout/stderr and total retained bytes, import/export bytes and network policy. Return enforced limits and remaining quota in a receipt. Refuse missing enforcement for any required dimension. Distinguish VM limits from host helper limits on macOS. Report temporary saturation with retry guidance without allocating a workspace. Network is closed by default. Existing broker grants remain a separate host decision.

## Draft application surface

Use a distinct /v1/workspaces namespace and a negotiated workspace protocol major. Existing /v1/runs remains unchanged. One authenticated local endpoint per installation. Require an idempotency key and canonical request digest for every mutation. Scope them by principal and application, persist intent before effects and return the original receipt on matching replay. A different payload under the same key returns conflict. Require generation preconditions for existing resources.

| Method and relative route | Semantics |
|---|---|
| GET /v1/workspace-capabilities | Protocol versions, enforceable dimensions, image profiles visible to this application, supported streams, retention and limits |
| POST /v1/workspaces | Create with profile, base digest, lifetime, review digest, limits and optional sealed import ID. Return operation and workspace IDs |
| GET /v1/operations/{key} | Resolve lost mutation response, status, receipt and retry eligibility |
| GET /v1/workspaces/{w} | Inspect state, generation, leases, effective limits, usage and cleanup failures |
| POST /v1/workspaces/{w}/leases | Acquire or renew a scoped lease with expiry and expected generation |
| POST /v1/workspaces/{w}/start, /stop, /snapshots | Boot, quiesce or seal. Fork by specifying an authorized snapshot on create |
| DELETE /v1/workspaces/{w} | Revoke leases, stop, detach and destroy, returning a cleanup receipt |
| POST /v1/workspaces/{w}/jobs | Admit a structured job and return its stable ID before waiting for completion |
| GET /v1/workspaces/{w}/jobs/{j} | Authoritative state, elapsed time, exit status, resource accounting, stream watermarks and available artifacts |
| GET /v1/workspaces/{w}/jobs/{j}/events?after=N | Resumable read-only event stream, ordered per job |
| POST /v1/workspaces/{w}/jobs/{j}/stdin, /cancel | Bounded sequenced input and explicit EOF, or idempotent termination request |
| POST /v1/workspaces/{w}/imports, /exports | Commit a staged input tree or produce a sealed output manifest within permitted roots |
| PUT, GET /v1/artifacts/{digest} | Authenticated bounded byte transfer with declared size and verified digest. Possession of a digest conveys no permission |

Return typed errors for forbidden, unsupported profile, stale generation, capacity, conflict, expired lease, stream gap and indeterminate outcome. Unknown major versions, mandatory fields and capabilities must fail closed. Optional additive response fields may be ignored. New clients cannot fall back to a general-purpose run when workspace operations are absent.

### Job example

```json
{
  "generation": 4,
  "program": "compiler",
  "argv": ["-c", "src/main.c", "-o", "out/main.o"],
  "cwd": ".",
  "env": {"LANG": "C"},
  "stdin": {"mode": "closed"},
  "limits": {"wallMs": 30000, "memoryMiB": 512, "pids": 32, "outputBytes": 1048576}
}
```

Profile maps program IDs to guest executables and argument rules. No shell expansion, host environment, inherited host descriptors or raw host paths. Resolve cwd under the writable volume. Enable an interactive stdin stream only by explicit profile. A guest supervisor starts each job under a separate process group and enforceable resource domain. Use the existing backend transport abstraction with a dedicated bounded, versioned channel. Do not equate public application ingress with supervisor authority.

Events use SSE with a strictly increasing sequence and typed JSON payload. A data record includes fd, per-fd offset, base64 bytes and monotonic elapsed time. Preserve byte order within each fd. Cross-fd sequence denotes observation order. Apply bounded producer credits, spool limits and subscriber timeouts. On overflow stop the job or truncate according to an explicitly admitted policy and emit lost-byte counts. An expired cursor returns a gap with earliest retained sequence. Never infer success from EOF.

Cancellation records intent, closes stdin, signals the process group, escalates after grace, drains output and reaps descendants. A deadline is runner-enforced even if the parent disconnects. Disconnecting an observer does not cancel. A terminal receipt distinguishes exited, signalled, cancelled, timed out, output limited and unknown. Report exit code, signal, usage, truncation and final sequence. If guest state cannot be confirmed, fence the workspace, stop the VM and retain an unknown outcome.

## Transfer, recovery and trust

Stage a manifest of normalized relative names, byte lengths, content digests and limited mode bits. Bound depth, entry count and expanded bytes. Reject absolute or escaping paths, aliases, links, device nodes and ambiguous duplicate names. Verify in an unprivileged worker before atomic import. Export selected files from a quiescent volume through the same checks. Return immutable handles. Host materialization is a separate capability with conflict checks. No implicit host mounts.

Journal workspace transitions, operation keys, job IDs, backend boot IDs and volume attachments on the host. On restart block admission to affected resources, fence stale writers and match the exact VMM identity before reaping or reconnecting. Preserve retained disks in a separate namespace from today's disposable drives. Mark uncertain work unknown. Inspect receipts before retrying anything, never restart an unconfirmed job. Reconcile retained quota, orphaned staging and cleanup failures before accepting new writers.

Treat the guest and its output as untrusted. Guest status describes workload results. Only the runner can attest host-enforced isolation or release reservations. Keep host credentials, lease secrets, signer keys, policy databases and management sockets outside the VM. The guest cannot add permissions through output or requests.

## Hull application sidecar capability

Hull v0.30.3 provides manifest.http.unixSockets and hull:http-client. The Hull-VM CLI already uses them. A raw socket grant reaches all routes available to the OS user. Kernel peer UID alone cannot distinguish two applications owned by the same user. Hull docs/sidecar_design.md is a Phase 0 design for native process services. A VM needs a runner-mediated capability with independently enforced identity and lifetime.

Illustrative future manifest fragment, **unsupported on current Hull**:

```json
{
  "vmWorkspaces": {
    "build": {
      "profile": "build-linux-v1",
      "image": "sha256:<approved-image-digest>",
      "bundle": "private/worker.hull",
      "lifetime": "parent",
      "verbs": ["create", "start", "job", "inspect", "cancel", "destroy"],
      "limits": {"instances": 1, "vcpus": 2, "memoryMiB": 1024, "diskMiB": 4096},
      "network": "none"
    }
  }
}
```

Require a recognized versioned module and negotiated capability. Hull may ignore unknown manifest keys, so a declaration alone cannot enable anything. A trusted launcher validates signed application identity and operator consent, then requests a runner-issued restricted connection or sealed handle. The runner verifies the delegation independently, binds it to the application instance and enforces the intersection on every call. No raw administrative socket in application code. A future module resolves a named declaration, provisions on explicit demand, exposes only typed handles, renews leases and closes them on shutdown. Parent death triggers runner-side expiry. Persistent retention needs a separate verb. Until delegated authority exists, restrict socket experiments to operator-controlled test installations.

## Single-file distribution experiment

Current include/hull/vfs.h describes linked entries and include/hull/entry.h uses unsigned int len. On 32-bit unsigned int targets a single entry cannot hold 4 GiB. Linker and registry constraints may be lower. Public static assets are unsuitable for private images. Propose private, non-routable VFS entries with a bounded range reader and a signed manifest covering ordered chunk digests, total size, architecture, rootfs, kernel compatibility, guest package and protocol versions.

Stream chunks to an unprivileged staging service, verify the assembled digest and signatures against host trust, reserve disk before expansion, fsync and atomically publish by digest. Deduplicate verified immutable content. A failed upgrade leaves the previous image usable. Never let a bundled image override host boot policy. Measure maximum registry size, linker memory, cold launch, extraction disk peak, interrupted import, rollback, duplicate installs and garbage collection. Review image redistribution rights and maintain a component inventory.

Start with a separately installed image and runner. A self-contained parent distribution still requires a supported host, virtualization hardware, KVM or Virtualization.framework, service installation, confinement, trust roots, user authorization and sufficient storage. No privileged bootstrap from application startup.

## Review and qualification gates

Agree on the delegation mechanism, API ownership, image ABI and cleanup semantics first. Test repeated create after lost reply, same-UID cross-application denial, concurrent isolated overlays, output ordering under backpressure, stale lease rejection, quota exhaustion, job cancellation races, parent death, runner crash at each journal boundary, corrupt imports and cleanup after partial deletion. Require evidence on each claimed backend. No implementation is authorized by this proposal.
