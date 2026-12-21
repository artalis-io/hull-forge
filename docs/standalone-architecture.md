# Standalone Forge architecture

The terminal, headless CLI and an in-process editor client use the same [session API](../lib/project/session.ts). The editor client exists as a test. Forge does not ship an editor plugin or a remote session protocol.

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

The session owns the order of operations. Each service owns its rules.

| Responsibility | Owner | Contract |
|---|---|---|
| Turn lifecycle | [Session](../lib/project/session.ts) | Call `begin()` once. Submit prompts while idle. Failed and cancelled sessions close. Resume from a saved boundary. |
| Presentation | [Terminal commands](../lib/project/interactive.ts) and [live terminal](../lib/project/terminal.ts) | Render typed notices and progress. Steering and cancellation are explicit actions. The engine promise supplies the turn result. |
| Repository | [Capture](../lib/standalone/workspace.ts), [snapshot](../lib/project/snapshot.ts) and [inspection](../lib/project/inspection.ts) | Capture selected inputs once. Inspect current overlay content without provider calls. |
| Review | [Changes](../lib/project/changes.ts) and [saved review](../lib/project/saved.ts) | Previewing a file grants no approval. Full review and current write grants are required. Export and verification use the same [revision view](../lib/project/revision.ts). |
| Task and recovery | [Task state](../lib/project/task.ts), [recovery](../lib/sessions/recovery.ts) and [SQLite store](../lib/project/store.ts) | Operator notes survive compaction. Checkpoints retain existing wire format and origin identity. A failed save closes the session. |
| Verification | [External exchange](../lib/verification/external.ts) and [host input](../lib/standalone/verifier.ts) | A reported check is untrusted. Persist an explicit repair handoff before starting inference. Host configuration checking runs in its own application. |
| Run accounting | [Run receipts](../lib/standalone/runs.ts) | Use typed results and measured provider segments. Keep raw answers and patch bodies out of the accounting table. |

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

Use `headlessSession(request)` for one-shot execution. Use `submit` for subsequent turns. During a live turn, use the progress callback and queue for steering. Do not query a final result while a turn is active. The interface is internal to trusted TypeScript code. A remote or untrusted client would require separate admission and input validation.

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

The [dependency checks](../qualification/architecture.py) reject concrete storage, terminal and provider adapters in the session core. They also prevent the terminal from importing change management directly or the verifier from depending on standalone CLI options. The [client tests](../qualification/test_continuity.ts.in) check receipt recovery, client parity, failure reporting and save-before-send ordering. [Revision tests](../tests/test_s2.ts) cover export and host selection.

The [original assessment](standalone-architecture-review.md) records the findings at `ad36c17`. The current design leaves checkpoint schema migration, offline browsing after a baseline change, live editor integration and general build execution for separate work. The existing [development job contract](hull-development-execution.md) remains the integration point for a future execution backend.
