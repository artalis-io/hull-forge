# VM4 pinned runtime review · 27 December 2026

**Partially qualified.** The original [VZ observations](README.md) and
[negative outcomes](final.jsonl) remain in the record. The original
[hash list](files.sha256) identifies the earlier Mac-only sources.
The [new manifest](pinned.sha256) covers the cross-platform launcher
and the unchanged workload. No new VM4 model calls, VM5 work, upstream
edits, service restarts or privilege changes were made by Forge.

## Revisions and scope

Forge branch base `4cfa2b49b034edcd61c6a24c5ce660cd19a966cb` has the
same tree as `481c6a604ecdeb7105a98eddbc7eb81beda39fa4`.
Hull v0.30.6 is `f473269e78d2e17a1e3733d1b5215d4381cbfc44`.
The release feature installer verified the signed checksum manifest.
Both client binaries matched it. The Linux hash also matches Forge CI.

| Client | SHA-256 |
|---|---|
| macOS ARM64 | `a328507404bdc978db539fa270a0f09587460daf7869f1339abd8baf060773b2` |
| Linux x86-64 | `49c1c56296e7394df96a4b9ce86d9107941be26ed491061b0dc400d4cc2fa30b` |

Hull-VM local source `b98b9b1ac972dc9346c60de447aeec00645b2d45`
and upstream main observed at `bc31afb2006ebca746759a36a0edbccfbcd8573a`
have the same jobs.md blob `b45bfbab778bf386f0e61a5e399eaa70fa3d3b5b`.
The installed candidates require separate provenance checks. Bundle
attestation binds files to a source and workflow. It cannot attest a
running process or prove which file a previous process mapped.

## Mac qualification and reliability handoff

The installed runner, sandbox helper, VZ helper, kernel and build rootfs
hashes in [the first report](README.md) matched the corresponding actual
archive members of the attested Darwin ARM64 bundle
`a44327ad0a9e1ec9668b605fca027a118eae647daeba75857a47bdbc4665a735`.
Verified with `gh attestation verify` for artalis-io/hull-vm at
`e0ad137fb7ff0c952eb4e614d5643789e3870372`,
[release workflow 52078104391](https://github.com/artalis-io/hull-vm/actions/runs/52078104391/attempts/1).
The CLI version 0.5.0 alone does not identify this candidate.

| Interrupted trial | Consumer reconciliation | End-to-end guest execution |
|---|---|---|
| j-47d1a7968c89 | Passed, one POST, read-only recovery, cleanup confirmed | Failed, aborted at 32659 ms, no output |
| j-661d349134b0 | Passed, one POST, read-only recovery, cleanup confirmed | Failed, aborted at 35416 ms, no output |

Both returned `guest_setup_failed` and an inconclusive engineering verdict.
The client discarded the submission response and the first event response
after headers. These were client disconnects. Neither trial asserts a
runner crash or server-side replay. The failed final assertion is retained.

[Hull-VM PR #57](https://github.com/artalis-io/hull-vm/pull/57) moves
listener registration before guest start. **The matching Mac bundle already
contains that change.** Do not assume the previous listener race caused
either failure. For the separate investigation correlate operation IDs and
cleanup times from [readback](readback.jsonl) with the actual helper identity,
guest setup step and stream connection timing. Compare connected and
disconnected jobs under comparable load. Do not copy raw guest output into
public issues. Require successful guest tests, one submission, a consistent
terminal record and confirmed cleanup on VZ to close this gate.

The pinned client ran 183/183 Forge tests including 9/9 consumer controls,
the 166-module architecture check and the complete offline mediation script.
The staged profile independently passed 9/9 and refused the wrong platform
flag. A missing socket prevented the first read-only check on both client
versions. After the socket returned, 0.30.6 verified live VM capabilities
and read the [three retained records](pinned-vz.jsonl). No new VZ mutation
was attempted during separate runner maintenance. This rechecks live
HTTP-over-Unix reads, not a complete fresh native VZ run with the pinned client.

## Linux preparation

The documented core-1 alias resolved as rtx-85b4, Linux x86-64
7.2.15-76070215-generic. KVM and an active system runner were present.
The system socket is mode 0660, owned by root and group hull-vm.
The SSH principal lacks socket access. The only enrolled group member
observed was hvqual. No ACL, group or service changes are needed or permitted.
A private staging run on the SSH account verified all four fixture hashes
and passed 9/9 offline controls with the pinned Linux binary. The first
transfer had no owner execute bit. It was added only to the independently
hash-verified temporary Hull release. Neither guest source nor any generated
executable was invoked on the host.

| Core-1 installed file | SHA-256 |
|---|---|
| hull-vm-runner | `7eeaccd002f6526476f9386d58aa3769b7a3848375dc205b41ae1b1acf8f81f9` |
| firecracker | `b33f46cd6d88834cf6a4f8d184f08f219809c636236bffd286d233a60602a2ba` |
| jailer | `ddadbaa15b5c942271a83b7040ca7259c8ccf92a9e08d44cce0b86fa407ba460` |
| vmlinux | `8c29c59b43ee4c4f741626f96f91dc9de7c8361ae828b045281f786e2cc142d6` |
| build-rootfs.ext4 | `d8d4aad552601f651561af51a0ef321966fc9553d4577dab5f74647996defc71` |

[Workflow 52078101823](https://github.com/artalis-io/hull-vm/actions/runs/52078101823)
at `15ea2a35a9f1ab58bbb75d76e5a03249ab5e9802` produced the attested
Linux archive `1a9f6ecb42de5b7a3c41492a1955b3866ab85577c407da0f30b547686dc44d33`.
Its guest image and kernel matched, but its runner started with
`71de4c72`. That archive alone cannot establish the installed runner revision.

The **matching** Linux x86-64 bundle is
`be421691ef3bf1e651f7e05d857c568f4141275dcfe7d0a7860fd67021262ca2`.
Its GitHub attestation verified against the same source
`e0ad137fb7ff0c952eb4e614d5643789e3870372` and workflow 52078104391 as
the Mac. Actual runner, kernel and guest archive members matched the
installed hashes above. The attested bundle's listed Firecracker and jailer
hashes matched the installed binaries. Recheck pins immediately before
running. Do not copy a newer binary or change system policy to match this test.

## Review and next gate

Implementation inspection traced both launcher flags through the same
driver. Platform selection changes only the platform-specific runtime,
socket, backend, runner and guest pins and temporary directory/nonce
facilities. Review the [launcher](../../../qualification/hull-vm.sh),
[driver](../../../vm/pilot.ts) and [conformance matrix](../../hull-vm-integration.md).
The script checks fixture digests before runner use. The operator must use
a trusted client directory, never an arbitrary repository's launcher.
The synthetic process holds a one-use grant. No inference provider,
application checkout, shell or host build backend is exposed to the guest.
The code does not establish durable controller recovery or cryptographic
caller identity. Independent source review remains open.

| Gate | Mac VZ | Core-1 KVM |
|---|---|---|
| Pinned consumer tests | 9/9 | 9/9 |
| Pinned live transport | Discovery and retained status GETs | No socket access from SSH principal |
| Four native refusals, pass, build, cancellation, failure, truncation | Prior 0.30.3 cases met expectations | Pending |
| Interrupted observation | Both reconciled, both guest executions aborted | Pending |
| Native artifact and cleanup evidence | Digest and cleanup confirmed in original run | Pending |

After operator approval, run `sh qualification/hull-vm.sh --authorize-synthetic-kvm`
under the existing unprivileged enrolled identity with the pinned Hull
binary on PATH. Require the system socket, Firecracker with jailer,
the stated guest digest, identical seven mandatory controls, the same
four refusal reasons and six cases, one submission per job and exact
cleanup readback. A guest abort fails the execution gate even when the
client recovers perfectly. Verify the Linux artifact against its own
reported length and SHA-256. Do not require byte equality across ISAs.
Stop on unknown outcome and reconcile by recorded operation ID before any
new work. Retain all failures and verify post-delete export and cursor
refusals. Never use native host execution as an alternative.

VM5 is closed pending successful platform-specific qualification,
independent review, explicit approval, protected oracle and input grants,
fresh authorization for changed overlays, confirmed cleanup and separate
authorization for any inference disclosure. Linux may advance separately
once it qualifies. A Linux pass cannot close the VZ issue.
