# Upstream traceability and parity targets

Read with the [inventory](upstream-psi-inventory.md). Lua paths omit lua/psi/ and .lua. H numbers refer to the [Hull register](hull-runtime-gaps.md). Q numbers are future [qualification cases](qualification-plan.md). “Available” means a source or declaration exists. No row claims parity.

| psi subsystem and implementation | Forge target | Required Hull surface | Available | Missing or uncertain | Intentional difference | Acceptance example |
|---|---|---|---|---|---|---|
| Boot and lifecycle · modes, agent_session_runtime | transport + agent | entry, args, signals | app.main | H2 cancellation | explicit workspace identity | Q1 resume, no duplicate user |
| Turn and queues · agent_session, agent_control, provider_loop | agent reducer | promises, timer | hull.sleep | bounded scheduling to test | session-local queues, finite turns | Q1 steering wins, all-terminate stops |
| Records · records, session_projection, transform_messages | protocol + context | JSON, bytes | native JSON, encoding | H1 streaming decode | repair is projection only | Q2 orphan, image and model switch |
| Scheduler · sched.run_all | agent task group | asynchronous jobs | promises, hull.map | refusal handling | bounded concurrency | Q3 barrier and reverse completion |
| Discovery · api_registry, provider_capabilities, thinking | providers catalog | HTTPS, JSON | httpClient.async | gateway capability metadata | unknown disables feature | Q5 unsupported model |
| Wire · providers/openai_compat, anthropic, openai_codex, stream_parser | providers codecs | POST SSE, UTF-8 | stream, sseClient | H1 H2 | gateway first, other codecs deferred | Q2 split calls and EOF |
| Error paths · provider_loop, notice | agent + providers | timeout, bounded body | stream limits | H2 | structured errors outrank heuristics | Q2 partial stream never retried |
| Registration · tools, tool_registry, tool_helpers | tools + policy | schema and hooks | JS, validate | H6 external code | reject collisions, private executor | Q3 hook cannot grant |
| Results · provider_loop.dispatch_tools, truncate | protocol + sessions | events, ordered writes | db.batch, bytes | durable ordering to test | record decision and observation separately | Q3 ordered failures |
| Explore · tools/read, ls, find, grep, image_policy | execution read plans | scoped files, search | fs.read/list/stat/mmap | H4 traversal and scale | no ambient cwd | Q4 path and output bounds |
| Mutate · tools/edit, write, diff, file_mutation_queue | tools + execution | atomic replacement | fs.write | H4 stale revision | deny stale edits | Q4 conflicting patches |
| Commands · tools/bash, tool_shell, shell_commands | execution | argv, pipes, stop | exec.stream | H5, VM process service | VM default, no shell shortcuts | Q6 deadlines, two pipes |
| Introspection · tools/lua, prelude | protocol diagnostics | runtime metadata | static build info | no Lua required | omit eval | Q3 unavailable tool refused |
| Prompt · resource_loader, prompt, prompt_templates | context | assets, scoped reads | VFS, fs | H4 | explicit context selection | Q1 deterministic sections |
| Budget · context, agent_session_runtime | context | usage and estimates | JS, db | exact tokenizer unavailable via gateway | reserve from discovery | Q5 threshold and overflow |
| Summaries · session_manager.prepare_compaction, agent_session.run_compact | context + sessions | provider, transaction | stream, db.batch | no atomic remote call | provenance retained | Q7 split turn and cancellation |
| Persistence · session_manager, src/core/session.c | sessions | transactional storage | SQLite | crash semantics to qualify | event log, no default JSONL import | Q7 interrupt and reopen |
| Branch and projection · session_projection, session_manager.branch/fork | sessions + evaluation | indexed ancestry | SQL | VM snapshots separate | replay has no effects | Q7 siblings survive |
| Extensions · lua/boot.lua, event_bus, extensions/* | extensions | callbacks, isolation | JS, worker | H6 | inert external data only | Q4 hostile suggestions |
| Configuration · trust, settings_manager, auth_storage, credential | policy + providers | env, state | manifest.env, @state | H7 | no shell credential source or inherited trust | Q4 secret canaries |
| Input and abort · src/runtime/cli.c, src/core/abort.c, sched | transport + agent | SIGINT, async stop | ctx.signal, tui.poll | H2 H3 | explicit operation cancellation | Q8 abort each phase |
| Rendering · tui_runtime, tui_renderer, render, markdown, src/runtime/tui_mode.c | ui | key, paste, resize, cells | hull:tui | H8 | start with cell grid | Q8 resize, repaint, restore |
| Native primitives · src/lua/vm.c, src/core/{process,http_async,random}.c | Hull adapters | files, entropy, HTTPS, processes | fs, crypto, http-client, exec | H1–H5 | no native bridge | Q9 packaged smoke |
| No equivalent full product surface | transport, ui, evaluation | HTTP SSE, assets, traces | app.sse, VFS, db | H3 H9 | new web and benchmark profiles | Q8 Q9 Q10 |

## P1 comparisons

[Tests](../tests/test_agent.ts) compare selected observations with the pinned psi behavior. Run `sh qualification/psi.sh /path/to/psi` against a separately built checkout and `hull test .` here. Both check expectations independently. The following eight psi cases actually ran on macOS. Paths omit tests/lua/ and .lua. Forge tests name the upstream scenario or the observable below. Full trace equivalence has not been established.

| psi reference | Upstream observation | Forge comparison and delta |
|---|---|---|
| agent/control_queues_default_one_at_a_time | 1, first, 1 pending, 1, second, 0 pending | Exact tuple, session-local queues |
| providers/provider_loop_queued_steering_continues | true, two requests, zero pending, users start then steer now | Exact tuple. Additional Forge test checks follow-up priority |
| providers/provider_loop_retries_empty_transport | true, two requests, reply 2 | Exact tuple and identical request snapshots. Explicitly classified retryable transport failure only |
| providers/provider_loop_does_not_retry_partial_transport | false, one request, one saved partial, Empty reply from server | One request and one recorded delta. No normal assistant message. Stable error code replaces provider text |
| providers/provider_loop_concurrent_tool_results | Three calls overlap, observed once, persisted in request order, ok | Three overlapping reads, third completion first, one observation per call and ordered next request. No disk or repaint claim |
| tool/read | read true for README.md | Real approved fixture read succeeds. Path fixed and size capped. No cursor, image or arbitrary repository access |
| tools/set_active_filters | Six true checks including inactive bash blocked | Unavailable and mixed-batch cases reject inactive tools. The project registry supports a narrower view for one turn and restores startup defaults afterward |
| agent/model_output_limit | 65536, 16384, 321 with three successful turns | Same principle of respecting per-request and per-model limits. Forge additionally intersects discovered key and pilot limits. Different models and numeric fixtures |

### Additional source-derived regressions

| Source behavior | Regression and difference |
|---|---|
| provider_loop.run_turn, stream_parser and openai_compat accumulate fragmented calls and text | Fragmented gateway test and isolated SSE suite. Require compatible finish plus [DONE], unique indices and IDs, complete calls before dispatch. Invalid read arguments become correlated denials |
| transform_messages.all_results_terminate and sched.run_all | Sequential barrier, terminate and follow-up priority test. Batches capped at four. Unknown started outcomes halt continuation |
| session_manager.append_tool_result and observer callbacks | Mixed-batch, journal mutation and CLI tests verify order, correlation and isolation. In-memory event schema replaces C cache |
| context.record_usage and estimate_context_tokens | Measured context tail and limits tests. Same measured-base approach. UTF-16 JSON length divided by four with margin replaces psi byte and role-specific estimates. No compaction |
| abort_check, tool_shell and provider_loop interruption | Pre-turn, approval, blocked stream, backoff and started mock interruption. Cooperative stop and uncertain outcome replace process polling |
| tool_registry.dispatch and hook interception | Approval, expiry, revocation, rejection, invalid args and duplicate registration tests. No callable extension hooks, authority always resides outside provider output |
| provider_loop retry and failure classification | Quota, queue, delay cap, malformed and partial response tests. No retry on unknown outcome, no heuristic parsing of billing text |

Other P0 matrix rows remain targets. No upstream Lua code or executable ships with the pilot.

## P2 comparisons

The P1 psi pin and scripted oracle still apply. The [provider suite](../qualification/test_herding.ts.in) and [live traces](p2-qualification.md) extend coverage. No live psi differential run was used to claim model equivalence.

| psi behavior | Observable Forge check | Intentional scope |
|---|---|---|
| provider_loop.run_turn and openai_compat stream_parser | Interleaved text and two indexed calls, continuation with matching IDs, truncated stream with zero dispatch | Strict terminal marker and single choice. Reasoning contributes to partial status only |
| transform_messages and session_manager | Sequential and batched reads, denial and missing source result in correlated messages | Read-only authority. A batch does not imply concurrent filesystem execution |
| context.record_usage and estimation | Two-turn alias switch preserves messages, invalidates the measured anchor and rediscovers limits | Gateway templating remains authoritative. Probe usage is recorded separately |
| abort_check and retry handling | SIGINT, deadline, injected tool interruption, bounded queue retry and uncertain transport stop | No replay after partial generation or unknown tool outcome. Fresh session recovery only |

## Compaction and interactive commands

The reference is [psi at 6ff49a0](https://github.com/siraben/psi/tree/6ff49a026dac702227338a3983e4b0e8b4971fd6). Run `sh qualification/psi.sh /path/to/built/psi` against that checkout. The six added cases use the upstream expected outputs. Forge exercises corresponding behaviors in `tests/test_compaction.ts`, `qualification/test_sessions.ts.in` and `qualification/hs-session.sh`.

| psi reference | Forge behavior and differences |
|---|---|
| `context.lua`, `runtime_preflight`, `model_thresholds_and_overflow` | Opt-in checks before each request. Discovery and local limits replace the model table. Smaller windows scale the reserve and recent tail. No background post-turn request. |
| `agent_session_runtime.lua`, `runtime_overflow_retry` | One continuation after a confirmed pre-output prompt rejection. No free-text error matching. |
| `session_manager.lua`, `prompt.lua`, `plan_preserves_tool_results`, `snaps_past_orphan_tool_result` | Preserve tool groups and include earlier tool results in the summary request. One bounded prompt combines history and split-turn prefix. No hidden reasoning or separate file index. |
| `session/compaction_preserves_sibling_branches` | SQLite events retain old messages and sibling projections. Manual and automatic summaries use absolute message counts. |
| `slash_commands.lua` | Help, session status, model display, compaction and quit aliases. Forge adds explicit one-turn read approval. Model switching and full-screen editing are outside the interactive pilot. |

The upstream [MIT notice](upstream-psi-inventory.md#upstream-license) applies to derived material.

## Project snapshot pilot

The [offline profile](project-pilot.md) and `tests/test_project.ts` cover root-to-focus instruction precedence, positional prompt arguments, context budgeting, one-based reads, directory and glob queries, literal grep, exact edits and revision-checked writes. Forge adds an explicit snapshot and per-path write list. The pilot has no ambient resource discovery, image reads, regex grep, host mutation or guest execution. Q4 host filesystem and Q6 runner gates remain open.

The dedicated project gateway supports one-shot and interactive sessions with scoped built-ins and an optional read-only reviewer. The interactive profile adds local diff review, approval checkpoints, undo and rejection. A packaged fixture verifies that only approved changes reach the final JSON output. Injected streams cover tool probing, context delivery, allowed and denied edits and correlated results. Automatic selection ranks supplied text using lexical matches. An optional [JS/TS symbol map](project-pilot.md#symbol-map) adds definition and possible caller locations under the same context budget. Offline approval checks the exact proposed changes and original file values. The [live project trials](project-qualification.md) cover one-shot and saved synthetic edits on macOS ARM64. The SQLite profile retains pending edits, undo history, forks and summaries. Local message search and family trees support branching at saved turns. The SQLite tests cover inherited workspace state and legacy heads. Branch summaries remain open. Operator-side import respects Git and Forge ignore rules. Reviewed Git export leaves checkout application to the operator.

## Project resources

[Resource discovery and activation](project-pilot.md#skills-and-reusable-prompts) follow psi's metadata-first approach and Pi's explicit command syntax. [Forge tests](../tests/test_resources.ts) cover precedence, manual-only skills, disabled advertising, budget omission, literal arguments and unchanged write permissions. The packaged session checks exercise restored catalogs. Global discovery, resource reload and external execution remain outside the snapshot contract. See the [cross-harness review](harness-review.md) for priorities.
