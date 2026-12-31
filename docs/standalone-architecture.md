# Standalone Forge architecture

The terminal, headless CLI and [local editor protocol](editor-stdio.md) use the same [session API](../lib/project/session.ts). The [stdio adapter](../lib/standalone/stdio.ts) handles request framing and correlation. The launcher supplies the session request and patch formatter.

## Session ownership

```text
Terminal commands    Headless CLI    Editor client
        |                 |                |
        +------------ Session API ---------+
                       |       |
                 Agent runtime |-- Workspace and review
                               |-- Verification exchange
                               +-- Checkpoint store
```

[Standalone assembly](../lib/standalone/cli.ts) chooses the endpoint, provider, session origin and persistence adapters. [Project runtime](../lib/project/runtime.ts) assembles the engine, dispatcher, context, task projection and journal. The session consumes [runtime ports](../lib/project/ports.ts) and a [session store](../lib/project/checkpoints.ts). An injected factory supplies the provider. The older snapshot and delegation profiles keep their own [gateway assembly](../lib/project/gateway.ts).

The [session contract](../lib/project/session-api.ts) separates lifecycle from five focused interfaces. A headless caller needs only `begin()`, `closed` and `result()`. Pass a client helper just the interface it consumes.

| Interface | Session member | Responsibility |
|---|---|---|
| Turns | `turns` | Submit, compact, select tools and observe turn limits |
| Workspace | `workspace` | Inspect the overlay, expand prompts and read context |
| ChangeReview | `changes` | Preview, review, approve, roll back and obtain an approved patch |
| Tasks | `tasks` | Read or update persistent engineering notes |
| Checks | `checks` | Read verification state, exchange reports and request a repair |

These are internal TypeScript contracts. The editor wire protocol stays at v1. The session owns operation ordering, cancellation and save boundaries.

| Responsibility | Owner | Contract |
|---|---|---|
| Turn lifecycle | [Session](../lib/project/session.ts) | Call `begin()` once. Submit prompts while idle. Failed and cancelled sessions close. Resume from a saved boundary. |
| Presentation | [Terminal commands](../lib/project/interactive.ts) and [live terminal](../lib/project/terminal.ts) | Render typed notices and progress. Steering and cancellation are explicit actions. The engine promise supplies the turn result. |
| Repository | [Capture](../lib/standalone/workspace.ts), [snapshot](../lib/project/snapshot.ts) and [inspection](../lib/project/inspection.ts) | Capture selected inputs once. Inspect current overlay content without provider calls. |
| Review | [Changes](../lib/project/changes.ts) and [saved review](../lib/project/saved.ts) | Previewing a file grants no approval. Full review and current write grants are required. Export and verification use the same [revision view](../lib/project/revision.ts). |
| Task and recovery | [Task state](../lib/project/task.ts), [recovery](../lib/sessions/recovery.ts) and [SQLite store](../lib/project/store.ts) | Operator notes survive compaction. Checkpoint versioning preserves origin identity and reads unversioned sessions. A failed save closes the session. |
| Verification | [External exchange](../lib/verification/external.ts) and [host input](../lib/standalone/verifier.ts) | A reported check is untrusted. Persist an explicit repair handoff before starting inference. Host configuration checking runs in its own application. |
| Run accounting | [Run receipts](../lib/standalone/runs.ts) | Use typed results and measured provider segments. Keep raw answers and patch bodies out of the accounting table. |

## Verification boundary

The runtime supplies a [VerificationBackend](../lib/verification/backend.ts) and retains the selection across branch switches. The session supplies the current session ID, baseline, approved overlay digest and pending state. The default [external adapter](../lib/verification/external.ts) correlates operator reports. It cannot grant an accepted build verdict. The session persists a consumed failure handoff before sending the repair prompt. Backend errors never select another implementation.

The backend contract covers synchronous session transitions. The separate [DevelopmentJobs](../lib/verification/development.ts) port owns asynchronous submission, cancellation and reconciliation. The [Hull-VM adapter](../lib/hullvm/adapter.ts) implements that port in a separate [synthetic qualification profile](hull-vm-integration.md). The session CLI still uses external reports. Keep execution grants and authoritative job receipts outside that format. Never fall back to a host process.

## Checkpoint compatibility

[History](../lib/project/history.ts) reads an absent format tag as the original format. New saves and forks emit a top-level numeric `schemaVersion` of 1 alongside the existing fields. The decoder removes the tag before returning session state. Unknown versions fail closed. Reading an old session may populate missing search metadata, but leaves its payload and archived turns intact. Both formats can occur in the same branch history.

The SQLite row version still detects concurrent writers. The event version belongs to the journal. Neither selects a checkpoint decoder. The [checkpoint input contract](../lib/project/checkpoints.ts) types files, context options, task notes, evidence and the external exchange. The [input validator](../lib/project/checkpoint-input.ts) checks these fields on load and save, including evidence counters, cache references and report consistency. The history codec also checks saved images and the recoverable event boundary. It assumes a trusted local database. Back up the database before upgrading and avoid mixing writer versions.

## Writing another client

The composition layer supplies a trusted `SessionRequest` with the runtime factory, model, selected inputs, explicit grants, cancellation handle and optional store. Keep those dependencies outside the client renderer. The following illustrates a read-only turn. It assumes the application has already assembled the request.

```ts
const session = openSession({ ...request, writable: [] }, {
    notify(event) {
        if (event.kind === "answer") display(event.content);
    }
});
await session.begin();
const outcome = session.result();
```

Use `headlessSession(request)` for one-shot execution. Use `session.turns.submit` for subsequent turns. During a live turn, use the progress callback and queue for steering. Do not query a final result while a turn is active. The interface is internal to trusted TypeScript code. A remote or untrusted client would require separate admission and input validation.

An oversized input rejected before inference can be corrected in the same session. Quitting with an outstanding refusal reports a nonzero exit. A later successful turn clears that refusal. Cancellation remains exit 130. Machine errors use codes such as `prompt_too_long` instead of rendered messages. A completed inference can still have an unverified engineering outcome.

## Inference authority

```text
Agent -> provider interface -> adapter prepares request
                                      |
                             disclosure authority
                                      |
                           durable attempt record
                                      |
                              native transport
```

The provider prepares the serialized payload. The [mediated transport](../lib/egress/transport.ts) checks authorization on the actual payload and destination before sending. Moving authorization ahead of serialization would lose exact payload binding. The session has no provider key, direct transport, filesystem or SQLite dependency. The existing [Level 1 limitations](disclosure.md) still apply.

## Enforcement and scope

The [dependency checks](../qualification/architecture.py) reject concrete storage, terminal and provider adapters in the session core. They also prevent the terminal from importing change management directly or the verifier from depending on standalone CLI options. The [client tests](../qualification/test_continuity.ts.in) check receipt recovery, client parity, failure reporting, verifier substitution and save-before-send ordering. [Revision tests](../tests/test_s2.ts) cover export and host selection.

The [original assessment](standalone-architecture-review.md) records the findings at `ad36c17`. The [archive](../lib/standalone/archive.ts) locates earlier sessions by working directory. [Reconciliation](../lib/project/reconcile.ts) computes an explicit transfer plan without changing the exact-origin resume rules. The terminal and editor share [context and file summaries](../lib/project/presentation.ts). Asynchronous editor steering and general build execution remain open. The [development job port](../lib/verification/development.ts) is the integration point for [Hull-VM guest jobs](jobs-v1.md), the primary execution target.
