# Standalone Forge · S1 pilot

[Build the executable](../README.md#standalone-forge) with Hull 0.30.3. Install just the resulting `forge` binary on the matching platform. Run it from a project directory. The working tree is read-only. No model is embedded.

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

Use a lowercase DNS hostname without port or scheme for HTTPS on port 443. Supply the bearer key through the hidden stdin prompt or protected stdin in headless mode. The only plain HTTP form is `127.0.0.1:PORT` without credentials. A local listener can forward data elsewhere. Use `--provider herding` with an approved HTTPS host to request Herding Sparks discovery. No automatic provider fallback is available.

All inference bodies pass the existing authorization, reservation and attempt sequence. The loopback policy is limited to operator sessions and binds the exact port, route, model and serialized payload. Physical server identity, fine-grained provenance and general confidentiality remain unqualified. The enterprise broker is outside this execution path.

## Workspace and control

- `--include` selects individual UTF-8 files or directories. Supplying paths authorizes disclosure of their selected contents, task notes, tool results and history to the configured endpoint. Preview the paths first. Directory discovery uses a [source suffix list](../lib/standalone/workspace.ts), skips hidden paths, symlinks and common build directories, and does **not** implement Git ignore rules. Include AGENTS.md explicitly when selecting subdirectories. Without selections interactive mode asks for confirmation. Headless mode requires explicit selection.
- The root filesystem grant is broader than the application selection. Use a trusted, stable checkout. The baseline digest covers selected paths and text, including uncommitted changes. It is not a Git commit or an atomic snapshot. Limits are 256 files, 32 KiB each and 256 KiB combined. Narrow the selection when needed.
- Repeating `--allow-write FILE` permits proposed edits to selected files only. During generation type to steer, use `/follow TEXT` to queue a follow-up or Ctrl-C to cancel. Use `--line` for line input without active steering.
- `/task` shows the objective, constraints, decisions, evidence and open obligations. Add notes with `/constraint`, `/decision`, `/evidence` or `/obligation` followed by text. Change the goal with `/objective TEXT`. Resolve an obligation with `/resolve N` using one-based order. Only operator commands update these fields. They survive `/compact`, forks and resume. Each engineering request includes the current task projection. It drops stale evidence when the overlay digest changes and limits evidence to the configured context budget. Mandatory facts can exhaust a small context.
- Inspect `/diff` before `/approve`. Use `/undo` or `/reject` for pending changes. Approval records an overlay revision. No file is applied. Quit with `/quit`.
- Repeat the same selection, endpoint and model for `--resume ID` or `--continue` (most recently updated matching session). Repeat write grants to edit or approve. The directory hint comes from PWD. It is not authenticated. A changed baseline prevents matching. Use `--review` to inspect JSON locally and `--export` to print the approved patch when nothing remains pending. Save the patch outside the selection and run `git apply --check` independently.

```sh
forge --headless --include src --include tests "Explain the current tests"
forge --review --include src --include tests --resume SESSION_ID
forge --export --include src --include tests --resume SESSION_ID > ../review.patch
```

The headless response includes the proposal and answer. Run receipts record provider usage including probes, unresolved requests, tool outcomes, baseline, overlay digest and elapsed time. Completed turns can contain denied tools. Check `toolErrors` and `verification` separately. No tests run on the proposed change. SQLite under Hull state `hull-forge/forge.db` stores plaintext snapshots, history, receipts and task notes. Protect this directory. The last completed checkpoint survives interruption. No in-flight recovery is promised. Existing limits include 16 turns per session, a three-minute turn timeout, a ten-minute authorization lifetime and 16 MiB per checkpoint.

## Qualification · macOS ARM64

Before source review, the native suite passed 88 root checks, 38 staged checks and one SSE framing check. A relocated build contacted a synthetic [Hull loopback fixture](../qualification/standalone/fixture.ts.in) using real HTTP and buffered SSE events. Separate injected streams split data across reads. Two fragmented edit calls changed a.ts and b.ts in an overlay. Resume, review, approval, compaction, continued task projection and export passed. Git accepted the patch in a dirty repository with the original index and working files preserved.

Negative controls covered invalid arguments, wrong probe values, schema refusal, usage accounting, context overflow, unapproved export, changed baseline, hidden paths and symlinks. In a foreground terminal steering queued and Ctrl-C yielded a cancellation receipt with one unreported request. Background SIGINT did not reliably cancel. A background SIGTERM stopped the process without a final receipt. Inspect saved state after interruption.

**Independent source review.** The reviewer verified 27 changed files against the frozen manifest (SHA-256 `059417734da07349cc09051420608a1bdf280c41ad86e71c4eba8826a96afd16`). Four findings were corrected and closed by source inspection. Each session switch now acquires its own transport and usage meter. Receipts contain ordered session segments and the top-level usage refers to the last segment. The final proposal comes from the completed session instead of a later database read. Resumed edit grants stay within the selection. Compatible discovery returns fresh model descriptors to keep the tool probe cache stable. Strict type checking, native build and actual source selection passed after correction. The synthetic campaign was paused before these fixes.

**Open gate.** No independent live model or sustained network streaming performance has been qualified. Repeat the two-file assignment with an authorized local model, test steering and cancellation during generation, compare headless and interactive patch results and independently verify the work. No frontier benchmark was run.

## Platform findings

Reviewed Hull v0.30.3 and local revision `e102c1e85129881af5a10fc2ceaf8b8d189defb8`. [Pinned source references](standalone-harness-plan.md#hull-feasibility) describe the interfaces. Native checkout reads work. Atomic replacement lacks a version condition and cannot guarantee multi-file atomicity. S2 needs a conflict contract, a per-path journal, post-write reconciliation and guarded undo before checkout application.

The command broker starts children in / and restricts descendant processes on Linux and macOS. A declared single-process stdin checker is plausible. General builds remain unqualified. Preserve the hardened profile. A separate development backend should accept only an approved recipe, workspace directory, exact materialized overlay revision, environment and limits. Bind cancellation to the entire process tree. Return bounded output, truncation, timeout, signal, exit status, revision and verification scope. Label every such result **host execution without VM isolation**. This is a feasibility finding only.

## Evaluation plan

After local-model qualification, start with pinned historical Forge and Keel tasks with hidden independent acceptance tests. Compare an incumbent, Forge with basic context, and Forge with persistent evidence and deterministic selection. Match models, inputs and budgets. Include bug fixes, multi-file refactors, regression diagnosis, architectural constraints and interrupted sessions. Count costs of failed attempts and divide cohort cost by independent acceptances. Track regressions, intervention, compaction, time and recovery separately.

## Python inventory

The standalone build, native tests and runtime need no Python. The earlier repository contains 20 tracked Python files. Two utilities prepare Git snapshots and Hull captures. Fifteen qualification files cover process drivers, architecture checks, experiments and formal models. Three scripts preserve historical review evidence. Legacy CI still invokes Python. This pilot leaves those prior workflows and signed evidence intact.
