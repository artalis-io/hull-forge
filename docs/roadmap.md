# Roadmap and review gate

**Standalone track active.** The owner approved [S1](standalone.md) including persistent task state, compatible inference and feasibility review. The [enterprise checkpoint](resumption.md) at `f32743d` remains paused. No native broker integration, frontier benchmark, publication or automatic review delegation.

## S3 priority · isolated verification

Hull-VM is Forge's primary development execution backend. See the [native pilot and VM5–VM9 gates](hull-vm-integration.md). Use the existing [guest jobs protocol](jobs-v1.md) and Hull runtime primitives first. A new native execution broker in Hull is unnecessary for this path. Keep standalone inspection and editing usable without a runner.

1. Qualify the Forge client against the acknowledged protocol, including refusals and interrupted operations.
2. Stage an explicitly authorized fixture and run separate test and build jobs in disposable guests. Verify output, artifact integrity and cleanup on each target platform ([31 Dec VM4 closure](evidence/hull-vm-2026-12-31/README.md)).
3. Demonstrate a failing proposal, bounded diagnosis, approved repair and independent recheck on a real Forge assignment ([VM5 self-dogfooding](vm5-dogfooding.md)) and measure harness effectiveness against the frozen baseline ([benchmark suite](benchmark-suite.md)). Keep repository code and generated binaries off the developer host's execution path.

## Codex integration

The [live delegated editing trial](delegated-editing.md) produced one externally accepted repair and one output-budget failure. Shared [source checks](citations.md) cover standalone answers and delegated summaries. Requalify explanation accuracy and diagnosis separately before expanding the editing campaign.

[Incremental delegated editing](codex-mcp.md#incremental-delegated-edits) is opt-in. The offline two-process fixture checks combined patch retrieval, replay, cancellation, stale or corrupted input and an interrupted claim. [D4.1–D4.3](delegated-editing.md#d41d43-offline-qualification) separate response diagnostics from deterministic private proposal finalization. Both saved trials reproduced byte-identical edits and passed their pinned tests. [D4.4](delegated-editing.md#d44-live-trial-and-offline-delivery-control) passed scripted MCP delivery and external verification. [D4.5](delegated-editing.md#d45-live-delivery-2026-12-23) delivered the two-file refactor live through Codex MCP and passed 141/141 tests externally. [Private tool diagnostics](delegated-editing.md#worker-measurements) observed no failed operations. [Keel D4.6 and MCP6 C](evidence/keel-d46-2026-12-23/README.md) recorded a suspended three-file overlay that passed external checks and a separate local tool-call exhaustion. Neither delivered a patch. The D4.6 continuation passed private checks but suspended again. In MCP6, direct Codex passed external verification. Noninteractive Codex cancelled delegation before admission. Offline Codex exec admission, suspended review and selected-path controls passed. Repeat the supervised and local arms only with fresh approval. Keep the failed supervised attempt in the cost record. Keep budgets unchanged and defer further live trials until separately authorized.

[Native MCP integration](codex-mcp.md) uses shared query and delegation interfaces (MCP0), read-only native inspection (MCP1) and project registration tested with Codex (MCP2). Bounded delegation (MCP3), durable jobs with cooperative cancellation (MCP4) and explicit patch retrieval (MCP5) have local simulated-provider coverage. Claude client qualification remains separate. MCP6 needs a matched live trial measuring verified outcomes, interventions, latency and both models’ actual usage. Keep automatic review delegation disabled.

## Interactive reasoning progress · proposed

The [gateway decoder](../lib/providers/gateway.ts) accepts both `delta.reasoning` and `delta.reasoning_content`. The [collector](../lib/providers/response.ts) already treats reasoning as partial output for retry safety. Preserve that rule. The current first-delta metric can also indicate a tool fragment, so it cannot measure time to a visible answer.

1. **Measure each inference attempt.** Use a monotonic clock from request start. Record independent offsets for first nonempty reasoning, first visible answer text and validated stream completion. Leave absent milestones unknown, including answer time for tool-only rounds. Mark cancellation and failure separately. Show provider-reported token counts as available. Today the collector accepts one usage frame. Keep counts pending on final-only streams and validate any future incremental usage separately before enabling it. Never sum cumulative snapshots or label character counts as tokens.
2. **Add an interactive view.** Show a collapsed Thinking indicator with elapsed time, refreshed at a bounded rate during quiet periods. Allow expansion for timing and usage. Offer a separate session-only opt-in for provider-supplied reasoning text on an interactive terminal. Warn that terminal recording can capture displayed text. Check input responsiveness during streaming before promising a mid-stream toggle. Provide a pre-turn setting while asynchronous stdin remains unavailable.
3. **Keep text ephemeral.** Supply an optional terminal-only observer at the validated delta boundary. Render untrusted text as bounded, sanitized plain text in a transient pane. Clear it on collapse, request change, cancellation, error and completion. Keep it outside answer buffers, messages, prompts, event journals, SQLite, replay, logs, receipts, editor output and MCP. Leave the observer absent for headless clients and workers.
4. **Verify before enabling.** Use injected streams and a fake clock for both aliases, mixed deltas, late or absent usage, fragmented parallel calls, tool continuation, malformed termination and cancellation after reasoning alone. Assert no partial dispatch or retry. Exercise the pseudo-terminal collapsed and opted in, including resize and cancellation. Check a unique reasoning marker appears only in the opted-in pane. Run the native MCP inspection and jobs fixtures with simulated delegation and check results, stored state and logs for marker absence.

Planning only. Live Mistral qualification requires separate authorization. No deployment, policy, budget or infrastructure changes are proposed.

## Standalone hardening

H1–H4 are active in Forge. [H5–H8](standalone-hardening.md#h5--terminal-review) add terminal navigation, explicit session continuation, a scripted external repair control and native Linux CI. Live autonomous repair remains open. [Initial hardening results](standalone-hardening.md) include native navigation checks and measured read-page costs. Keep execution budgets unchanged, planning and reuse opt-in and live optimization campaigns deferred. [S2 review](evidence/standalone-live-2026-12-20/s2-review.md) and [matched results](evidence/standalone-live-2026-12-20/s2-matched.md) are the baseline. The autonomous repair trial depends on qualified Hull-VM input materialization, execution and acceptance.

| Priority | Workstream | Acceptance gate |
|---|---|---|
| P0 | H1 · Architecture | Audit dependencies, remove duplicated limits and isolate navigation from inference and storage. |
| P0 | H2 · Large instructions | Resolve scoped guidance, inspect sections, preserve mandatory text and refuse insufficient budgets explicitly. |
| P0 | H3 · Repository intelligence | Qualify definitions, references, caller hints, dependencies and impact against pinned TypeScript, JavaScript and C samples. |
| P0 | H4 · Tool-result economics | Bound retrieval, preserve revision and continuation semantics and measure bytes on identical reads. |
| P1 | H5 · Terminal | Qualify keyboard navigation, review, recovery, status and session browsing in daily use. |
| P1 | H6 · Reliability | Exercise 100 turns, compaction, interruption, migration, replay and resource bounds. |
| P1 | H7 · External verification | Demonstrate a revision-bound failure, explicit repair handoff and independent recheck with no implicit execution grant. |
| P2 | H8 · Linux | Build and exercise the standalone binary on ARM64 and x86-64. |

## Product milestones

| Milestone | Gate |
|---|---|
| S1 · Standalone | Single native CLI, overlay, persistent task state and reviewed multi-file export with an independent local model. [Live pilot](evidence/standalone-live-2026-12-20/README.md) demonstrated guided editing. [One autonomous refactor](evidence/standalone-live-2026-12-20/envelopes.md) passed external checks. Historical repair remains open. |
| S1 parallel | [Filesystem and host execution findings](standalone.md#platform-findings). No runtime change. |
| S2.1 · Active | Deterministic edits. A batch changes every intended overlay file or leaves all revisions unchanged. |
| S2.2 · Active | Persistent engineering tasks. Resume after compaction and interruption with constraints, evidence, decisions, blockers and open obligations intact. |
| S2.3 · Active | Context planner. Demonstrate token savings with unchanged acceptance and correct invalidation on matched live tasks. Keep reuse opt-in. |
| S2.4 · Active | Terminal experience. Make progress, steering, diffs, approval and recovery usable in daily sessions. |
| S2.5 · Active | External verification. Bind independent diagnostics to an approved revision and demonstrate a repair followed by a fresh external check. |
| S2.6 · Active | Repository intelligence and instructions. Measure navigation and instruction fidelity on Forge, Hull and Keel. |
| Checkout application · deferred | Conflict detection, partial application and recovery require a separate filesystem contract. |
| S3 · Daily engineering | Independently verified build, test, diagnosis and repair through Hull-VM |
| S4 · Context engineering | Demonstrate better acceptance or lower cost on paired assignments |
| S5 | Additional providers, extensions, parallel work and routing |

[Offline navigation checks](standalone-s2.md#offline-navigation-checks) cover three pinned repository samples. The [fixed-history replay](evidence/standalone-live-2026-12-20/s2-replay.md) reduced serialized bytes, while the paired live run consumed more tokens. Instruction adherence and daily terminal usability remain open.

[S2 operator guide](standalone-s2.md) describes the initial slices. Keep checkout writes and host execution outside S2. Run the historical repair only with fresh authorization, fixed budgets and independent grading. Compare accepted tasks, interventions, usage and elapsed time. The B1 allowance was the smallest successful one on the refactor. B3 used the fewest measured tokens.

See the [original assessment](standalone-harness-plan.md) for the pre-S1 baseline.

**Current state** · P0 approved. [P1 pilot](p1-qualification.md) qualified on macOS ARM64. [P2](p2-qualification.md) adds native Linux and single-family live qualification. The [P3 disposable job contract](jobs-v1.md) is agreed. Process-backend jobs are available upstream. Native guest qualification remains pending. No upstream change, release, merge or tag is authorized by this plan.

The [saved project pilot](project-pilot.md#saved-coding-sessions) now has [synthetic live qualification](project-qualification.md) on macOS ARM64. The full crash matrix and isolated job gates remain open.

## Broker-only execution gates · paused

The [signed Level 1 receipt](evidence/mediation-review-2026-12-20/qualification.md) records the scope accepted for M1–M5 at `a3ac11d`. Freeze nonessential Forge features until the broker-only profile is qualified. Automatic review delegation stays disabled. Frontier benchmarking remains deferred.

| Stage | Gate |
|---|---|
| L2.1 · [Capability contract](inference-capability.md) | [Independent review](evidence/inference-contract-2026-12-20/README.md) passed for the offline specification. Accepted within the offline scope. |
| L2.2 · [Independent broker](hull-inference-broker.md) | Offline core accepted. First upstream dependency is Hull-authenticated application and instance identity. Production record and credential sources remain pending. |
| L2.3 · [Restricted profile proposal](hull-execution-identity.md) | Bind application, artifact, instance and granting authority to a Hull-authenticated channel. [Admission and recovery](admission-recovery.md) are modeled offline. Design accepted. Native integration is paused. |
| L2.4 · [Platform qualification](native-qualification.md) | Independent native evidence of permitted broker traffic and denied direct communication |
| L2.5 · Hull-VM | Signed native offline jobs on both Linux architectures |
| L2.6–L2.7 · Composition and confidentiality | Establish runtime correspondence and define the end-to-end observation model before broader claims |

See the [platform design](platform-mediation.md) for ownership and trust premises. L2.1–L2.4 can proceed independently of native guest execution.

## Development supervision workstream

**Goal** — A supervising model should be able to choose a task, inspect just enough evidence, delegate a bounded change, and decide whether to accept the result. Forge owns the workflow and project state. The supervisor can run in Codex, Claude Code or another MCP client. The inference provider for a worker is a separate choice.

This implementation order fits within the existing P0–P7 release gates. The first two steps can run entirely offline. [Setup and protocol examples](supervision.md) cover the current implementation.

| Order | Deliverable | Acceptance gate |
|---|---|---|
| 1 · Hull adapter | An operator captures selected Hull project facts and a source snapshot. Keep application loading outside the server. | Exercise real Hull output, refuse unsupported validation targets and project only selected fields. Track captured, empty and unavailable evidence separately. |
| 2 · Forge MCP server | A native stdio server offers compact project status, planning evidence, Hull facts and proposed change summaries. | Negotiate with an MCP client, bound every response, reject ungranted operations and stale patches, and verify that no model call or checkout mutation occurs. |
| 3 · Budgeted delegation | Give one worker an explicit task, file subset, tool grants and a deadline. Use the existing turn controller for steering and cancellation. Return a proposed patch reference, usage and unresolved questions. | Record task IDs and idempotency keys. Exercise duplicate delivery, cancellation, child failure and budget exhaustion. Count supervisor and worker tokens separately. Never let a worker expand its scope or approve its patch. |
| 4 · [Offline model routing](model-routing.md) | Replay matched outcomes and preview a local worker recommendation for an exact capability profile. | Replay the same tasks against a fixed baseline. Require approval before changing destinations. Publish pass rate, retries, latency, input and output tokens and cost per accepted task. Disable routing where savings or quality are unproven. |
| 5 · Hull-VM verification | Bind a P3 disposable build or test job to the proposed snapshot digest. Return bounded diagnostics and artifact references. | Require the [job acceptance evidence](jobs-v1.md) and real runner qualification. Reject stale evidence. No host execution fallback. Keep final review independent of verification. |

**Dependencies.** Steps 1 and 2 share a versioned capture contract. Step 3 requires a separate execution profile and a nonblocking control channel. The current read-only server cannot accept live steering during a blocking request. Step 4 runs offline. Live execution requires gateway-enforced deployment identity. Automation requires independent paired qualification. The read-only allocator resolves captured evidence or advises supervisor work and explicit delegation. [Local workflows](workflows.md) persist claims, dependencies and verdicts and compare measured costs. The [supervisor CLI](supervisor.md) binds workers to steps and meters returned evidence. The [first matched trial](supervisor-benchmark.md) found lower token use but two losses on seeded reviews. The [disclosure pilot](disclosure.md) records supervisor worker requests and checks a status-only projection offline. The [typed review contract](delegation.md#typed-review-contract) distinguishes completion from independent acceptance. [Level 1 mediation](disclosure.md) adds a mandatory inference boundary, per-attempt receipts, revocation, offline profile checks and a five-property abstract model. Independent Level 1 review passed conditionally. Defer the larger matched corpus until the broker-only profile is qualified. Level 2 platform isolation and restricted noninterference remain pending. Runner qualification can proceed independently. Connect step 5 to step 3 through task IDs and snapshot digests, independently of model routing.

**Evaluation.** Start with three fixed tasks — locate a cross-file caller, explain a Hull route, and assess a proposed change. Compare whole-snapshot prompting with the compact workflow on identical inputs. Record tool schema bytes, result bytes, model-reported tokens, calls, correct locations and missed changes. Include capture and retry costs. A smaller serialized response alone cannot establish lower inference cost.

**Local evidence, 20 December 2026.** Steps 1 and 2 have working read-only implementations. On macOS ARM64 with Hull 0.30.3, the [SDK check](../qualification/mcp-sdk.sh) used Python MCP 1.30.0 and protocol 2025-11-25. For the `projectContext` lookup in `lib/project`, the 82,801-byte importer output produced a 259-byte first planning result with the correct definition and caller. The test excluded protocol framing and model usage. [Step 3](delegation.md) now runs a single worker through a separate CLI or embedded controller. Simulated streams cover probe and retry accounting, scope, steering, cancellation, timeout, replay and withheld proposals. Live cost and quality measurements remain open. Steps 4 and 5 remain planned.

## Decision record and open questions

| Decision | Recommendation | Consequence |
|---|---|---|
| Pilot profile | P1 uses Hull 0.30.3, one operator, one approved fixture read, no host process authority | Exercises orchestration immediately. No untrusted coding until P3 |
| psi differences | Accept no Lua eval, command credentials, ambient shell or project-loaded code. Defer OAuth, image and terminal parity by feature | Compatibility is measured per matrix row |
| Persistence | SQLite event journal plus ancestry and derived projections, redacted export and inert replay. Set retention and recovery ownership before deployment | JSONL interchange is a separate migration decision |
| Model disclosure | Prefer Herding Sparks, require explicit local provenance or approval for remote processing and positive tool evidence | Ambiguous models run without tools or are refused |
| VM ownership | Hull-VM owns disposable job execution. Forge owns its adapter and workflow policy | Require Forge consumer conformance and native end-to-end evidence. No host fallback |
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
