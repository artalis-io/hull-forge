# Forge VM4 · synthetic VZ qualification, 27 December 2026

The [pinned runtime follow-up](pinned-runtime.md) identifies the installed
bundle and tracks Linux separately. Both interrupted observations **passed
consumer reconciliation and failed end-to-end guest execution**.

**Partial.** The [client and A1–A5 matrix](../../hull-vm-integration.md)
describe the scope. The final launcher exited **1** on its last assertion.
No remaining job was inferred successful from EOF, submission or cleanup.

## Trust and pin record

* Darwin ARM64, macOS 26.6.2 (25G83), system runner on
  `/private/var/lib/hull-vm/run/runner.sock`. Capabilities reported VZ,
  sandbox, hvf (aarch64), guest VM. No privileged changes by Forge.
* Installed runner reports 0.5.0. At first observation its revision was unknown.
  The public 0.5.0 tag predates this API. The installed files changed
  independently before successful staging. The launcher checks the runner
  file hash before each case. This does not attest a running process.
  Source review used Hull-VM b98b9b1. Do not equate that checkout with
  the installed executable.
* SHA-256 values observed on the Mac

| File | SHA-256 |
|---|---|
| hull-vm-runner | `d1d46bbe7f5c4982a1b572cb94c224ae49a57ba7e2eb2a57112da151584cf0d8` |
| hull-vm-vz | `5d6a58c37367016dbbf6d9ad07c2358f78fcdf7714e7862530b79aa0a4388524` |
| hull-vm-sandbox | `79b5901072ae37af7efee17232d254f808aa3c4f4d96b9a8da2a256231923abb` |
| Host Hull 0.30.3 and installed verifier | `e955b5a96b79a70a00baba92ec94137f4deab216120a5afd2d55ecc0e85a8d46` |
| build-rootfs.ext4 | `8b1f1c3866e0f8e5918dbcaddc8f328914a71a1b2c189623d8b8279949896af7` |

The on-disk build image digest matched the runner configuration, advertised
digest and Hull-VM `packaging/macos/pinned.sha256`. That manifest pins the
kernel to `b634dacec09d4eece8a1ed71269faa94ef6001a1f24eb84da16cf23bae180aad`.
Image provenance depends on trusted installation. No fresh signing-chain
verification, kernel attestation or full guest filesystem audit was performed.
The allowlist and real execution establish the two Hull commands. No C
compiler or general command interface is assumed.

## Results

[Final run](final.jsonl) used one explicitly authorized synthetic closure,
plus the negative variant changing the expected sum from 5 to 6. The operator
launcher supplies only the two hash-checked files in a private directory.
No repository, home, credential, external HTTP origin or host command grant
was passed to the guest. The synthetic expected results are fixed by the
trusted driver. No provider or repair call was made.

| Case | Job | Runner ms | Driver ms | Evidence |
|---|---|---:|---:|---|
| Test | j-efea71bce10e | 17682 | 41771 | 1/1 test passed, exit 0, accepted |
| Build | j-a2f2f413617d | 41744 | 70822 | exit 0, verified app, sentinel missing as required |
| Cancel while running | j-bc10c3d01033 | 864 | 11409 | cancelled, no success |
| Failing assertion | j-27569803349f | 14154 | 25300 | 0/1 passed, exit 1, rejected |
| Output cap | j-fb9e3b391803 | 8152 | 21654 | 8 bytes kept, ≥57 truncated, output_limited, inconclusive |
| Discard admission reply and event response after headers | j-661d349134b0 | 35416 | 45423 | one submission, uncertain then aborted, guest_setup_failed, no output, inconclusive |

Four preflight controls elicited `bad_field`, `bad_program`,
`limit_not_enforceable` (guest_pids) and `limit_over_ceiling` (wall_ms).
The bad program control checks refusal before input lookup using a dummy
input handle. The final jobs bound 120000 ms, 2048 MiB guest RAM, two
vCPUs, 1024 MiB disk, 65536 bytes per stream (8 for truncation), and
67108864 export bytes. The VZ host did not advertise VMM CPU, memory
or PID enforcement. Guest sizing cannot substitute for those controls.

The test and build used input `i-1deefe55f9db`, manifest
`24f962e832ffc5bf2fb9d30bc47c6ab20d5200c1068e22493862cff4e324d7ee`.
Staging took 4391 ms. The build rechecked that handle in 189 ms.
Reading and hashing 5704448 bytes took 7680 ms. SHA-256
`b2b22dd9e6e967583f558eae72d26e568213d9347eac3820496724adbacded66`
matched the earlier build. No generated executable was run on the host.
Driver time includes operations after discovery through cleanup. Runner
elapsed time does not isolate startup, compilation or first diagnostic.

[Readback](readback.jsonl) includes terminal states and confirmed cleanup
for all six final jobs and two earlier anomalies. The runner reaped VMs
and freed slots. A fresh artifact GET returned `artifact_removed` and the
interrupted job's event GET returned `cursor_expired`. Input staging has
separate runner retention. No service restart or forced expiry. Private
temporary directories were retained for operator reconciliation.

## Earlier observations and upstream request

[Initial run](pilot.jsonl) used the same effective limits with some defaults.
Non-JSON exceptions are described here. Job j-be5678e830c1 passed its
guest test but the client threw `invalid_value` after DELETE on a fractional
cleanup timestamp. Readback confirmed removal. The adapter now validates
that timestamp separately from integer request encoding. The final pass
was a new authorized test after known cleanup. In both sets of runs the
interrupt assertion raised `oracle_failed` after a recorded guest abort.
The earlier j-47d1a7968c89 lasted 32659 ms in the runner. Both records
are terminal, with recovery by the client and no runner restart.

**Hull-VM handoff for review.** Confirm the installed helper's build and
whether it includes the listener ordering correction described under #57
in `docs/qualification.md` (#55). At b98b9b1,
`runner/vz/hull-vm-vz.swift:210–218` registers listeners inside the VM start
callback. `guest/build/hull-vm-job.c:121–153` writes a failed step, but
`runner/src/jobs.c:1930–1932` exposes only the generic setup failure.
The race is plausible. Neither its presence in this installation nor a
causal effect of disconnecting is established. Compare identical normal
and disconnected jobs on a provenance-checked installation. Verify streams
are ready before the guest connects. Preserve at most a bounded setup
step classification in protected diagnostics, without arbitrary guest text,
paths or privilege changes. Require one admission, dense output, successful
test and confirmed cleanup after disconnect. Keep failures inconclusive.
No upstream changes proposed to Hull's socket limits.

## Reproduction from a trusted checkout

```sh
shasum -a 256 -c docs/evidence/hull-vm-2026-12-27/pinned.sha256
sh qualification/hull-vm.sh --prepare
# Use the private directory printed by --prepare
hull check "$directory/src"
```

Only with explicit authorization for fresh jobs on the approved Mac,
`sh qualification/hull-vm.sh --authorize-synthetic-vz` prepares new inputs,
records nonces outside the checkout, and stops on failure. Never use a fresh
run to resolve an unknown outcome. Inspect the logged op via
`GET /v1/operations/{op}`, compare the canonical intent and object, then
observe the existing job. Mutation suffixes are -pass, -fail or -tiny for
inputs, -job, -cancel and -delete for lifecycle actions.

Locally passed 183/183 Forge tests, 9/9 staged client tests (included in
183), the 166-module architecture check and offline mediation regression.
The staged check skipped package signature verification on unsigned sources.
No independent source review, upstream qualification rerun, Linux KVM
execution, real repair or production authorization is implied.
