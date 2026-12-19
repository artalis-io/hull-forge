# psi source inventory

Baseline [6ff49a026dac702227338a3983e4b0e8b4971fd6](https://github.com/siraben/psi/tree/6ff49a026dac702227338a3983e4b0e8b4971fd6). This is a source reading. No upstream binary or parity suite was run. Lua names below resolve under [lua/psi](https://github.com/siraben/psi/tree/6ff49a026dac702227338a3983e4b0e8b4971fd6/lua/psi) with the .lua suffix unless qualified. The [matrix](upstream-parity-matrix.md) records intended differences.

## From boot to a completed turn

- **Bootstrap.** src/main.c and src/runtime/cli.c provide process and flag handling. lua/boot.lua resolves project trust before project resources, installs built-ins and bridges render events. modes, agent_session_runtime and tui_startup share session selection, persistence and shutdown across print, REPL and terminal modes. Runtime bootstrap resolves an explicit path or ID, recent session by cwd, resume selection or a new session. In-memory sessions are possible.
- **Turn preparation.** Runtime:turn wraps agent_session.run_turn and continue_turn. agent_session resolves the provider, descriptor, thinking level, reasoning effort and output limit. A continuation avoids appending the user twice. Side questions, manual compact and tree navigation are separate operations. agent_control maintains independently editable steering and follow-up queues, each defaulting to one-at-a-time with an all mode.
- **Request loop.** provider_loop.run_turn checks abort, appends steering, transforms the active session, emits context and before-request callbacks, then serializes the request. Each attempt gets new parse state. sched yields HTTP polling, process polling, sleep and ticks so the frontend remains responsive. Successful responses are persisted with usage before after-response and tool dispatch. No calls or all results marked terminate lead to a stop check. Steering takes priority over follow-ups there. Otherwise tool results feed the next request.
- **Failure handling.** A failed stream begin returns immediately. Once started, transport failure or selected HTTP failures can retry only before partial output, without a stream error or abort. Defaults are two retries, initial 1 s and cap 60 s with abort-aware sleeps. Status candidates include 429, 500, 502, 503, 504 and 529 plus body heuristics. Terminal quota and billing hints suppress 429 retries. The loop retains a bounded diagnostic prefix with a 16 KiB threshold. Failure persistence varies by adapter via save_failed_partial or persist with stop reason. Stream errors and interrupted partial calls must never become executable input.

## Representation and providers

- **Records.** records, session_manager and session_projection distinguish stored entries, the C cache of role/text/JSON data and the projected conversation. Assistant entries carry content blocks, model, usage and stop reason. Text, thinking, images, tool calls and toolResult records have distinct handling. Model and thinking changes, custom data, bash executions, branch summaries and context edits need separate treatment. System sections and tool definitions can change across checkpoints.
- **Wire mapping.** transform_messages walks projected history and tracks unresolved call IDs. Adapters can supply synthetic results at boundaries for missing replies. Such repairs describe history and must never trigger execution. image_policy, provider_capabilities and thinking govern model-specific conversion.
- **Selection.** api_registry distinguishes providers, APIs and models, canonicalizes identifiers and resolves references and authenticated defaults. providers/openai_compat supplies shared chat mapping and persistence used by wrappers such as ollama. anthropic dispatches named SSE events and content blocks. openai_codex targets Responses. Other adapters include openrouter, github_copilot, meta, moonshot, radius and xai. OAuth modules are provider-specific. Port the adapter seam before adding protocols.
- **Streaming.** stream_parser retains partial lines, strips CR, groups SSE data and supports JSONL framing. Provider callbacks build text, thinking, usage and fragmented tool arguments, classify errors, finalize and persist. Observer updates are distinct from final messages. One-shot complete_text also supports summaries.

## Tools and context

- **Registration.** tools initializes tool_registry. Registering an existing name replaces its entry. An active allowlist shapes available specs and prompt records. Dispatch accepts call metadata, permits before-hook interception which skips after-hooks, and permits result replacement afterward. Raw impl is directly reachable in psi. Forge must keep execution private.
- **Built-ins.** read handles slices, truncation and image capability. ls, find and grep provide exploration. edit previews exact replacements including multiple disjoint edits through diff. write and edit use file_mutation_queue keyed by resolved path. bash uses tool_shell for polling, progress, abort, capped output and temporary spill. lua includes runtime inspection and eval. Shell shortcuts and evaluation cannot carry over as implicit authority.
- **Ordering.** provider_loop.dispatch_tools groups adjacent parallel calls using sched.run_all with sequential barriers. It protects dispatch against exceptions, normalizes failures, reports each completion to observers and events, then saves correlated results in original call order. tool_presentation and diff_presentation format existing facts.
- **Prompt.** resource_loader selects context files including AGENTS.override.md, AGENTS.md and CLAUDE.md variants, SYSTEM.md, APPEND_SYSTEM.md and skill metadata. prompt.system_sections incorporates active tools, guidelines and context. Transformers and prepare_checkpoint track changes. prompt_templates and slash_commands expand user actions. File discovery is a distinct trust decision from extension loading.
- **Budget.** context uses recent usage where the anchor remains valid and estimates trailing content. Compaction, system changes and context edits can invalidate the anchor. Window, reserve and recent-token settings drive thresholds. Runtime checks before a turn, retries one recognized overflow after successful compaction via continue_turn, and checks usage after success.
- **Compaction.** session_manager.prepare_compaction computes retained boundaries and file-operation history, preserving tool associations. agent_session.run_compact offers a cancellable or overrideable session_before_compact event, may summarize a split turn prefix separately, then commits through do_compact. prompt has separate compaction and branch-summary requests.

## Durability, extensions and host dependencies

- **Sessions.** session_manager writes v3 JSONL with a session header and id/parentId tree. It reads legacy forms, tracks incremental appends and full rewrites, reconstructs the active path, lists and resolves sessions, branches, forks and records branch summaries. session_projection.build applies retained boundaries and projects the selected path. Reconstructing history does not rerun tools. This is distinct from Forge's proposed complete operation journal and deterministic offline replay.
- **Extensions.** lua/boot.lua loads built-ins including Vim keys, OSC 52 and side questions, plus user and trusted project extensions. event_bus.emit snapshots subscribers and protects callbacks via pcall. Render hooks handle text, thinking, tools and turn completion. Tool hooks, prompt transformers, session lifecycle and compaction hooks can influence behavior. In-process Lua code shares application authority.
- **Settings and secrets.** config_paths, settings_manager and trust handle global settings and trusted .psi/settings.json merges. auth_storage handles auth.json API keys and OAuth refresh data. credential supports environment substitution and cached shell-command resolution. Preserve configuration precedence where safe. Exclude command-derived secrets and project control over credential sources.
- **Terminal and interruption.** tui_runtime, tui_app, tui_layout, tui_renderer, tui_editor_paste, keybindings and tui_components separate editor state, undo, completion, pickers, paste, transcript, status, markdown and diffs. src/runtime/tui_mode.c and src/core/wcwidth.c provide terminal primitives. CLI readline and abort signaling, scheduler ticks, abort_check and tool_shell polling bridge interactive interruption to active work.
- **Native boundary.** src/lua/vm.c registers file slices, paths, writes, directory operations, clocks, randomness, JSON, docs, cell-width helpers and tool entrypoints. src/core/session.c owns the active cache. http_async.c, http_buffered.c and http_tls.c own HTTP transport. process.c, abort.c and random.c supply process, interruption and entropy primitives. Replace these families through Hull modules. No C host or Lua runtime is part of Forge.

## Upstream license

Verbatim from the pinned [LICENSE](https://github.com/siraben/psi/blob/6ff49a026dac702227338a3983e4b0e8b4971fd6/LICENSE).

```text
MIT License

Copyright (c) 2026 Ben Siraphob
Copyright (c) 2025 Mario Zechner

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```
