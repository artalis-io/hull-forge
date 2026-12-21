# Proposed architecture

See the [standalone session architecture](standalone-architecture.md) for the current client, runtime, review and verification boundaries. The design below covers the original platform proposal.

P0 approved. This document describes the target architecture. The implemented P1 subset and tested limitations are in [P1 qualification](p1-qualification.md). [Source pins](p0-report.md#source-baseline) apply throughout. Hull runs the TypeScript application outside every guest. Hull's build pipeline erases types and selects the JS runtime. Use erasable syntax, explicit type imports and runtime validation at every I/O boundary. No Lua application, Node compatibility APIs, external JS runtime or direct Keel bindings. Use standard promises, async iteration, JSON and typed arrays where supported.

## Read-only supervision

The [supervision profile](supervision.md) splits operator capture, evidence queries and MCP transport. The operator runs a fixed set of Hull commands against a trusted project. Only the executable entry point reads the resulting file. The capture decoder projects approved fields and checks proposal integrity. The service reuses project ranking and diff logic without importing gateway, storage, execution or terminal adapters. The MCP server owns JSON-RPC lifecycle and framing. A separate tool registry selects operations from the captured evidence.

Keep worker execution in a distinct profile. A future supervisor may request a scoped task through an authenticated controller. Neither MCP discovery nor project data can grant that authority.

## Delegated execution

The [worker profile](delegation.md) assembles the gateway and SQLite ledger at the CLI boundary. Task preparation copies only operator-selected files and checks allowed tools against the trusted registry. The controller claims an identity before launching one turn. It depends on a ledger interface and a session factory. A single conditional update publishes the report and optional proposal. Failed or interrupted work never publishes a patch.

The inference meter reserves each stream at the provider boundary so a tool probe or retry cannot escape the allowance. The provider reports usage through the meter interface. Only the budget module owns aggregate accounting. The worker cannot invoke the approval or export commands.

## Implemented project boundaries

The [harness review](harness-review.md#architecture-review) describes the current implementation and remaining couplings. `lib/resources/` parses inert snapshot resources. `project/prepare.ts` combines the catalog, prompt and selected context. `project/ports.ts` defines the session factory and storage interfaces. The project CLI selects the gateway and storage adapters. Tools and interactive review share line comparison. Approval and undo live in `project/changes.ts`. Git export goes through offline approval.

Project tool schemas and planners live in `project/registry.ts`. Operator grants determine the initial registry. A turn gets a subset whose dispatcher shares the underlying authorization ledger. The agent updates the project prompt and dispatch view together between turns. `project/reviewer.ts` accepts a file value and a provider interface. It runs one tool-free child agent with a private journal and follows parent cancellation. The parent records the findings as a tool result.

Run `python3 qualification/architecture.py` to check static module cycles and selected dependency boundaries. The checker includes type-only imports. The layers below describe the broader target.

## Dependency and authority boundaries

| Module | Responsibility and allowed dependencies |
|---|---|
| protocol | Data-only validated messages, commands, errors and versioned event envelopes. No I/O |
| agent | One active turn per session, queues, deadlines and transitions. Receives ports for context, sessions, providers, extensions and dispatch |
| providers | Discover, encode, stream and classify one request. Only the configured adapter receives access to its gateway credential and endpoint |
| context | Project one lineage, select active tool descriptions, estimate, reserve, plan summaries and construct prompts |
| sessions | Append events, transact branch heads, project state, export redacted traces and recover incomplete operations |
| tools | Registry of schemas and planners. Sole dispatcher validates proposals, obtains policy decisions and invokes execution |
| policy | Intersect manifest, operator ceiling, principal, workspace, grant, budgets and operation. Own approval challenges and consumption |
| execution | Mock, scoped Hull and Hull-VM adapters. Accept only dispatcher-authorized operations. Keep runner control separate from guest jobs |
| extensions | Read filtered events and return validated suggestions. Initially built-in trusted code or inert data only |
| transport | Map CLI, TUI input and authenticated HTTP to the same commands and event cursor. No tool implementations |
| ui | Render sanitized transcript, usage, workspace state and approval details. Never infer execution from repaint |
| evaluation | Consume traces offline or explicitly start fresh trials through the same command path |

The composition root alone creates effectful ports. Enforce imports in review and CI. A module boundary in a shared JS realm is a coding convention. All bundled executable code is trusted. No loading executable repository extensions.

## Draft internal contracts

These are P0 design sketches. For P1 use [the implemented protocol](../lib/protocol/types.ts), which uses explicit next and close methods because Hull rejects generator syntax. Names are provisional. IDs are opaque and issued by Forge, except provider call IDs which are scoped to one assistant response. All limits are finite, validated and carry explicit units.

```ts
type Stop = { readonly cancelled: boolean, readonly whenCancelled: Promise<void> }
type Model = { id: string, context?: number, input?: number, output?: number,
               tools: "unknown" | "yes" | "no", route: "local" | "cloud" | "auto" | "unknown" }
type Frame =
  | { kind: "text", delta: string }
  | { kind: "call", index: number, id?: string, name?: string, argsFragment: string }
  | { kind: "usage", input?: number, output?: number }
  | { kind: "end", reason: "stop" | "calls" | "length" }
  | { kind: "failed", code: string, retryAfterMs?: number }
interface Provider {
  discover(stop: Stop): Promise<readonly Model[]>
  stream(request: RequestSnapshot, stop: Stop): AsyncIterable<Frame>
}
type Limits = { vcpus: number, memoryMiB: number, diskMiB: number,
                wallMs: number, outputBytes: number }
type JobEvent =
  | { kind: "bytes", fd: "stdout" | "stderr", seq: number, data: Uint8Array }
  | { kind: "result", status: "ok" | "failed" | "cancelled" | "timeout" | "unknown",
      exit?: number, artifactIds: readonly string[] }
interface Execution {
  acquire(spec: ApprovedWorkspace, limits: Limits, stop: Stop): Promise<Lease>
  run(lease: Lease, operation: AuthorizedOperation, stop: Stop): AsyncIterable<JobEvent>
  inspect(lease: Lease, operationId: string): Promise<JobState>
  cancel(lease: Lease, operationId: string): Promise<JobState>
  release(lease: Lease, disposition: "retain" | "destroy"): Promise<LeaseState>
}
```

RequestSnapshot freezes provider, model, route policy, prompt revision, projected messages, schemas, output cap and deadline. Messages contain role-tagged user blocks, assistant text and calls, tool results keyed by call ID with error and truncation flags, and system revisions. Typed image and reasoning metadata are conditional. Never expose private provider reasoning by default. A provider emits one terminal frame after validation. Convert thrown errors or early EOF into failure.

ApprovedWorkspace identifies owner, isolation profile, image, import digest and lifetime. Lease binds backend, workspace generation, owner and expiry. AuthorizedOperation is a private dispatcher-issued reference to an immutable plan for read, patch, process, transfer or network access. Process plans include executable identity, argv, relative cwd, environment allowlist and stdin reference. JobState distinguishes pending, running, terminal and unknown. LeaseState distinguishes ready, retained, released and cleanup pending. Reject unsupported operations and unenforceable limits before admission. An in-memory test backend has no host authority.

## Turn and persistence invariants

1. Idle → preparing. Acquire a session writer lease, commit user input once, snapshot active branch and apply steering. Reserve request, context, elapsed time and tool budgets. Compact if required.
2. Preparing → streaming. Coalesce display deltas under byte limits. On a safe retry enter cancellable backoff. Preserve incomplete output as diagnostic data only. Require a complete validated response before dispatch.
3. Streaming → planning. Commit assistant and intent. Resolve each proposed call into a canonical plan. Deny invalid calls, record each decision and return correlated failures. A pending approval suspends only that operation and expires on cancellation.
4. Approved → executing → observed. Consume grant and record start atomically before effects. Bound parallel reads, serialize mutations and sequential barriers. Emit observations on completion, append model-facing results in call order. Continue unless all results terminate or there were no calls. Drain steering before follow-ups at a stop boundary.
5. Any live state → cancelling → cancelled or reconciliation required. Close handles, cancel leases/jobs as appropriate and suppress late frames by attempt ID. Timeout is distinct from user cancellation. Complete, failed and cancelled turns cannot dispatch again.

The saved coding profile has its own checkpoint store. [Checkpoint types](../lib/project/checkpoints.ts) define the storage contract. [Navigation](../lib/project/navigation.ts) parses local requests without constructing a provider or database. [History](../lib/project/history.ts) validates completed journals and derives searchable text. The [SQLite adapter](../lib/project/store.ts) atomically seals the previous turn, advances the versioned head and updates lineage and search metadata. A child owns its starting workspace. Only earlier sealed turns can be resolved through ancestors. Any future pruning must preserve these references.

Proposed SQLite tables are sessions, branch heads, immutable entries with parent ID, events with per-session sequence, operations, grants and workspace leases. Each event includes schema version, session, branch, turn, attempt, optional operation ID, sequence, timestamp and typed payload. A synchronous `db.default().batch` appends related facts and checks expected head and writer generation together. Never wait for I/O inside a transaction. Store large approved artifacts separately by digest. Bound and redact payloads before writing.

Branching creates a new head referencing an existing ancestor. It conveys no grants or writable workspace ownership. Require a fresh workspace or explicit snapshot for further effects. Compaction appends summary, covered IDs, first retained entry, file operations, usage basis, model and prompt revision. Keep siblings intact. Replay folds committed events without a provider, dispatcher or executor. After a crash, fence stale writers, expire challenges and reconcile recorded starts against backend IDs. Leave unverifiable outcomes unknown and require explicit operator resolution. SQLite cannot make external effects atomic.

## Target frontends

One-shot and interactive CLI use app.main, stdin, args, SIGINT and text or JSONL output. The TUI polls asynchronously during generation and shares resume, branch, steer, follow-up, model, workspace, approval and cancel commands. A future single-operator web profile uses Hull routes and static assets. Proposed /api/v1 resources include sessions, branches, turns, approvals, cancellations, models, workspaces and a read-only SSE events feed with sequence IDs. Authenticate and authorize each operation, including reads and reconnects. Deduplicate command IDs. Disconnecting an observer detaches it. Explicit cancellation targets a turn. Require bounded subscribers and cursor recovery before enabling live service.
