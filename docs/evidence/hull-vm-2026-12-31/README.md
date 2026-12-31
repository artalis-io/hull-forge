# Forge VM4 · `d70b959` VZ and KVM ARM64 qualification, 31 December 2026

**Qualified on macOS ARM64 VZ (`control-mac`) and Linux ARM64 KVM (`spark-3eb0`).**
Linux x86-64 KVM (`rtx-85b4` / `core-1`) remains blocked only on unprivileged socket
group enrollment (`lab` is not in group `hull-vm`; only `hvqual` is enrolled). The
historical 27 December observations remain preserved under
[hull-vm-2026-12-27](../hull-vm-2026-12-27/README.md).

## Runtime, binary and image provenance

Both qualified hosts run the production Hull-VM `d70b959` runtime (`#61` stream
diagnostics) without modifying system configuration, ACLs, groups or active services.
Forge executed with the pinned Hull `v0.30.6` client binaries verified against the
official `artalis-io/hull` `v0.30.6` `hull.sha256` manifest.

| Artifact | macOS ARM64 (`control-mac`) | Linux ARM64 (`spark-3eb0`) | Linux x86-64 (`rtx-85b4`) |
|---|---|---|---|
| Hull-VM revision | `d70b959` | `d70b959` | `d70b959` |
| Backend / confinement | VZ / `sandbox` (`hvf aarch64`) | Firecracker / `jailer` (`kvm aarch64`) | Firecracker / `jailer` (`kvm x86_64`) |
| `hull-vm-runner` SHA-256 | `1089b8e2107e3dc781d146a3ebce554b205a748d0ed372c425a53893e386fcdb` | `bce01f3c2c4321bbaca3832880066836851d6495423745c90ef397bb5d96e8c7` | `f8f122a46f708862c0a9b5f16c53025d2dbc43a5136b635afd8af0709420b9d0` |
| Helper / VMM SHA-256 | `hull-vm-vz` `da20ee98…`, `hull-vm-sandbox` `79b59010…` | `firecracker` `6f9e08df…`, `jailer` `7ea8f46a…` | `firecracker` `b33f46cd…`, `jailer` `ddadbaa1…` |
| `build-rootfs.ext4` SHA-256 | `b852e7a4ae76378b3929a16cdcf29d1a3474968a2a4b9b7d527a09c734c36a19` | `b852e7a4ae76378b3929a16cdcf29d1a3474968a2a4b9b7d527a09c734c36a19` | `22543439bc671b6ccd39a314335109a8efff3973d6135a568ed6ddde2a015fa7` |
| Pinned Hull `0.30.6` client | `a328507404bdc978db539fa270a0f09587460daf7869f1339abd8baf060773b2` | `f17c17ce0caa322d374a55aac1f54e87a39cdf9573600449c55efd4809dd0510` | `49c1c56296e7394df96a4b9ce86d9107941be26ed491061b0dc400d4cc2fa30b` |
| Socket access | `/private/var/lib/hull-vm/run/runner.sock` (`mark` in `hull-vm`) | `/run/hull-vm/runner.sock` (`lab` in `hull-vm`) | Blocked for `lab` (only `hvqual` enrolled) |

## Suite results

Each platform ran `hull check .` (9/9 consumer controls) followed by 8 sequential
live cases within approved resource bounds (`wall_ms: 120000`, `mem_mib: 2048`,
`vcpus: 2`, `disk_mib: 1024`, `stdout/stderr: 65536` or `8` for truncation,
`export_bytes: 67108864`).

### macOS ARM64 VZ (`control-mac`) · [vz-final.jsonl](vz-final.jsonl), [vz-readback.jsonl](vz-readback.jsonl)

| Case | Job | Runner ms | Driver ms | Verified behavior |
|---|---|---:|---:|---|
| `deny` | — | — | — | Refused `bad_field`, `limit_not_enforceable`, `limit_over_ceiling`, `bad_program` |
| `pass` | `j-19fe4364e921` | 1583 | 2374 | Exit 0, `1/1 tests passed`, `accepted`; post-delete `cursor_expired`, `op_conflict`, idempotent replay (`cleaned_up: true`) |
| `build` | `j-5e7d1aada3e9` | 962 | 1681 | Exit 0, 5,704,448 B `app` (`b2b22dd9…`), `missing.txt` missing; post-delete `artifact_removed` & `cursor_expired` |
| `repro` | `j-d4d00d9a445c` | 1021 | 1837 | Exit 0, byte-identical `app` (`b2b22dd9…`, `reproducible: true`), `accepted` |
| `cancel` | `j-3005e0da46a5` | 7 | 879 | `cancelled`, VM reaped, slot freed |
| `fail` | `j-b2f2432dcb53` | 741 | 879 | Exit 1, `0/1 tests passed`, `rejected` |
| `truncate` | `j-3752f12a5c4b` | 610 | 1487 | `output_limited` (`stdout_bytes`), 8 B kept, ≥57 B truncated, `inconclusive` |
| `interrupt` | `j-8e0acdcfed4f` | 875 | 1732 | Dropped 202 admission + first events GET; 1 submission, recovered via op lookup, exit 0, `accepted` |

### Linux ARM64 KVM (`spark-3eb0`) · [kvm-arm64-final.jsonl](kvm-arm64-final.jsonl), [kvm-arm64-readback.jsonl](kvm-arm64-readback.jsonl)

| Case | Job | Runner ms | Driver ms | Verified behavior |
|---|---|---:|---:|---|
| `deny` | — | — | — | Refused `bad_field`, `limit_not_enforceable`, `limit_over_ceiling`, `bad_program` |
| `pass` | `j-073deb8fd282` | 814 | 1686 | Exit 0, `1/1 tests passed`, `accepted`; post-delete `cursor_expired`, `op_conflict`, idempotent replay (`cleaned_up: true`) |
| `build` | `j-44750e795630` | 2123 | 2512 | Exit 0, 5,704,448 B `app` (`b2b22dd9…`), `missing.txt` missing; post-delete `artifact_removed` & `cursor_expired` |
| `repro` | `j-d0ea2fef109f` | 2026 | 2433 | Exit 0, byte-identical `app` (`b2b22dd9…`, `reproducible: true`), `accepted` |
| `cancel` | `j-24123a0d6204` | 23 | 417 | `cancelled`, VM reaped, slot freed |
| `fail` | `j-76bd02ca742c` | 785 | 1186 | Exit 1, `0/1 tests passed`, `rejected` |
| `truncate` | `j-7fd9c50492b7` | 270 | 686 | `output_limited` (`stdout_bytes`), 8 B kept, ≥57 B truncated, `inconclusive` |
| `interrupt` | `j-e356829e2aaf` | 788 | 1190 | Dropped 202 admission + first events GET; 1 submission, recovered via op lookup, exit 0, `accepted` |

All 14 jobs across both hosts confirmed `cleaned_up: true`, `vm: "reaped"`, and
`slot: "freed"` on independent `GET /v1/jobs/{j}` readback. The exported `app`
binary (`b2b22dd9e6e967583f558eae72d26e568213d9347eac3820496724adbacded66`,
5,704,448 bytes) was byte-identical across repeated builds on each host and across
both ARM64 hypervisors (macOS VZ and Linux Firecracker/KVM).

## Interrupted observation and `guest_setup_failed` investigation

To test whether client disconnect causes `guest_setup_failed` on `d70b959`, we ran
additional consecutive `interrupt` trials immediately following the suite:

- **macOS VZ (`control-mac`):** 10/10 additional `interrupt` trials passed
  ([vz-interrupt-repeat.jsonl](vz-interrupt-repeat.jsonl); 11/11 total, runner
  elapsed 698–886 ms, `submissions: 1`, 0 `guest_setup_failed`).
- **Linux ARM64 KVM (`spark-3eb0`):** 5/5 additional `interrupt` trials passed
  ([kvm-arm64-interrupt-repeat.jsonl](kvm-arm64-interrupt-repeat.jsonl); 6/6 total,
  runner elapsed 762–831 ms, `submissions: 1`, 0 `guest_setup_failed`).

Across 29 native guest jobs on `d70b959` (17 VZ, 12 KVM ARM64), zero
`guest_setup_failed` aborts occurred, so `d70b959`'s per-stream failure fields
(`stream`, `errno_stdout`, `errno_stderr`, `connect_ms_*`) were not triggered.
Comparing timings against the 27 December failures (`j-47d1a7968c89` at 32.7 s and
`j-661d349134b0` at 35.4 s, when normal `pass` took 17.7 s and `build` took 41.7 s
under severe host load vs 0.7–1.6 s today) confirms that client HTTP disconnect does
not deterministically induce `guest_setup_failed`. Because PR #61 is diagnostics-only
(no guest stream connect retry), any future occurrence under extreme host load will
now be classified directly in `/var/log/hull-vm/runner.log` or the systemd journal.

## Linux systemd staging finding

The first Linux KVM attempt failed cleanly at `POST /v1/inputs` with
`stage_refused` (`not found: /tmp/forge-vm.NJUxT56x`). Inspection of
`/etc/systemd/system/hull-vm-runner.service` showed `PrivateTmp=yes` and
`ProtectHome=read-only`, making host `/tmp` invisible to the runner's staging child.
Moving Linux private staging in `qualification/hull-vm.sh` and `vm/pilot.ts` to
`$HOME/.cache/forge-vm.*` (mode `0700`) resolved this immediately. VM5 input
materialization on Linux must likewise use a private directory outside `/tmp` and
`/var/tmp`.
