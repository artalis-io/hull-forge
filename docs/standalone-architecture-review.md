# Standalone Forge architecture review

**Historical assessment.** See the [implemented session architecture](standalone-architecture.md) for the subsequent receipt fix and module changes. Source references below describe the reviewed revision.

Reviewed commit `ad36c17` on 2026-12-21. This is a source review and targeted offline check of the standalone product. It does not qualify live model behavior, isolation or confidentiality.

## Decision

Keep the agent loop, overlay and disclosure boundary. Fix receipt correctness first. Then separate session behavior from presentation and make saved work easier to retrieve. These changes can proceed without Hull or Hull-VM changes.

## Reproduced defect • A successful correction still exits as a failure

The [interactive session](../lib/project/interactive.ts#L89) emits human-readable labels. The [standalone CLI](../lib/standalone/cli.ts#L148) matches those strings to derive the answer, tool counts, error, exit code and receipt. The error survives a subsequent successful turn in the same session.

A temporary Hull test used the standalone CLI, SQLite, line mode, the existing simulated compatible stream and one writable file in a disposable overlay. No provider network request was made.

1. Complete a turn that writes one pending file. Enter `/reject`.
2. Submit 8,192 ordinary characters. The rollback notice leaves 8,097 characters available. Forge reports `Prompt too long 8097` without attempting inference.
3. Submit a short valid follow-up. The provider replies successfully. Enter `/quit`.
4. The observed receipt contained `taskOutcome: failed`, `exit: 1`, `status: failed` and the earlier prompt-length error. A control without rollback rejected an 8,193-character prompt earlier in parsing and exited successfully after the follow-up.

**Proposed contract.** Keep rejected input as a diagnostic. Report the last attempted turn and any outstanding terminal failure explicitly. A corrected successful turn should clear a recoverable input error. A failed or cancelled turn must retain its own status. Preserve all earlier diagnostics separately. Test the sequence above, quitting immediately after refusal, cancellation and a true provider error. Changing UI wording must leave machine output invariant.

## Modularity, cohesion and coupling

The existing dependency checker passed across 112 library modules, with 389 distinct internal directed file dependencies including type-only references. No file cycles were found. The network capability checks, provider separation checks, entry-profile checks and strict TypeScript check passed. A standalone stage contained 73 files including its entry. These figures describe source dependencies. They do not measure runtime calls or binary size.

**Keep these boundaries.** The [agent](../lib/agent/engine.ts#L32) receives provider, dispatcher, journal and sleep interfaces. Its static dependency closure contains no Hull runtime module. [Changes](../lib/project/changes.ts) owns approval and rollback separately from [patch serialization](../lib/project/export.ts). The [disclosure policy](../lib/disclosure/kernel.ts) and [transport](../lib/egress/transport.ts) have separate responsibilities. The [development execution interface](../lib/verification/development.ts) already provides a place for a future backend.

| Priority | Finding | Change and acceptance test |
|---|---|---|
| P0 | Terminal labels determine machine outcomes. The receipt defect above is one consequence. | Produce typed turn events and a final outcome before rendering. Reuse the existing [progress types](../lib/project/events.ts) and distinguish input rejection from attempted inference. Assert equivalent terminal and headless receipts for equivalent work. |
| P1 | [interactive.ts](../lib/project/interactive.ts) combines turn execution, checkpoint saves, review, navigation, task updates, external repair and rendering. [cli.ts](../lib/standalone/cli.ts) also creates tables and writes receipts. | Move command handling behind a session interface shared by the terminal and headless CLI. Keep SQLite writes in a receipt store. Exercise review, undo, suspension and handoff through an in-memory client with no terminal. Preserve save-before-repair ordering. |
| P1 | [Verifier input](../lib/verification/input.ts#L10) parses standalone flags and excludes unrelated options. The CLI imports verification in return. Both construct the same session origin independently. | Parse verifier-specific inputs at the host entry. Share one typed workspace identity and approved-revision reader. Require identical baseline and target decisions for review, export and verification. A new UI flag should require no verifier edit. |
| P1 | [Checkpoint input](../lib/project/checkpoints.ts#L5) is a generic record. Consumers cast fields independently and [continuation](../lib/project/continuation.ts) manually selects the fields to carry. [History decoding](../lib/project/history.ts) validates events and snapshots but leaves task-specific fields to consumers. | Decode a versioned saved task once. Make the carry policy explicit for every field. Test old records, malformed fields, target changes, pending changes and exclusion of prior grants and verification handoffs. |
| P1 | [Session ports](../lib/project/ports.ts) derive several types from implementations. [Project assembly](../lib/project/gateway.ts#L33) accepts a provider factory but also selects a concrete default and reconstructs options on session switch. | Put provider choice at the application entry. Specify the small session-facing contract, keeping type-only references where useful. Run the same resume and switch tests for both provider profiles. Preserve fresh grants and target checks. |
| P2 | The segment length is repeated in [engine](../lib/agent/engine.ts#L88), [recovery](../lib/sessions/recovery.ts#L10), history, continuation and display. | Share one segment policy and test turns 15, 16 and attempted 17. Keep independent queue, edit batch and tool-call limits separate even when their current values coincide. |

A large import count alone is weak evidence of a design problem. A CLI entry is expected to assemble many dependencies. The stronger signals here are behavior depending on UI text, repeated definitions of identity and unrelated modules having to change together. The verification and standalone directories depend on one another through different files even though the file graph is acyclic.

## Independent product sequence

1. **Trustworthy automation.** Fix the receipt bug and give terminal and headless clients the same typed outcome. Keep provider usage, operator input errors, proposed changes and verification results independently observable.
2. **Offline session recovery.** List and inspect saved work without a provider key or recapturing an identical checkout. Show the recorded baseline, selected files and drift separately. Today [lookup binds to the current selection](../lib/standalone/cli.ts#L46). Keep resume, export against the current tree and verification subject to their existing freshness checks. Never infer new write authority from historical access.
3. **Practical review.** Show separate diff hunks with line numbers, context and next/previous navigation. Keep full-review approval bound to the exact digest. Two distant edits should not require reading the intervening unchanged file. Add a read-only check for conflicts before patch handoff.
4. **Predictable startup.** Add an offline project and provider configuration check with explicit selection reasons, omitted paths, instruction budget, endpoint and model. Keep network probes explicit and separate. Repository configuration may suggest defaults but must never grant writes or silently choose a disclosure destination.
5. **Distribution and daily use.** Provide version and build identity, checksums and installation instructions for each supported target. Exercise interactive use on native Linux and a clean macOS account. [PR #10](https://github.com/artalis-io/hull-forge/pull/10) covered Linux builds and offline smoke checks. Track time to first useful change, successful recovery, human interventions and independent acceptance on pinned tasks.

Keep real build–test–repair as the next upstream-dependent milestone. The scripted external repair control demonstrates handoff mechanics. No new model campaign or enterprise runtime change is needed for the work above.
