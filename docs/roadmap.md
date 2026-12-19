# Roadmap and review gate

**Current state** · P0 approved. [P1 pilot](p1-qualification.md) qualified on macOS ARM64. [P2](p2-qualification.md) adds native Linux and single-family live qualification. The [P3 disposable job contract](jobs-v1.md) is agreed. Runner implementation is pending. No upstream change, release, merge or tag is authorized by this plan.

The [saved project pilot](project-pilot.md#saved-coding-sessions) now has [synthetic live qualification](project-qualification.md) on macOS ARM64. The full crash matrix and isolated job gates remain open.

## Decision record and open questions

| Decision | Recommendation | Consequence |
|---|---|---|
| Pilot profile | P1 uses Hull 0.30.3, one operator, one approved fixture read, no host process authority | Exercises orchestration immediately. No untrusted coding until P3 |
| psi differences | Accept no Lua eval, command credentials, ambient shell or project-loaded code. Defer OAuth, image and terminal parity by feature | Compatibility is measured per matrix row |
| Persistence | SQLite event journal plus ancestry and derived projections, redacted export and inert replay. Set retention and recovery ownership before deployment | JSONL interchange is a separate migration decision |
| Model disclosure | Prefer Herding Sparks, require explicit local provenance or approval for remote processing and positive tool evidence | Ambiguous models run without tools or are refused |
| VM ownership | Hull-VM owns disposable job execution. Forge owns its adapter and workflow policy | P3 awaits runner and guest acceptance. No host fallback |
| Runtime priorities | Request pre-header cancellation and bounded server disconnect handling first. Qualify terminal and worker gaps separately | Defer unsupported profiles rather than broadening manifest grants |
| Distribution | [AGPL-3.0-or-later or commercial agreement](../LICENSING.md). Preserve psi MIT notices and review runtime, runner and guest terms before packaging | Component licensing remains separate |
| Product scope | Approve versioned local HTTP and web profile plus evaluation as Forge additions. Keep contracts provisional | No multi-tenant deployment or public API freeze |

## Stage criteria

| Stage | Deliverable | Exit gate |
|---|---|---|
| P0 | Source map, architecture, two feasibility probes and risk register | Maintainer review records accepted differences, blockers and initial profile |
| P1 | Headless TypeScript loop, scripted adapter, mock execution, central authorization and one-shot test driver. Add an explicitly granted native fixture read | Q1–Q4 scripted cases pass with bounded retries, interruption and exactly one approved read. Denial runs nothing |
| P2 | Herding Sparks discovery, capability checks, budgets and streams. Replace the scripted provider in the same fixture trial | Q2 and Q5 real model response and structured tool round trip, refusal and cancellation evidence. Unverified routes stay disabled |
| P3 | [Disposable jobs](jobs-v1.md), controlled transfer and structured output | Q6 passes on real hardware for each claimed profile. Requires a qualified runner |
| P4 | [SQLite pilots](session-pilot.md) for scripted and gateway turns, branching, manual and automatic compaction, overflow recovery and replay | Q7 crash matrix passes, no repeated effect, differential evidence published with deviations |
| P5 | [Line-oriented CLI pilot](session-pilot.md#interactive-sessions), full terminal, authenticated web UI and versioned API | Q8 demonstrates shared decisions, bounded streaming, resume, cancellation and safe rendering |
| P6 | Pinned builds, installation and operations guides, developer guide, distribution and security review | Q4, Q6, Q8 and Q9 pass per supported platform, notices and reproducibility evidence complete |
| P7 | Use Herding Sparks and a real isolated workspace for a scoped Forge or Hull engineering issue | Q10 live trace, independently applied patch and passing clean verification. Human review before integration |

Open separate proposals for upstream work after review. Keep gateway scheduling, image management, privileged launch and networking with their current owners. A blocked profile remains explicitly unsupported. See [qualification cases](qualification-plan.md) and [threat model](threat-model.md).
