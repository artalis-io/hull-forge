# Hull-VM #72 (`0002a4c`) Guest Image Pin Provenance

## Summary

Both `spark-3eb0` (Linux ARM64 KVM) and `control-mac` (macOS ARM64 VZ) were promoted from `d70b959` (`b852e7a4...`) to the officially qualified and merged Hull-VM PR `#72` (`0002a4c` / merge commit `2bda1b5`, guest parser hardening).

Forge's `vm/verify.ts` and `vm/pilot.ts` fail-closed `unqualified_image` guard refused jobs against the promoted hosts until provenance was independently verified against upstream `artalis-io/hull-vm` release pins and qualification records.

## Upstream Qualification & Promotion Provenance

- **Upstream repository**: `artalis-io/hull-vm`
- **Merge commit on `main`**: `2bda1b5` (`2026-12-31T03:41:12Z`, *Merge pull request #72 from artalis-io/guest-parser-hardening*)
- **Qualification commit**: `be0196a` (`2026-12-31T00:24:35Z`, *qualification: #72 (0002a4c), the guest parser hardening, on core-1, spark and the Mac*)
- **Attested release build**: GitHub Actions run `52852374421` (`0002a4c`)
- **Qualification results recorded in `be0196a`**:
  - `kvm-qual` run `52861578577`: **110/0** on both Linux hosts (`core-1` x86-64 and `spark-3eb0` aarch64)
  - `macos-system`: **131/0** (3 N/A) on `control-mac`
  - Formal proofs (`0ddc351`): dependency equivalence verified (60 blob comparisons, 0 differences)
- **Host promotion timestamps**:
  - `spark-3eb0`: installed `2026-12-31 10:16 UTC`
  - `control-mac`: installed `2026-12-31 21:05 CET` from `/Library/Hull-VM-Qual/0002a4c-prod/hull-vm-0.5.0-dev.0002a4c-darwin-arm64.tar.gz`

## Exact Artifact Digests (SHA-256)

| Artifact | Platform | Previous (`d70b959`) | Qualified `#72` (`0002a4c`) |
|---|---|---|---|
| `build-rootfs.ext4` | `mac` / `linux-aarch64` | `b852e7a4ae76378b3929a16cdcf29d1a3474968a2a4b9b7d527a09c734c36a19` | `1d3f036f89f194a4ab13ba33dfb010d791d773bef206a5b800fdf2770fb82393` |
| `build-rootfs.ext4` | `linux-x86_64` | `22543439bc671b6ccd39a314335109a8efff3973d6135a568ed6ddde2a015fa7` | `f882d24bb35932616c67955c7fe3daac3b506c1df30bccc3e69aa6a028b95326` |
| `hull-vm-runner` | `mac` (`darwin-arm64`) | `1089b8e2107e3dc781d146a3ebce554b205a748d0ed372c425a53893e386fcdb` | **Unchanged** (byte-identical) |
| `hull-vm-runner` | `linux-aarch64` | `bce01f3c2c4321bbaca3832880066836851d6495423745c90ef397bb5d96e8c7` | **Unchanged** (byte-identical) |
| `hull-vm-runner` | `linux-x86_64` | `f8f122a46f708862c0a9b5f16c53025d2dbc43a5136b635afd8af0709420b9d0` | **Unchanged** (byte-identical) |

## Verification Boundary Invariants

- Fail-closed `preflight()` `unqualified_image` check in `lib/hullvm/client.ts` is unchanged.
- No environment overrides, wildcards, or unpinned fallbacks are introduced.
- Runner binary SHA-256 verification in `scripts/vm5-verify-guest.sh` remains exact and unchanged.

## Local Smoke Verification (`control-mac`, `Darwin arm64`, VZ)

- Job ID: `j-91212211d0e0` (`input`: `i-037ef6424419`)
- Outcome: `accepted` (`passed: true`, `exitCode: 0`, `elapsedMs: 875`, `totalMs: 2110`)
- Cleanup receipt: `reason: deleted`, `vm: reaped`, `slot: freed`, `bytes_reclaimed: 12288`
- Offline suite: `hull test .` (197/197 passed), `python3 qualification/architecture.py` (171 modules passed)

