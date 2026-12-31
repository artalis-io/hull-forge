# Standalone Forge

[Build the executable](../README.md#standalone-forge) with Hull 0.30.3. Install just the resulting `forge` binary on the matching platform. Run it from a project directory. The working tree is read-only. No model is embedded.

The [session architecture](standalone-architecture.md) describes the shared terminal and headless API and the distinction between turn completion, patch approval and engineering acceptance.

## First session

Set the exact operator-approved deployment and endpoint. Use a trusted loopback service on a dedicated port. The placeholder below must match your server.

```sh
export FORGE_HOST=127.0.0.1:8080
export FORGE_MODEL=your-model-id
forge --list --include src --include tests
forge --check-provider
forge --include src --include tests --allow-write src/total.ts --allow-write tests/total.ts \
  --constraint "Preserve the public API" "Correct the total and update its tests"
```

Only run the last two commands with authorization. The probe sends two metered synthetic requests. It checks an echo tool call and a strict single-field JSON readiness response. This sample cannot establish support for arbitrary schemas. Normal coding sessions probe tool use independently. Chat Completions streaming, valid terminal frames, prompt and completion usage are required. The compatible adapter uses configured limits (`--context 8192 --output 1024` by default). Set them to the deployment’s actual limits. Reasoning deltas can be received. Reasoning controls are unqualified.

For a persistent editor connection see [stdio v1](editor-stdio.md). It requires explicit file selection and uses a separate credential preamble for HTTPS. See [checkpoint compatibility](standalone-architecture.md#checkpoint-compatibility) before switching versions.

Use a lowercase DNS hostname without port or scheme for HTTPS on port 443. Supply the bearer key through the hidden stdin prompt or protected stdin in headless mode. The only plain HTTP form is `127.0.0.1:PORT` without credentials. A local listener can forward data elsewhere. Use `--provider herding` with an approved HTTPS host to request Herding Sparks discovery. No automatic provider fallback is available.

All inference bodies pass the existing authorization, reservation and attempt sequence. The loopback policy is limited to operator sessions and binds the exact port, route, model and serialized payload. Physical server identity, fine-grained provenance and general confidentiality remain unqualified. The enterprise broker is outside this execution path.

## When the checkout changes

Ordinary resume still checks the exact baseline. To find earlier work, run these offline commands in the original project directory. They read private state without scanning the current checkout or needing provider credentials.

```sh
forge --sessions
forge --history SESSION_ID
```

The list returns up to 50 entries. Use `--sessions 50` for the next page. History includes saved user and assistant messages, task notes, selected paths and patch bodies. Compaction may limit the available messages. Treat the output as confidential.

Configure the original provider, host and model. Select the new files explicitly. Previewing a transfer does not contact the endpoint.

```sh
forge --reconcile SESSION_ID --include src --include tests
```

Inspect the changed paths, integrated edits, conflicts, remaining proposal and carried task state. A file matching the original or previously approved intermediate version can receive the remaining edit. A file already matching the proposal needs no edit. Diverging content or a missing edited file blocks the whole transfer. Resolve conflicts outside Forge and preview again. This comparison operates on whole files.

To start inference on a fresh session, supply the top-level preview digest, repeat the selection and grant each transferred path. Include any other paths the new turn may edit.

```sh
forge --reconcile SESSION_ID --include src --include tests \
  --accept-plan DIGEST --allow-write src/total.ts "Recheck the proposed fix"
```

Accepting the plan authorizes the new turn. Transferred changes remain pending review. Forge retains objectives, constraints, decisions, obligations and the deployment pin. It reopens plan steps and drops old evidence, cached reads, chat history and verification reports. The source session and checkout stay unchanged. A changed plan requires another preview.

## Turn budgets

| Profile | Tool calls | Rounds | Seconds | Context / output tokens |
|---|---:|---:|---:|---:|
| Development, Herding Sparks | 64 | 48 | 900 | Up to 65,536 / 4,096 |
| Development, OpenAI-compatible | 64 | 48 | 900 | 8,192 / 1,024 |
| Qualification | 8 | 12 | 180 | 8,192 / 1,024 |

Development is the default. Set `--tool-calls` (1–128), `--rounds` (2–96) and `--timeout` (1–900 seconds) per turn. One round can request several tools. Probes, retries and compaction can add inference requests. Once tool calls run out, Forge asks for a text answer. The last round normally has the same restriction, with one exception for headless batch editing. An oversized batch is skipped in full. A timeout, exhausted context, interrupted stream or expired authorization can still prevent an answer.

### Counted admission

Source builds accept `--provider herding --headless --requests 4 --token-budget 16384` for a development run. This opt-in ceiling spans inference requests in one invocation, including the tool probe and compaction. A new invocation starts a new allowance. Select a direct deployment advertising `hs_token_budget` version 1. Missing support stops the run before the probe. The [r99 timer trials](evidence/keel-timer-2026-12-25/counted-live.md) confirmed the ceiling on the tested Mistral deployment. Neither trial delivered a patch.

Forge reserves the remaining allowance before sending each request through the disclosure boundary. The gateway counts the templated input with the serving tokenizer and limits output to the smaller of the requested maximum and the remaining room. The receipt exposes `usage.tokenBudget` with `limit`, `used` and `reserved`. Cached input counts in full. An interrupted or invalid report holds the reservation. A valid overrun remains charged even when the response is rejected. Delegated workers use counted admission when advertised. On older services their input estimate can undercount, so avoid those services for jobs requiring a hard ceiling.

The [timer trial](evidence/keel-timer-2026-12-25/required-live.md) consumed 8,406 tokens before its last request. With 7,978 left and a 6,738-token prompt, the offline gateway fixture allows 1,240 output tokens. This arithmetic depends on tokenizer parity. Before enabling discovery, compare counts against real usage on every serving replica for the probe, multi-turn tools and required final edit. No timer success is implied.

### Request limits

Headless development also accepts `--requests N` (2–96). This optional cap counts inference attempts including tool probes, retries and compaction. Catalog lookups do not count. A failed stream still consumes a slot. The receipt records the cap in `usage.requestLimit`. With four requests and one probe, two requests can use the normal tools. The last available request or round accepts text, or a single terminal `edit_batch` when `--batch-edits` is enabled, the active grant permits it, the schema fits the context and at least one tool call remains. Reads, individual edits, writes and other tools are unavailable on that request. The batch consumes one tool call. All request, token, round and time limits still apply.

The opt-in `--headless --engineering` development mode adds a selection inventory and a multi-range form of `read`. The inventory lists up to 32 files within a 2,048-character row budget. If space is tight within the project token allocation, Forge drops hints first, then shortens or omits the inventory. It marks partial listings, includes editability and shows overlay revisions when known. Indexed files are still checked against the selected baseline on access. The task message carries the baseline. Listing a file grants no new authority.

All profiles accept `read` with a path and optional revision, for example `{"path":"src/timer.c","revision":1}`. A stale revision fails before a cached page can be returned. In engineering mode use `reads` instead of top-level path arguments for one to four compact ranges, for example `{"reads":[{"path":"a.ts","offset":20,"limit":8},{"path":"b.ts"}]}`. The response follows input order and allocates up to 4,096 bytes per distinct file within a 12,288-byte JSON result. Multiple ranges from one file share its allowance. Four distinct files each get roughly 3 KiB. Existing context and inference ceilings still apply. Each range returns compact source, the first line, total lines, current revision and a one-based `next_offset` when more lines exist. Continue with that offset and revision. Each range is capped at 256 lines or a smaller explicit `--read-lines` value. An invalid range fails the batch. Mixing top-level file arguments with `reads` is rejected. Request one range for a larger share of the byte budget. For C source and headers, `{"reads":[{"path":"src/timer.c","functionName":"kl_timer_fire"}]}` targets a lexical definition. Keep the name and revision on continuation and use absolute line offsets. The inventory can include `cFunctionHints` tuples of name, first line and last line for materialized files. Names are case-sensitive. Ambiguous or missing definitions return `function_unresolved`. The scanner masks strings and comments, skips directives and does no preprocessing or semantic resolution. Use explicit ranges for macros or unsupported syntax.

The existing `read` tool retains its normal paging and evidence format.

Per-segment receipts distinguish inference attempts (`usage.requests`), responses entering dispatch (`dispatchRounds`), completed, denied or failed calls (`toolCalls`) and successful items (`completedItems`). Each completed range or exact replacement counts once within a batch. Other successful calls count once. Oversized responses that never enter dispatch contribute no tool calls. Development streams can continue to terminal usage for these refused batches within existing frame, size and time limits. Interrupted streams without settled usage remain unreported.

Add `--required-final-tool` only to a headless development job with `--provider herding --batch-edits --requests N` and explicit writable files. The model catalog must advertise `hs_tool_choice` with `version: 1` and `required_single: true`. Without that support Forge reports `required_tool_unavailable` before sending the assignment. The normal synthetic tool probe may still consume one request. The [live synthetic check](evidence/keel-timer-2026-12-25/required.md) tested the wire format independently of discovery.

While a final tool slot and context space remain, this option requests exactly one call with parallel calls disabled. A worker lacking sufficient evidence can submit `{"edits":[],"completion":{"complete":false,"summary":"Missing revision","questions":[]}}`. Forge records an `incomplete` denial before write authorization and preserves a recoverable suspension at a clean budget boundary. Empty completed batches, partial batches marked incomplete and text in place of a required call cannot complete the task. If no slot or schema space remains, the text-only fallback still applies.

With `--headless --batch-edits` in development, a single successful `edit_batch` can end the turn early by including `"completion":{"complete":true,"summary":"Review both files","questions":[]}` alongside its edits. A batch with completion must be the sole call, have valid completion fields and include no accompanying prose. Forge rejects the batch if these conditions fail. Other calls in the same response are processed independently under their grants. All replacements must pass the usual revision and exact-match checks. Forge derives the proposal and digest from the working overlay and saves the checkpoint before returning the summary. Pending changes still require review and separate verification. Before the final request, an ordinary batch without completion leaves the turn open. On the final request, completion is mandatory for a batch. A refused terminal operation fails without another inference request. At a clean budget boundary Forge can checkpoint earlier pending work for explicit continuation.

Use `--context` and `--output` to configure the deployment. Herding Sparks applies advertised model and key limits and caps automatic output at a quarter of the effective window. Set compatible endpoint limits explicitly when they differ from the defaults. Larger allowances can increase inference consumption. Use `--profile qualification` for the original fixed turn behavior. Matched experiments and repair handoffs retain their own budgets.

## Workspace and control

- `--include` selects individual UTF-8 files or directories. Supplying paths authorizes disclosure of their selected contents, task notes, tool results and history to the configured endpoint. Preview the paths first. Directory discovery uses a [source suffix list](../lib/standalone/workspace.ts), skips hidden paths, symlinks and common build directories, and does **not** implement Git ignore rules. Include AGENTS.md explicitly when selecting subdirectories. Without selections interactive mode asks for confirmation. Headless mode requires explicit selection.
- Use a trusted, stable checkout. The filesystem grant extends beyond the selection. The baseline binds selected paths and text, including uncommitted changes. A scan is non-atomic and independent of Git.
- The persisted overlay base fits 256 files and 256 KiB combined, with 32 KiB per ordinary file and 64 KiB per recognized instruction file. Qualification requires the entire selection to fit. See [large instructions and bounded reads](standalone-hardening.md).
- Larger development selections use an index of up to 8,192 files, 1 MiB per file and 32 MiB total. Forge hashes the selection at startup, pins writable files, guidance and a small root README in the overlay base, and checks other files against their hashes on demand. Tool observations may persist in history. Read, list and search results support paging. Narrow the selection or write grants if the pinned files exceed the overlay limits. Start a fresh session to edit an unpinned file. If a read reports `workspace_changed`, inspect the checkout and reconcile before continuing.
- Repeating `--allow-write FILE` permits proposed edits to selected files only. During generation type to steer, use `/follow TEXT` to queue a follow-up or Ctrl-C to cancel. Use `--line` for line input without active steering.
- `/task` shows the objective, constraints, decisions, evidence and open obligations. Add notes with `/constraint`, `/decision`, `/evidence` or `/obligation` followed by text. Change the goal with `/objective TEXT`. Resolve an obligation with `/resolve N` using one-based order. Only operator commands update these fields. They survive `/compact`, forks and resume. Each engineering request includes the current task projection. It drops stale evidence when the overlay digest changes and limits evidence to the configured context budget. Mandatory facts can exhaust a small context.
- Use `/files` to list pending spans and `/usage` for provider totals and the estimated project allocation. Inspect `/diff` before `/approve`. Use `/approve PATH` or `/reject PATH` after a full review to decide one file. Each decision clears the review receipt and groups remaining edits into one undo step. Review again before the next decision. Use `/undo` or `/reject` for pending changes. Approval records an overlay revision. No file is applied. Quit with `/quit`.
- Repeat the same selection, endpoint and model for `--resume ID` or `--continue` (most recently updated matching session). Repeat write grants to edit or approve. The directory hint comes from PWD. It is not authenticated. A changed baseline prevents matching. Use `--review` to inspect JSON locally and `--export` to print the approved patch when nothing remains pending. Save the patch outside the selection and run `git apply --check` independently.

```sh
forge --headless --include src --include tests "Explain the current tests"
forge --review --include src --include tests --resume SESSION_ID
forge --export --include src --include tests --resume SESSION_ID > ../review.patch
```

The headless response includes the proposal and answer. Run receipts record provider usage including probes, unresolved requests, tool outcomes, baseline, overlay digest and elapsed time. Completed turns can contain denied tools. Check `toolErrors` and `verification` separately. No tests run on the proposed change. SQLite under Hull state `hull-forge/forge.db` stores plaintext snapshots, history, receipts and task notes. Protect this directory. The last completed checkpoint survives interruption. No in-flight recovery is promised. Checkpoints remain limited to 16 MiB. Authorization lasts ten minutes and can expire before a longer turn finishes. After 16 turns, use `--carry ID` with a reviewed session and a new prompt.

## Qualification · macOS ARM64

**Headless delivery, 2026-12-24.** After the [matched standalone trial](evidence/standalone-cache-2026-12-24/README.md), we tested the request cap offline with Hull 0.30.3. The [injected provider tests](../qualification/test_envelopes.ts.in) exercised probe, read, two-file edit and text answer in four requests. A final batch saved one request. A stale second edit left both files unchanged and a failed checkpoint save prevented delivery. The packaged CLI also contacted the [loopback fixture](../qualification/standalone/fixture.ts.in) with two files containing `old`. With `--headless --batch-edits --requests 4`, the prompt `finish batch` used two requests including the probe. The `edit both` control used three. Both returned pending proposals, left the checkout unchanged and reported verification as `not_run`. Live effectiveness remains unmeasured.

Before source review, the native suite passed 88 root checks, 38 staged checks and one SSE framing check. A relocated build contacted a synthetic [Hull loopback fixture](../qualification/standalone/fixture.ts.in) using real HTTP and buffered SSE events. Separate injected streams split data across reads. Two fragmented edit calls changed a.ts and b.ts in an overlay. Resume, review, approval, compaction, continued task projection and export passed. Git accepted the patch in a dirty repository with the original index and working files preserved.

Negative controls covered invalid arguments, wrong probe values, schema refusal, usage accounting, context overflow, unapproved export, changed baseline, hidden paths and symlinks. In a foreground terminal steering queued and Ctrl-C yielded a cancellation receipt with one unreported request. Background SIGINT did not reliably cancel. A background SIGTERM stopped the process without a final receipt. Inspect saved state after interruption.

**Independent source review.** The reviewer verified 27 changed files against the frozen manifest (SHA-256 `059417734da07349cc09051420608a1bdf280c41ad86e71c4eba8826a96afd16`). Four findings were corrected and closed by source inspection. Each session switch now acquires its own transport and usage meter. Receipts contain ordered session segments and the top-level usage refers to the last segment. The final proposal comes from the completed session instead of a later database read. Resumed edit grants stay within the selection. Compatible discovery returns fresh model descriptors to keep the tool probe cache stable. Strict type checking, native build and actual source selection passed after correction. The synthetic campaign was paused before these fixes.

**Live follow-up.** The [independent llama.cpp pilot](evidence/standalone-live-2026-12-20/README.md) demonstrated guided editing. The [matched fleet comparison](evidence/standalone-live-2026-12-20/matched.md) exposed budget failures. The [profile experiment](evidence/standalone-live-2026-12-20/envelopes.md) produced one independently accepted refactor under three profiles. Independent verification is still external for software builds. No frontier benchmark was run.

## Budget suspension

Standalone task receipts distinguish a failed inference attempt from a persisted task. A clean tool-call, output, round or campaign limit at a recoverable boundary yields `taskOutcome: suspended_budget` and a nonzero attempt exit. Inspect the ID with `--review --resume ID` and the same model, host and selection. Partial generations do not become assistant messages. Completed tool observations, the pending overlay, undo history, objective, constraints and obligations remain in the private checkpoint. No execution grant or review approval carries over for a pending diff.

Only a new operator prompt starts another attempt. Supply `--resume ID` and a continuation or use the interactive prompt. Repeat any write grants. The usual 16-turn cap still applies. Cancellation, malformed output, unconfirmed deployment, incomplete tool results and uncertain operations cannot create a budget checkpoint. A session switch or review alone makes no inference request. An experimental profile starts a fresh headless task. Continuing it is outside the matched campaign and requires separate operator authorization.

A complete response with a pending change is `awaiting_approval`. A response without a pending change is `unverified` until an independent oracle evaluates it. Agent receipts alone cannot establish engineering acceptance.

## Progress and read reuse

The local task checkpoint retains a bounded record of distinct successful observations, repeated observations, applied overlay mutations, operator-resolved obligations and reassessment notices. `/task` and the run receipt show counters. `--review --resume ID` includes the saved counters and recent fact digests alongside separately scoped verification outcomes. Only an authorized verifier can supply test results. A model's claims, time spent and reasoning tokens never count as verification.

- A fresh observation is a new query/result digest within the last 512 distinct observations. Novel text does not establish relevance. New diagnostic evidence counts even when no file changes. Three consecutive repeated observations produce an advisory strategy review at the turn boundary. This heuristic does not interrupt work, automatically request more inference or change the default turn budgets.
- After tool authorization, an exact read may reuse its private result. Cache keys cover path, normalized range, file revision and file bytes. A maximum of 32 entries point to content-addressed blobs. Edits invalidate stale entries. Restore and resume check the current revision, and restored blobs must match their digests. As with other checkpoints, the session database must be trusted. Blobs and progress metadata are excluded from task prompts. Normal tool responses still contain the requested evidence.
- `--reuse-reads` is an explicit per-invocation experiment. When an earlier matching read remains in the same prompt, Forge can point to that call. When the exact requested lines and revision already occur in a trusted project file message, it can return the path, first line, count, revision and any next offset. For multi-range engineering reads, Forge checks each page separately and keeps unmatched source and navigation metadata. Only smaller replacements are used. Failed reads, other tool outputs, original history and compaction inputs stay intact. The model still receives the evidence. No provider prefix-cache support or savings are assumed.

See the [offline measurement and capability check](evidence/standalone-live-2026-12-20/reuse.md). Reasoning controls remain disabled until a provider explicitly advertises an understood contract and a separate experiment is authorized.

## Platform findings

Reviewed Hull v0.30.3 and local revision `e102c1e85129881af5a10fc2ceaf8b8d189defb8`. [Pinned source references](standalone-harness-plan.md#hull-feasibility) describe the interfaces. Native checkout reads work. Atomic replacement lacks a version condition and cannot guarantee multi-file atomicity. S2 needs a conflict contract, a per-path journal, post-write reconciliation and guarded undo before checkout application.

The command broker starts children in / and restricts descendant processes on Linux and macOS. The [opt-in native host checker](host-execution-contract.md) uses stdin for a narrow JSON configuration check. It runs **on the developer host without VM isolation**. General repository builds need the [Hull-VM workflow](hull-vm-integration.md). The host checker cannot substitute for isolated execution.

## Evaluation plan

After local-model qualification, start with pinned historical Forge and Keel tasks with hidden independent acceptance tests. Compare an incumbent, Forge with basic context, and Forge with persistent evidence and deterministic selection. Match models, inputs and budgets. Include bug fixes, multi-file refactors, regression diagnosis, architectural constraints and interrupted sessions. Count costs of failed attempts and divide cohort cost by independent acceptances. Track regressions, intervention, compaction, time and recovery separately.

## Python inventory

The standalone build, native tests and runtime need no Python. The earlier repository contains 20 tracked Python files. Two utilities prepare Git snapshots and Hull captures. Fifteen qualification files cover process drivers, architecture checks, experiments and formal models. Three scripts preserve historical review evidence. Legacy CI still invokes Python. This pilot leaves those prior workflows and signed evidence intact.
