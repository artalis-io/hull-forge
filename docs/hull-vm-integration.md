# Isolated development execution · 31 December 2026

**VM4 qualified on macOS VZ and Linux ARM64 KVM (`d70b959`).** Forge has passed
the full 8-case synthetic qualification suite (`deny`, `pass`, `build`, `repro`,
`cancel`, `fail`, `truncate`, `interrupt`) plus repeated interrupted-observation
trials (11/11 VZ, 6/6 KVM ARM64) using the pinned Hull `0.30.6` client against
the production Hull-VM `d70b959` runtime. See the
[31 December closure record](evidence/hull-vm-2026-12-31/README.md). Historical
27 December failures remain preserved under
[hull-vm-2026-12-27](evidence/hull-vm-2026-12-27/README.md). Linux x86-64 KVM
(`rtx-85b4`) requires execution under the enrolled `hvqual` account. The released
CLI, editor and MCP have no general execution grant yet.

## VM1 · sources inspected

| Component | Revision and relevant sources |
|---|---|
| Forge | `481c6a604ecdeb7105a98eddbc7eb81beda39fa4` plus this change. Release 0.1.2 in `lib/standalone/options.ts`. CI and README pin Hull 0.30.6 (`f473269e78d2e17a1e3733d1b5215d4381cbfc44`). |
| Hull | `e102c1e85129881af5a10fc2ceaf8b8d189defb8`. Keel `bedc7c63b9cb8f41ef56271981c33661e6aff804`, WAMR `c3a78cd159e59c86ac4543308bd676ff78d30a93`. Local qualification used the installed Hull 0.30.3, tag `45544e3b88491d32d61f0980195b1d47da05400a`. No source difference in `mod_http_client.c` between those release tags. Rerun on the Forge pin before release. |
| Hull-VM | Production `d70b959f14b2070cb3efa5ab587a910c7f1e53aa` (stream diagnostics #61, qualified on macOS VZ + Linux x86-64/ARM64 KVM). Earlier source review used `b98b9b1ac972dc9346c60de447aeec00645b2d45`. |

[Forge acknowledgement](https://github.com/artalis-io/hull-vm/blob/b98b9b1/docs/forge-contract.md)
covers A1–A5 at `e0378d0bd12578a1a1adc0b9ded3d76b95d99d4d`, jobs blob
`2657bdcebb2251f99fddad718175c3d795faff29`. The [inspected protocol](https://github.com/artalis-io/hull-vm/blob/b98b9b1/docs/jobs.md)
blob `b45bfbab778bf386f0e61a5e399eaa70fa3d3b5b` also describes the system
image pin, job-time recheck, refusal after mismatch and unpinned development
runners. The pilot requires the expected digest. This adds no upstream acknowledgement.

| Capability | Evidence class |
|---|---|
| Pre-existing independently qualified pieces | Earlier independent review of Forge overlay continuity and disclosure controls within their original scope. No independent review of this adapter or installed runner identity yet. |
| Implemented with recorded qualification | Hull-VM [runner evidence](https://github.com/artalis-io/hull-vm/blob/8416c34/docs/qualification.md) at `d70b959` (131/0 macOS VZ, 110/0 KVM x86-64 & ARM64); A1 `hv_admit_limits` CBMC proof (#63/#65). Forge VM1–VM4 consumer tests (9/9) and native synthetic qualification on macOS VZ (8/8 + 10/10 interrupt repeats) and Linux ARM64 KVM (8/8 + 5/5 interrupt repeats) at `d70b959` with pinned Hull `0.30.6` ([31 Dec record](evidence/hull-vm-2026-12-31/README.md)). |
| Implemented without native consumer acceptance | Linux x86-64 KVM (`rtx-85b4` `d70b959` runner verified; SSH user `lab` lacks `/run/hull-vm/runner.sock` group access). |
| Partial | Upstream A2 system restart qualification (Hull-VM PR #67 open, unrun on KVM/VZ); Forge durable controller crash recovery ledger (in-memory grant/receipt in VM4 pilot); independent source review of `lib/hullvm/` and `vm/`. |
| Outstanding | VM5 complete input authority, protected independent oracle and real repair. VM6 C recipe, VM7 historical comparison, VM8 production gates. |
| Deferred | VM9 CI, platform confidentiality, multi-application identity and any shared native backend. Asynchronous stdin is independent Hull work. |

## VM2 · transport decision

Hull owns file and channel access. The raw `hull:net:unix-socket` exchange
(`include/hull/cap/unix_sock.h`, `src/hull/runtime/js/mod_unix_socket.c`)
has a 64 KiB whole request, 1 MiB maximum response and 60 s maximum
deadline. It half-closes and reads to EOF. That cannot retrieve a typical build
export. Hull-VM's own `cli/app.ts` and `cli/lib/runner.ts` already use
`http.unixSockets` with `http+unix://`. Forge uses that path via
[transport.ts](../vm/transport.ts). See Hull `types/hull/modules/http-client.d.ts`
and `src/hull/runtime/js/mod_http_client.c` for stream and dial checks.
No Hull limit change, new broker or external network grant is needed.

* Only the two system socket paths are declared. A separate local capabilities
  probe succeeded on the declared macOS socket and denied an undeclared path.
  Keep this trusted executable separate from the inference binary.
* Bound JSON request bodies to 64 KiB and JSON responses to 1 MiB locally.
  Require the protocol header, status, media type and exact content length.
  Reject transfer encoding in this runner profile. Close the stream on error.
  An artifact streams into a digest up to 64 MiB with no file execution.
* Header, idle and lifetime limits are 120, 35 and 180 seconds per request.
  Event waits are 15 s (1 s while cancelling), protocol maximum 30 s.
  Runner wall time starts at J4. The pilot checks a ten-minute observation
  cutoff between reads. Transport expiry leaves a mutation unresolved.
  Closing a reader does not cancel a VM. Request cancellation separately and
  reconcile the terminal outcome. No real forced timeout was injected.

## VM3 · control flow and conformance

[DevelopmentJobs](../lib/verification/development.ts) stays unchanged.
The trusted [driver](../vm/pilot.ts) prepares one fixture plan. The
[adapter](../lib/hullvm/adapter.ts) binds its operation, input, manifest,
overlay, recipe, policy, image, check set and expiry, rechecks capabilities
and consumes an in-memory grant immediately before submission. The operator
approves staging independently by invoking the fixture launcher. Neither a
repository instruction nor a model can select a command. [Wire](../lib/hullvm/wire.ts)
handles bytes. [Jobs](../lib/hullvm/client.ts) validates runner records.
[Observation](../lib/hullvm/observe.ts) owns offsets and bounded retrieval.

| Operation under /v1 | Consumer behavior |
|---|---|
| GET jobs/capabilities, POST inputs | Check VM, image, exact program/argv support and host controls before stage. Match the runner's sorted file manifest including executable bits. |
| POST jobs, GET operations/{op}, GET jobs/{j} | Bind the UID-scoped operation to verb and canonical body digest. Observe after uncertainty. Never resubmit automatically. A pending, failed, cleaned or absent record cannot grant acceptance. |
| GET jobs/{j}/events and jobs/{j}/output/{stdout,stderr} | Check dense sequence, end metadata against job status, and byte counts independently for both streams. |
| GET jobs/{j}/artifacts/{name} | Validate each declared export including length, identity header and calculated hash. Never run downloaded bytes. |
| POST jobs/{j}/cancel, DELETE jobs/{j} | Distinct operation IDs. A cancellation request can lose a race. Delete only a confirmed terminal job after evidence collection. Match the cleanup receipt to the original operation before returning checks. |

See Hull-VM `runner/src/jobs.c` (discovery 333–400, operations 469–549,
input 752, observation 1231–1397, submission 1510, image check 1693,
outcomes 1918, cleanup 2188), `runner/src/stage.c` and `guest/build/hull-vm-job.c`.
The authoritative job object belongs to Hull-VM. A trusted controller must
retain its intent and consumed grant independently. The pilot keeps its final
check receipt in memory. An interrupted or failed evidence reader leaves
reconciliation and eventual cleanup to the operator and runner retention.
Never credit lost evidence from a durable submission receipt alone.

| Assertion | [Consumer tests](../tests/test_hullvm.ts) and native scope |
|---|---|
| A1 | Distinct typed excessive vs unsupported limits in fixtures and VZ. No weaker resubmission. Upstream `hv_admit_limits` proof remains separate. |
| A2 | Mock stage → restart → old successful but unavailable input → fresh op. Test digest conflict, lost reply, duplicate submission suppression and cleaned job. VZ input reuse and cleanup observed. No service restart, TTL wait or real concurrent duplicate injection. |
| A3 | Independent offsets, NUL and non-UTF8 bytes, gaps, stream counts and lower-bound truncation. Native tests exercise both channels across jobs. |
| A4 | Empty waits, bad cursor, page and wait caps, gaps, disconnect, end and status checks. Lost reply case closes after HTTP headers. No runner crash injected. |
| A5 | Encoded segment, missing/refused, corrupt bytes and binary digest fixtures. Native exported app, missing sentinel and post-delete refusal. No native refused-file variant. |

The original host contract, P3 workspace proposal and maintenance checkpoint
are historical. The [current decision](jobs-v1.md) supersedes their execution
assumptions. Hull-VM owns staging, runtime admission, resources, reconciliation
and cleanup. Forge owns engineering policy, overlays, diagnostic disclosure,
repair and acceptance. A working VM is never permission to disclose its input.

## Remaining gates and sequencing

The [earlier integration review](https://github.com/artalis-io/hull-forge/blob/481c6a604ecdeb7105a98eddbc7eb81beda39fa4/docs/hull-vm-integration.md)
predated the jobs service. Its persistent workspace and bundled image ideas
are unnecessary for the pilot. Keep the separately installed trusted runner.

### VM5 · first real repair

1. After native qualification, choose a bounded real defect in a pure Forge
   module such as output accounting. Freeze a reduced Hull app, its import
   closure, baseline, editable paths, deterministic checks and independent
   expected results. Keep the oracle immutable outside model authority.
   Demonstrate that the baseline and a deliberately defective overlay fail
   for the intended reasons before crediting a repair.
2. Review a sorted input manifest from authorized regular files, including
   bytes, executable bits and planned substitutions. Reject symlinks, escapes,
   ambiguous names, stale files, extra files and ungranted dependencies.
   Obtain a separate operator grant covering this closure, overlay, profile,
   runner, image, recipe, limits, exports, checks, operation and expiry.
   Use authorized Hull filesystem I/O to materialize a private tree outside
   the checkout. Compare its staged manifest before submission. Record the
   grant consumption and canonical request durably before effects.
3. Submit test and build jobs separately. Keep raw guest output private and
   untrusted. Deny automatic inclusion of compilation inputs or diagnostics
   in model prompts. Select a bounded authorized explanation of the failure
   through the existing disclosure boundary. Require live approval of the
   current qualified Herding Sparks deployment, scope and budget. No model
   deployment on the workstation.
4. Repair only through the Forge overlay. Require fresh grants for changed
   inputs, rerun in fresh guests and independently evaluate trusted probes.
   An oracle sharing writable state with adversarial code is insufficient.
   Check source and index digests, cleanup and evidence before delivering a
   separately reviewed patch. Never run the candidate on the host.

### VM6 · proposed upstream C profile, approval required

Present a Hull-VM-owned, signed image and versioned recipe to the maintainers
before implementation. Pin kernel, rootfs, compiler, linker, libc, headers,
make, dependency versions and their build provenance. Authorize the exact
source/dependency closure and a fixed ordered argv list for configure if
needed, compile, link and execute approved generated tests **in one guest**.
Use one disposable writable work tree, fixed environment, no host mounts,
credentials or network. A makefile can execute arbitrary guest code even
with fixed argv. Do not expose a caller-controlled shell or command string.
Budget the whole job and each step, including CPU, memory, processes,
wall time, storage, output and exports. Refuse unavailable mandatory controls.
Require step identities, timestamps, termination reasons, artifact hashes and
confirmed cleanup. Verify with a separately controlled consumer. Present
any protocol version change upstream rather than overloading v1 fields.
Qualify conventional C first. FTLC, cosmocc and formal tools need separate pins.

### VM7 · historical timer comparison

Keel inspected at `10fad338355998829987d9dd51244799fd4ef087`.
Makefile lines 400, 446, 606 and 644 define `libkeel.a`, its prerequisites,
the `tests/%` rule and aggregate test target. Recheck the target closure at
execution. Build the library and `tests/test_timer`, run the latter, then
compile and run the [withheld consumer](evidence/keel-timer-2026-12-25/oracle.c)
with C and C++ compatibility checks. Keep the [frozen prompt](evidence/keel-timer-2026-12-25/prompt)
and disclosure limited to the timer header, implementation and test.
Reject a mutating query or one that loses due-but-unpopped timers. Require
null, invalid, cancelled, fired and callback rescheduling cases without sleeps.
Verify the repaired implementation, clean up and check the original worktree.
Compare with the [historical record](evidence/keel-timer-2026-12-25/README.md)
including failed attempts. Log requests, reported input/output and missing
usage, verification attempts, staging, guest startup, first actionable
diagnostic, build, test, retrieval, total elapsed time, acceptance and guidance.
Mark unavailable timing separately. Measure before optimizing.

### VM8 · production gates

Exercise installed VZ and both KVM architectures. Include J1–J5 crashes,
concurrent identical and conflicting intents, quota races, disk exhaustion,
logs and artifact expiry, cancellation at every transition, cleanup failure,
unknown/fenced slots, corrupt events, hostile diagnostics, disclosure denial
and signed image replacement. Emit operation-linked timings and reasons with
bounded retention and no raw payloads. Compare local receipt journals to
runner records after controller restart. Use CBMC alongside Hull-VM's
`formal/admission` for precedence and boundary checks and a small state
model for single submission, no acceptance after uncertainty, cursor
monotonicity and cleanup. Add deliberately defective transitions. Proofs
under those premises cannot establish VMM isolation or durable OS behavior.

The system socket authenticates a principal. An unrelated application under
that UID can have the same authority. Require a controlled single-operator
account now. Resolve trusted application, artifact and instance identity,
channel binding and revocation before multi-application deployment.
No enterprise confidentiality claim.

### VM9 · assess CI reuse after qualification

Consider extracting only wire validation, runner operations and observation
once an independent consumer exists. Inject its transport, time and digest
primitives. Keep Forge approval and acceptance on the consumer side.
One Artalis control plane may schedule trusted contributors locally with
strict shared-host budgets. External PRs remain GitHub-hosted. Start with
conventional isolation. Add Hull-VM only after qualification, with independent
GitHub release/reference lanes and an explicit fallback policy that never
downgrades a VM-required job to host execution. No CI scheduling in Hull or
Hull-VM, no common development broker and no CI dependency for Forge.
