# Approved P0 engineering report · 19 December 2026

1. **Feasibility is partial.** Hull 0.30.3 ran and packaged a TypeScript CLI probe using SQLite on macOS ARM64. Its HTTP, SSE, terminal and capability APIs justify a headless pilot. Full isolated coding, cancellation at every phase and production deployment remain unqualified.
2. **Direct ports** include psi's turn coordinator, queue rules, message projection, tool schemas, result ordering, retry classification, prompt assembly, compaction planning and branch traversal. Replace C-bound I/O and Lua hooks at the boundary. See the [inventory](upstream-psi-inventory.md) and [parity matrix](upstream-parity-matrix.md).
3. **Hull gaps** include cancelling an outbound request before headers, released server stream flow control, terminal width measurement and qualified isolation for third-party code. Native alternatives cover several missing Web globals. See the [register](hull-runtime-gaps.md).
4. **Hull-VM at P0** has signed staging, isolated app runs, quotas, brokered egress, stop and recovery by cleanup. It lacks a durable coding workspace and a structured guest process service. This blocked P3 and P7 at P0. The [current integration](hull-vm-integration.md) uses disposable jobs.
5. **Herding Sparks** exposes authenticated discovery, budget hints, streaming chat, usage, admission errors and policy-dependent routing. Verify tool support per deployment. Fleet and direct node health differ. See the [protocol review](herding-sparks-integration.md).
6. **Smallest useful path** is a one-shot Hull CLI, scripted provider, one bounded read of an approved fixture, a call-specific decision, a recorded result and a final response. Then replace only the provider with a qualified gateway model. No host process grant is needed.
7. **Decisions requested** include the initial authority profile, SQLite and trace semantics, remote data routing, VM protocol ownership, distribution licensing and which psi differences to accept. See [architecture](architecture.md) and [threat model](threat-model.md).
8. **Sequence** and exit criteria are in the [roadmap](roadmap.md). The [qualification plan](qualification-plan.md) records the two runtime probes and separates synthetic evidence from future real integrations.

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

psi is MIT licensed, © 2026 Ben Siraphob and © 2025 Mario Zechner. The [inventory includes the full notice](upstream-psi-inventory.md#upstream-license). Preserve it with derived code and distributions. Licensing was undecided at P0. See the [current terms](../LICENSING.md).
