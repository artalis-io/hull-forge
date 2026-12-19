# Hull Forge

**A sovereign AI agent harness, built on Hull.**

## P2 Herding Sparks pilot

[Implementation and live evidence](docs/p2-qualification.md) · [Protocol matrix](docs/herding-sparks-integration.md#p2-compatibility)

Run `./qualification/herding.sh` from the checkout to test the adapter with simulated HTTP streams, build the separate `forge-hs` executable and check that it rejects empty credentials. This check needs no gateway account. The default `app` stays offline.

For an authorized gateway, set `HSCLI_API_HOST` to its lowercase DNS name without a scheme, port or path. The client uses HTTPS on port 443. Supply the key on standard input. Keep it out of command arguments.

```sh
./forge-hs --hs --models
./forge-hs --hs --turn MODEL_ID "Reply briefly"
```

Replace `MODEL_ID` with a discovered model. Repeating `--turn MODEL_ID "prompt"` shares history across turns, including when switching models. Use only a deployment approved for all prompts, history and results. The client rejects advertised cloud and automatic routes. A missing route header cannot establish where inference ran.

Tools default to off. `--tools` first sends an echo probe. Add `--approve-read` for one read of `fixtures/read.txt` or `--approve-session-read` for repeated reads. The gateway receives tool results and the JSON transcript can contain fixture data. `--max-output` and `--max-context` bound generation and estimated context. `--timeout-ms` defaults to 180000. Deadline expiry exits 124. Cancellation before headers can still leave upstream work running.

Use a trusted checkout. See the [reproduction procedure](docs/p2-qualification.md#reproduction) for scripted trials.

## P1 headless pilot

P0 approved. The P1 driver runs a two-turn scripted session with one optional filesystem read. Hull 0.30.3 is the sole application runtime. The executable has no network, process, credential or write grant. Use a trusted checkout and keep the external fixture under the application directory. The transcript includes fixture content.

```sh
hull app.ts -- --approve-read
hull test .
hull build .
./app --approve-read
./app
./app --slow --approve-read
```

The flag approves one read of `fixtures/read.txt` up to 4096 bytes. Omitting it records a denial and returns that result to the scripted provider. The slow option creates an interruption window for Ctrl-C. Output is a JSON event per line. A completed conversation exits 0 even if a tool was denied. Failure exits 1, invalid flags 2 and cancellation 130. Session IDs and timestamps vary. Conversation behavior is deterministic for a fixed fixture.

[Qualification and limits](docs/p1-qualification.md) · [Parity evidence](docs/upstream-parity-matrix.md#p1-comparisons) · [Build investigation](docs/build-environments.md) · [Hull-VM proposal](docs/hull-vm-workspace-proposal.md) · [P2 proposal](docs/p2-proposal.md)

The macOS ARM64 pilot passed source and standalone checks. Linux ARM64 and x86-64 cross-builds succeeded. The [P2 report](docs/p2-qualification.md) adds native Linux evidence for the signed baseline. Live inference, durable sessions, general filesystem operations, guest execution and interactive interfaces are outside P1.

## Approved P0 engineering report · 19 December 2026

1. **Feasibility is partial.** Hull 0.30.3 ran and packaged a TypeScript CLI probe using SQLite on macOS ARM64. Its HTTP, SSE, terminal and capability APIs justify a headless pilot. Full isolated coding, cancellation at every phase and production deployment remain unqualified.
2. **Direct ports** include psi's turn coordinator, queue rules, message projection, tool schemas, result ordering, retry classification, prompt assembly, compaction planning and branch traversal. Replace C-bound I/O and Lua hooks at the boundary. See the [inventory](docs/upstream-psi-inventory.md) and [parity matrix](docs/upstream-parity-matrix.md).
3. **Hull gaps** include cancelling an outbound request before headers, released server stream flow control, terminal width measurement and qualified isolation for third-party code. Native alternatives cover several missing Web globals. See the [register](docs/hull-runtime-gaps.md).
4. **Hull-VM** has signed staging, isolated app runs, quotas, brokered egress, stop and recovery by cleanup. It lacks a durable coding workspace and a structured guest process service. This blocks P3 and P7. See the [runner review](docs/hull-vm-integration.md).
5. **Herding Sparks** exposes authenticated discovery, budget hints, streaming chat, usage, admission errors and policy-dependent routing. Verify tool support per deployment. Fleet and direct node health differ. See the [protocol review](docs/herding-sparks-integration.md).
6. **Smallest useful path** is a one-shot Hull CLI, scripted provider, one bounded read of an approved fixture, a call-specific decision, a recorded result and a final response. Then replace only the provider with a qualified gateway model. No host process grant is needed.
7. **Decisions requested** include the initial authority profile, SQLite and trace semantics, remote data routing, VM protocol ownership, distribution licensing and which psi differences to accept. See [architecture](docs/architecture.md) and [threat model](docs/threat-model.md).
8. **Sequence** and exit criteria are in the [roadmap](docs/roadmap.md). The [qualification plan](docs/qualification-plan.md) records the two runtime probes and separates synthetic evidence from future real integrations.

## Source baseline

GitHub main revisions checked on the review date, except where specified. Paths throughout the review are relative to the named repository. Some checkouts were on development branches. Inspection used Git objects and compared changed paths to remote main without updating upstream worktrees.

| Repository | Revision and evidence |
|---|---|
| [siraben/psi](https://github.com/siraben/psi/tree/6ff49a026dac702227338a3983e4b0e8b4971fd6) | Fresh HEAD pin `6ff49a026dac702227338a3983e4b0e8b4971fd6`, Lua, C and tests |
| [artalis-io/hull](https://github.com/artalis-io/hull/tree/v0.30.3) | Target v0.30.3 `45544e3b88491d32d61f0980195b1d47da05400a`. Main `505d9e2a0b08946b8fb7e80591ce80cab03cfb56` has the same types/hull tree. Local feat/web-text-encoder is excluded from release assumptions |
| [artalis-io/keel](https://github.com/artalis-io/keel) | Main `271234e55fc2f52890427ed536103f5f4c1fc863`. Hull tag pins `bedc7c63b9cb8f41ef56271981c33661e6aff804`. Compared HTTP client headers, no direct dependency |
| [artalis-io/hull-vm](https://github.com/artalis-io/hull-vm) | Main `b898b915d5e25de38652bfc3a291188add0b1706`. Inspected `3cfde704`, matched runner, guest and CLI via tracking main `500277d3`. Differences concern qualification and docs |
| [herdingsparks/herding-sparks](https://github.com/herdingsparks/herding-sparks) | Main `507d43f8c03fb5496c532c7dab9e83c68707859b`. Inspected `0700fdc7` from the herdingsparks.com checkout. Only provisioning/releases changed |
| [herdingsparks/hscli](https://github.com/herdingsparks/hscli) | Main `45d134e0a6876f02683e3bb8829f56d5ffd0dbb6`. Client lib and commands compared via `aed8d16d` |
| [herdingsparks/hsctl](https://github.com/herdingsparks/hsctl) | Main `e2fb648917e74cf52e0b104dfc90d92b6651a58c`. Inspected unchanged lib/infer.ts via `b83b4486`. Operator tooling is outside the agent |

The gateway and fleet worker live in the Herding Sparks monorepo. The client repositories are separate. Access to these sources may require organization membership. The local Hull, Hull-VM and Keel repositories are siblings of Forge.

psi is MIT licensed, © 2026 Ben Siraphob and © 2025 Mario Zechner. The [inventory includes the full notice](docs/upstream-psi-inventory.md#upstream-license). Preserve it with derived code and distributions. Forge licensing is open for review.
