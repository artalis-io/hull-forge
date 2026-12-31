# Proposed Hull development execution contract

Historical host-backend proposal · 20 December 2026. The [Hull-VM integration decision](jobs-v1.md) takes precedence. This optional host design is outside the critical path and cannot serve as an automatic fallback.

## Decision requested

Add a separate, optional development job capability with an operator-installed recipe registry. Keep `hull/exec@1` unchanged. The first target is a trusted developer's local checkout copied to disposable storage, with one approved patch applied there, running Forge's root suite and staged suite. A local command can execute repository code. **Host execution provides no VM isolation.** Untrusted workloads need a separately qualified backend.

### What the current runtime already provides

Reviewed [Hull 0.30.3](https://github.com/artalis-io/hull/tree/45544e3b88491d32d61f0980195b1d47da05400a) and the [command broker design](https://github.com/artalis-io/hull/blob/v0.30.3/docs/design/exec_broker.md).

- Reuse command declarations, argument validation, executable pins, bounded streaming, timeout and structured exit fields. The [common broker](https://github.com/artalis-io/hull/blob/v0.30.3/src/hull/cap/exec_broker.c#L1324-L1367) sets the child working directory to `/` and applies limits to one child. Its [environment assembly](https://github.com/artalis-io/hull/blob/v0.30.3/src/hull/cap/exec_broker.c#L1555-L1600) is a starting point for explicit toolchain environments.
- [Linux](https://github.com/artalis-io/hull/blob/v0.30.3/src/hull/cap/exec_broker_linux.c#L280-L289) disallows creation of child processes by the command. [macOS](https://github.com/artalis-io/hull/blob/v0.30.3/src/hull/cap/exec_broker_macos.c#L5-L31) restricts descendants and uses a keeper process. The existing controls are intentional. Neither path establishes a restart-safe multi-process build.
- The [macOS experiment](host-execution-contract.md) validated a pinned stdin command. Native compiler access and ordinary project-relative workflows remain blocked. A shell, ambient PATH or a general subprocess tool would expand authority beyond the recipe.

## Minimum interface and ownership

Proposed names describe behavior. This is a draft API, with no executable provider in Forge.

| Operation | Input | Required result |
|---|---|---|
| describe | installed recipe reference and backend | effective capabilities, policy revision, toolchain digest, unsupported requirements |
| prepare | admitted workspace handle, approved overlay and recipe reference | sealed disposable tree, measured tree digest, effective intent and effects for review |
| submit | operation ID, prepared handle and fresh single-use operator grant | stable job handle or typed refusal before launch |
| observe | job handle and sequence cursor | bounded ordered stdout/stderr frames, accounting, terminal receipt or explicit gap |
| cancel | job handle | idempotent request, followed by confirmed tree cleanup or uncertain termination |
| reconcile | operation ID and expected intent digest | existing state after client or broker restart, never an implicit retry |

Forge owns proposed changes, review, operator dialogue, task continuity and interpretation of an independent test oracle. Hull owns handle authenticity, device and directory resolution, policy evaluation, grant consumption, process creation and cleanup, durable job identity and terminal evidence. A project may suggest a recipe ID. It cannot install one or supply executable paths, shell fragments, credentials or grants.

**Prepare.** Admit an operator-selected root and a declared input closure. Resolve a relative working directory inside the prepared tree through a pinned directory handle. Capture dirty tracked and allowed untracked bytes, modes and a manifest of exclusions. Exclude credentials, Git metadata and unrelated files. Reject unsupported file kinds, ambiguous links, stale inputs or missing recipe dependencies. Materialize a private writable copy with per-job scratch and read-only toolchain roots. The original checkout, user home and provider state remain outside the command's grants.

**Authorize.** Display and bind a canonical versioned digest of the complete base and prepared trees, overlay, recipe and test oracle, literal argv, environment values, working directory, toolchain closure including SDKs, permitted child programs and generated tests, policy revision, platform, operator, effects and bounds. Require explicit permission to execute built artifacts. Default to no network or inherited handles. Include monotonic deadline, wall, CPU, peak memory, process count, output, disk and artifact limits. Refuse unsupported controls before grant consumption. Broker rechecks expiry, revocation and prepared identity at launch.

**Execute.** Persist a unique claim and launch intent before spawn. Identical submissions observe the same operation. Reject different digests under the same ID. Supervise the complete process tree, apply limits cumulatively across descendants and prohibit any undeclared executable. Keep stdout and stderr independently bounded and sequenced. Truncation, lost output and tool startup failures must remain distinguishable from failing tests. No raw diagnostics enter a provider request by default.

**Recover.** Persist terminal reason, root exit and signal, timeouts, resource measurements, output digests and truncation, oracle results, actual toolchain and tree identity, child count, cleanup evidence and timestamps. Do not equate root exit, a PID lookup or an empty log with completed cleanup. Reconcile from broker-owned state. A crash between reservation and confirmed launch leaves uncertain delivery until reconciled. Fence unresolved jobs and their scratch space. At most one launch attempt per grant, with no guarantee of exactly-once completion.

## Current Forge implementation boundary

[The Forge client](../lib/verification/development.ts) consumes a prepared job description, an independently issued grant and a backend port. It checks revision freshness on submission and return, distinguishes submission from observation, forwards cancellation and refuses to credit missing checks, unconfirmed cleanup, signal exits, truncation or changed identities. A lost acknowledgement yields an uncertain outcome. A caller must reconcile the same operation. The platform must still enforce idempotence, grant authenticity, policy freshness, tree measurement, deadlines, trusted test results and cleanup. Tests use an injected port. No native job handle, registry, artifact transfer or general launcher is available.

Local `--review` returns the project build as `blocked_environment` until a runtime backend is installed. It independently lists up to 16 recent session configuration receipts. Only a matching directory hint, baseline, approved overlay and file digest with no pending edits can credit an accepted configuration result. The [checker and bounded repair handoff](host-execution-contract.md) cannot promote a configuration result to project acceptance.

## First integration and release gates

1. Measure the same accepted two-file Forge rename in a disposable tree. Run pinned Hull root tests and a separately declared stage and check sequence. Demonstrate that a deliberately incomplete rename fails the independent oracle. Require test discovery and expected assertions. A zero exit or model explanation alone never credits acceptance.
2. On a confirmed test failure, persist a bounded diagnosis and outstanding obligation. With explicit disclosure permission supply only the selected evidence to a new repair turn. Require fresh patch review, measured tree and launch approval for each retry. Stop on inconclusive results or exhausted cumulative budget. Recheck the revision before crediting a pass. Checkout application is a separate decision.
3. Exercise a Keel target requiring compiler, assembler, linker and generated test children. Qualify each OS and architecture independently. On Linux require a kernel-enforced job boundary and resource controller. On macOS require comparable descendant accounting and cleanup or report unsupported. Do not infer platform equivalence from stdin conversion.
4. Fault controls cover stale working directories, conflicting submissions, revoked grants, concurrent duplicate launches, expired approvals in queue, process-tree cancellation, child outliving parent, output overflow, missing test discovery and restart before spawn, during execution and before terminal persistence. Verify no checkout or index changes and no automatic retry after uncertain delivery.

A future Hull-VM implementation can satisfy the same operation and receipt vocabulary with its own isolation evidence. It is not a dependency for drafting the host capability. The confidential enterprise workstream remains paused.
