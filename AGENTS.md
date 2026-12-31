# Working on Hull Forge

Forge is a standalone Hull TypeScript coding harness for supervised work on macOS ARM64 and Linux ARM64 and x86-64. Start with [README.md](README.md) and [the session architecture](docs/standalone-architecture.md). Hull 0.30.6 is the build pin. Use erasable TypeScript with explicit type imports. The native application embeds Hull. No external language runtime is required to run it.

Users work on selected repository snapshots with a persistent overlay. Preserve checkout and index contents, require fresh grants and review, and distinguish patch approval from engineering acceptance. General build, test and repair still require an external verifier. [Hull-VM guest jobs](docs/jobs-v1.md) are the primary development execution target. Keep the existing hardened Hull execution profile unchanged. No native broker prerequisite or host fallback. Asynchronous stdin remains an upstream dependency. Enterprise isolation is paused. Context planning and reuse stay opt-in.

## Find the change point

| Concern | Files |
|---|---|
| Resource discovery and expansion | `lib/resources/`, `tests/test_resources.ts` |
| Source eligibility, symbol ranking and prompt budgeting | `lib/project/index.ts`, `lib/project/symbols.ts`, `lib/project/context.ts` |
| Development and qualification profiles, selection index and overlay reads | `lib/standalone/options.ts`, `lib/standalone/workspace.ts`, `lib/standalone/catalog.ts`, `lib/project/repository.ts`, `tests/test_development.ts` |
| Project context and snapshot tools | `lib/project/`, `qualification/project.ts.in`, `tests/test_project.ts` |
| Checkpoint contracts, recovery and SQLite | `lib/project/checkpoints.ts`, `lib/project/metadata.ts`, `lib/project/checkpoint-input.ts`, `lib/project/history.ts`, `lib/project/store.ts` |
| Saved session navigation | `lib/project/navigation.ts`, `qualification/hs-project-session.ts.in` |
| Offline worker routing | `lib/routing/`, `lib/evaluation/`, `lib/preview/`, [routing guide](docs/model-routing.md) |
| Supervisor entry and step budgets | `lib/supervisor/`, `qualification/supervise.ts.in`, [guide](docs/supervisor.md) |
| Allocation and incremental evidence | `lib/allocation/`, `lib/supervision/`, `tests/test_supervision.ts` |
| Workflow progress and cost comparison | `lib/workflow/`, `lib/economics/`, `qualification/work.ts.in`, [guide](docs/workflows.md) |
| Hull inference contract and independent broker | `lib/inference/`, `broker/`, [platform gates](docs/hull-inference-broker.md) |
| Disclosure decisions and transport audit | `lib/disclosure/`, `lib/egress/`, [limits](docs/disclosure.md) |
| Typed reviews and output defaults | `lib/delegation/review.ts`, `lib/delegation/output.ts`, `tests/test_release.ts` |
| Worker scope, accounting and replay | `lib/delegation/`, `qualification/delegate.sh`, `docs/delegation.md` |
| Hull capture and bounded evidence | `scripts/capture-hull.py`, `lib/supervision/` |
| Native Codex integration | [Setup](docs/codex-mcp.md), `lib/services/`, `lib/standalone/mcp.ts`, `lib/standalone/worker.ts`, `lib/delegation/queue.ts`, `qualification/codex-mcp.sh` |
| MCP transport and tools | `lib/mcp/`, `qualification/mcp.ts.in`, `qualification/mcp.sh` |
| Operator import | `scripts/import-project.py` |
| Offline entry and capability grants | `app.ts` |
| Outbound entry and CLI | `qualification/herding.ts.in`, `lib/live.ts` |
| Review, diff and export | `lib/project/changes.ts`, `lines.ts`, `review.ts` and `export.ts` in the same directory |
| Project tool selection and delegated review | `lib/project/registry.ts`, `lib/tools/dispatcher.ts`, `lib/project/reviewer.ts` |
| Turn commands, progress projection and replay | `lib/project/client.ts`, `lib/project/events.ts`, `tests/test_events.ts` |
| TUI context, tool and usage counters | `lib/standalone/activity.ts`, `lib/standalone/usage.ts`, `lib/project/activity.ts`, `tests/test_activity.ts` |
| Terminal rendering and steering | `terminal.ts`, `composer.ts`, `completion.ts`, `screen.ts`, `markdown.ts`, `display.ts` and `banner.ts` in `lib/project/`, `tests/test_terminal.ts`, `qualification/terminal.sh` |
| Editor stdio and verification ports | `lib/standalone/stdio.ts`, `lib/verification/backend.ts`, `lib/verification/external.ts`, `lib/verification/development.ts` |
| Hull-VM guest jobs, VM5 ledger, materializer and worktrees | `lib/hullvm/`, `vm/`, `scripts/vm5-worktree.sh`, `tests/test_hullvm.ts`, `tests/test_vm5.ts`, `qualification/hull-vm.sh`, [VM5 guide](docs/vm5-dogfooding.md) |
| Harness effectiveness benchmarks | `lib/benchmark/`, `benchmarks/forge-v1/corpus.json`, `tests/test_benchmark.ts`, `qualification/benchmark.sh`, [benchmark guide](docs/benchmark-suite.md) |
| Standalone session behavior and runtime assembly | `lib/project/session-api.ts`, `lib/project/session.ts`, `lib/project/ports.ts`, `lib/project/runtime.ts` |
| Standalone composition, receipts and saved review | `lib/standalone/cli.ts`, `lib/standalone/runs.ts`, `lib/project/saved.ts`, `lib/project/revision.ts` |
| Interactive snapshot editing | `lib/project/interactive.ts`, `lib/project/cli.ts`, `qualification/hs-project.sh` |
| Interactive commands and display | `lib/interactive.ts` |
| Compaction and regression tests | `lib/context/compact.ts`, `tests/test_compaction.ts` |
| Turn state, cancellation and token budgets | `lib/agent/engine.ts`, `lib/protocol/`, `lib/context/budget.ts` |
| HTTP, wire decoding and stream validation | `lib/providers/herding.ts`, `gateway.ts` and `response.ts` in the same directory |
| Approvals, dispatch and native reads | `lib/policy/read.ts`, `lib/tools/dispatch.ts`, `lib/execution/native.ts` |
| Session events and recovery | `lib/sessions/journal.ts`, `lib/sessions/recovery.ts`, `lib/sessions/sqlite.ts` |

## Preserve the boundaries

The [Codex MCP profile](docs/codex-mcp.md) defaults to read-only inspection. Keep MCP adapters behind the service interfaces in `lib/services/ports.ts`. Only the separate worker may initiate inference. Keep its credentials and queue outside the checkout. Preserve the request ID and prompt across delivery retries. Never infer permission to resubmit interrupted work or apply a returned patch.

Use the [architecture review](docs/harness-review.md#architecture-review) when adding capabilities. Resource discovery consumes a read-only source. Keep credentials, concrete gateway transports and SQLite connections out of the interactive command loop. The generic dispatcher lives in `lib/tools/dispatcher.ts`. The original fixture adapter lives in `lib/tools/dispatch.ts`.

- Keep the root fixture manifest offline. Standalone inference supports OpenAI-compatible and Herding Sparks providers. Keep network authority in the manifest and all inference behind the disclosure boundary. Use Hull modules for runtime I/O. Avoid Node dependencies and host process fallbacks.
- Validate provider data before dispatch. Preserve call IDs, result ordering and terminal framing. Never replay a partial response or an operation with an uncertain outcome.
- Keep the fixture path, byte limit and approval scope consistent across policy, dispatcher, backend and manifest. Exercise denial and cancellation alongside success.
- Keep credentials out of arguments, logs, fixtures and commits. Treat transcripts as potentially sensitive. Live trials require an approved endpoint, data scope and operator authorization.

## Check the work

Run the native checks from the root of a trusted checkout. Stage into fresh directories. Omit --tests when building a release executable.

```sh
hull test .
stage=$(mktemp -d)
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --tests
hull check "$stage/src"
hull build "$stage/src" -o "$stage/forge"
"$stage/forge" --version
```

Broader offline checks include historical Python fixtures and Z3. The terminal qualification uses a simulated provider and a pseudo-terminal.

```sh
sh qualification/terminal.sh
sh qualification/sse.sh
sh qualification/smoke.sh
./qualification/herding.sh
sh qualification/sessions.sh
sh qualification/hs-session.sh
sh qualification/project.sh
sh qualification/hs-project.sh
sh qualification/import.sh
sh qualification/mcp.sh
sh qualification/queue.sh
sh qualification/delegate.sh
sh qualification/route.sh
sh qualification/work.sh
sh qualification/supervise.sh
sh qualification/broker.sh
python3 qualification/architecture.py
python3 qualification/mediation.py
sh qualification/prove-disclosure.sh
git diff --check
```

For native MCP changes, use a separate output directory from the legacy capture server. These client checks use temporary Codex homes and a simulated worker. They require Codex and jq.

```sh
bin=$(mktemp -d)
sh scripts/build-mcp.sh "$bin"
bash qualification/codex-mcp.sh "$bin/forge-mcp"
bash qualification/codex-mcp.sh "$bin/forge-mcp-jobs" --jobs
```

Add agent regressions to `tests/test_agent.ts` and injected gateway tests to `qualification/test_herding.ts.in`. The latter runs in a staged profile. For strict checking, generate declarations with `hull types` and run a native TypeScript compiler with `tsc -p .`. Hull erases types during assembly.

Keep generated binaries, declarations and databases out of commits. Preserve historical evidence under `docs/evidence/`. Document the platform, exact scenario and observed limitations when adding qualification results. Distinguish locally rerun checks from previously recorded trials.
