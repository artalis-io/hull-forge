# Hull Forge

Hull Forge is a standalone coding agent written in Hull TypeScript. It reads selected files from an existing repository, works with a configured model, and proposes edits in a persistent overlay. You can steer a turn, inspect the diff, resume a session and export an approved Git patch. **Forge leaves the checkout and Git index untouched.**

**v0.1.1 · Supervised engineering.** Native builds cover macOS ARM64, Linux ARM64 and Linux x86-64. In the [Forge and Keel trial](docs/evidence/supervised-2026-12-21/README.md), a two-file TypeScript refactor passed external checks and a guided build-script edit matched the historical fix. Two answers contained incorrect source references. Check citations and verify patches independently. Forge does not apply changes to the checkout or run a general build–test–repair loop.

**Using Codex?** The [native Forge MCP integration](docs/codex-mcp.md) lets Codex locate symbols and possible callers in an explicit selection without Forge making inference requests. A separate operator-started worker supports bounded delegation. Both profiles currently build from source and are absent from the v0.1.1 archive.

## Install

Download the archive for your machine and `SHA256SUMS` from [the v0.1.1 release](https://github.com/artalis-io/hull-forge/releases/tag/v0.1.1). Run the following in the download directory. Choose `linux-arm64` or `linux-x86_64` on Linux and use `sha256sum -c -` if `shasum` is unavailable.

```sh
platform=macos-arm64
package="forge-0.1.1-$platform"
grep -F "  $package.tar.gz" SHA256SUMS | shasum -a 256 -c - &&
  tar -xzf "$package.tar.gz" &&
  mkdir -p "$HOME/.local/bin" &&
  install -m 755 "$package/forge" "$HOME/.local/bin/forge"
export PATH="$HOME/.local/bin:$PATH"
forge --version
```

Begin with [a project](#try-a-project). You can inspect files and saved sessions offline. For reasoning, configure an OpenAI-compatible endpoint or [Herding Sparks](#connect-to-herding-sparks).

The [S2 operator guide](docs/standalone-s2.md) covers atomic overlay edits, task plans, opt-in context planning, terminal review, offline symbol lookup and local external verification reports. Imported reports are advisory and require independent verification.

See [standalone hardening](docs/standalone-hardening.md) for offline definitions, callers and impact queries, large project instructions, bounded read pages, terminal review, 16-turn session continuation and explicit external repair handoffs. The [matched S2 trial](docs/evidence/standalone-live-2026-12-20/s2-matched.md) found higher token use with planning and reuse. Both options remain off by default.

## Build from source

Build from a trusted checkout with [Hull 0.30.3](https://github.com/artalis-io/hull/tree/v0.30.3). For a release installation missing the terminal feature, run `hull feature install tui` once on the build machine.

```sh
stage=$(mktemp -d)
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --arch="$(uname -m)"
hull build "$stage/src" -o "$PWD/forge"
./forge --help
./forge --list --include lib/project/changes.ts --include lib/project/review.ts
```

Copy just `forge` to a matching machine. It embeds Hull. No Python, Node.js, Docker, external supervisor, MCP server or Hull-VM is required. The model runs separately. The repository’s default `hull build .` builds an older offline fixture.

## Use Forge with Codex

From the Forge checkout, build the optional MCP tools with Hull 0.30.3. Registration uses Bash, jq and the Codex CLI. This example selects just the activity display and its tests.

```sh
sh scripts/build-mcp.sh "$HOME/.local/bin"
"$HOME/.local/bin/forge-codex" setup --include lib/project/activity.ts --include tests/test_activity.ts
"$HOME/.local/bin/forge-codex" doctor
```

Open a new Codex thread in this trusted checkout and ask “Use Forge MCP to find the definition and callers of activityRows.” The default server can inspect the selected files offline. Tool results may enter your Codex model’s context.

Forge [checks source references](docs/citations.md) separately from the answer. In a [two-job Mistral trial](docs/delegated-editing.md), a single-file repair passed independent tests and a two-file refactor exhausted its output allowance.

Setup writes only the project’s `.codex/config.toml`. If that file exists, substitute `print` for `setup` and merge the block yourself. For [delegated jobs](docs/codex-mcp.md#opt-in-to-a-worker), the operator separately grants a worker its files, model, inference budget and result permissions. A returned patch still needs review and verification.

## Try a project

Run from the repository root with `forge` on your PATH. Start by previewing the selection. This example uses Forge’s own source.

```sh
forge --list --include lib/project/changes.ts --include lib/project/review.ts
```

Set your approved endpoint and exact model ID. The example uses an existing OpenAI-compatible server on loopback. Replace the port and model as needed. The provider check sends two metered synthetic requests without project files.

```sh
export FORGE_HOST=127.0.0.1:8080
export FORGE_MODEL=your-model-id
forge --check-provider
```

Only include files you are authorized to send. Directory scans use file-type filters and **do not honor Git ignore rules**. Explicitly include project guidance such as `AGENTS.md` when needed. SQLite holds plaintext source, prompts, tool results and task notes in the private Hull state directory.

```sh
forge --include lib/project/changes.ts --include lib/project/review.ts \
  --allow-write lib/project/changes.ts \
  --constraint "Preserve the existing approval rules" \
  "Explain how pending edits are approved and clarify the lifecycle in comments"
```

`--allow-write` permits proposals for selected files. It grants no checkout write access.

For a larger directory, preview the full selection offline. Development mode indexes larger selections and reads files on demand. Every selected file is eligible for disclosure. Keep write grants narrow.

```sh
forge --list --include lib
forge --provider herding --include lib --tool-calls 12 --rounds 8 --timeout 180
```

The default development profile allows 64 tool calls and 48 rounds per turn with a 900-second timeout. Longer turns can cost more. Use `--profile qualification` for the previous 8-call, 12-round, 180-second profile and small snapshots. See [turn budgets](docs/standalone.md#turn-budgets) for provider limits and continuation.

For headless development, `--requests 4` limits the entire job to four inference requests, including the tool probe. The last request accepts text or, with `--batch-edits` and a tool call remaining, one atomic `edit_batch` with completion metadata. A valid batch can also finish the job early. Approval and verification remain separate.

### Terminal controls

Omit the initial task to open the full-screen composer. The anvil banner shows the provider, model, runtime, workspace and execution mode. A fresh composer waits for a task. A restored session shows **Session ready** once initialization succeeds. This describes local session state and makes no provider health claim. The runtime label includes the architecture when staged with `--arch` for the native target.

The full-screen TUI formats assistant replies during streaming and in scrollback. It supports Markdown headings, emphasis, inline code, fenced blocks, lists and quotes. Use `--line` for the original Markdown. Diffs and tool output stay literal.

During generation, type to steer, use `/follow TEXT` to queue a follow-up, or press Ctrl-C to cancel. Once idle, use `/help` for commands.

The terminal footer shows the latest agent request against its context window. A `~` marks estimated input. Once usage arrives, the count includes the reported output. Compaction clears the old measurement until the next request. Tool calls reset each turn. The token totals cover this session segment, including probes and compactions. A request without a usage report appears as unreported, including while it is in flight. On narrow screens, `C` counts compactions and `*` flags incomplete usage.

- Press Tab on an empty draft for local task suggestions. Type `/` to see available commands. Use Up/Down to select, Tab to fill the draft, Escape to dismiss, and Enter to submit the typed line. Before the first task, the menu offers starter prompts and `/quit`. During generation it offers `/follow`.
- After a space, `/diff`, `/approve` and `/reject` suggest pending files. `/instructions`, `/dependencies` and `/impact` suggest selected paths. Suggestions are local and do not call the provider.
- Use Left/Right and Home/End to edit, Up/Down to recall input, and Escape to clear. Pasted lines become one draft. Enter submits it.
- Scroll the transcript with Ctrl-B and Ctrl-F. The screen adapts to resizing. Diffs use both signs and colors.
- Each tool call has a status row with its requested path, range or revision and its reported result size or failure reason. Ctrl-T reveals or hides search patterns across the current scrollback. Avoid revealing them while screen sharing. Tool rows omit file bodies, replacement text and results.
- Set `NO_COLOR=1` for monochrome or pass `--line` for plain prompts without live steering. Dumb terminals and redirected input or output use line mode. Use `--headless` or `--stdio` for automation.

| At the prompt | Effect |
|---|---|
| `/task`, `/constraint TEXT`, `/decision TEXT` | Inspect the goal and record durable requirements |
| `/evidence TEXT`, `/obligation TEXT`, `/resolve N` | Track revision-specific evidence and open checks |
| `/compact`, `/sessions`, `/fork ID` | Condense history, find saved sessions or branch a proposal |
| `/files`, `/usage` | Inspect pending file ranges and provider token accounting |
| `/diff`, then `/approve` or `/approve PATH` | Review pending changes and approve all or one file |
| `/undo`, `/reject`, `/quit` | Undo a pending turn, discard pending edits or exit |

Use `forge --sessions` and `forge --history SESSION_ID` to browse saved work offline. If selected files changed, [preview reconciliation](docs/standalone.md#when-the-checkout-changes) before starting a new session.

Repeat the same selection, endpoint and model to resume or export. Use the session ID shown by Forge. Changed selected content invalidates the baseline. Regrant editable paths when continuing work.

```sh
forge --include lib/project/changes.ts --include lib/project/review.ts --resume SESSION_ID --review
forge --include lib/project/changes.ts --include lib/project/review.ts --resume SESSION_ID --export > ../forge.patch
git apply --check ../forge.patch
```

Export requires an approved patch with no pending edits. Git checks whether the patch applies. You still need to apply it and independently verify the resulting code.

For a trusted local editor, use `forge --stdio --include PATH`. The [editor protocol](docs/editor-stdio.md) supports persistent turns, review, approval and Git patch export over private pipes. No plugin is required.

For automation, `forge --headless --include PATH "TASK"` emits JSON. Inspect the proposal, tool outcomes, usage and verification status. A completed turn can include refused calls. A failed attempt can leave a resumable `suspended_budget` task with pending edits. See the [standalone guide](docs/standalone.md) for limits, recovery, cancellation and receipts.

## Connect to Herding Sparks

The standalone CLI defaults to Chat Completions with streaming, tool calls and usage reporting. Plain HTTP is restricted to `127.0.0.1:PORT` without credentials. For HTTPS use a lowercase DNS hostname on port 443 and provide the bearer key through the hidden prompt or protected stdin.

For Herding Sparks, set `FORGE_HOST` to the approved HTTPS hostname and pass `--provider herding`. Older gateway profiles use `HSCLI_API_HOST`, a protected key file outside the checkout and an explicit deployment ID. See [gateway integration](docs/herding-sparks-integration.md) and [snapshot profiles](docs/project-pilot.md).

Inference requests use the application disclosure boundary. Local servers can forward data. Forge has no platform-enforced confidentiality qualification. The [enterprise runtime track](docs/resumption.md) is paused.

## Verify a checkout

The root and standalone suites use Hull. The staged tests use injected responses and require no live credentials.

```sh
hull test .
stage=$(mktemp -d)
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --tests
hull check "$stage/src"
```

The [progress and reuse guide](docs/standalone.md#progress-and-read-reuse) explains the private evidence cache and optional `--reuse-reads` projection. [Offline replay](docs/evidence/standalone-live-2026-12-20/reuse.md) measured history bytes only.

The [live comparison](docs/evidence/standalone-live-2026-12-20/matched.md) records incomplete turns and guided edits separately. The [opt-in macOS host check](docs/host-execution-contract.md) covers two JSON configuration flags. Project builds and tests still require independent execution.

The [qualification record](docs/standalone.md#qualification--macos-arm64) distinguishes fixture results from live inference. Earlier [project trials](docs/project-qualification.md) used Herding Sparks on synthetic edits. Legacy experiments and broader CI still use Python. Those tools are separate from the standalone build, tests and runtime.

## Project guide

- [Roadmap](docs/roadmap.md) and [standalone architecture assessment](docs/standalone-harness-plan.md)
- [Task state and workspace limits](docs/standalone.md#workspace-and-control) and [disclosure policy](docs/disclosure.md)
- Optional [MCP supervision](docs/supervision.md), [budgeted delegation](docs/delegation.md) and [offline routing](docs/model-routing.md)
- [Contributor instructions](AGENTS.md) and [Claude Code instructions](CLAUDE.md)

## Contributing and licensing

Read the [contributor terms](CONTRIBUTING.md) before submitting changes. Each commit requires a sign-off acknowledging copyright assignment to Artalis Ltd.

Hull Forge is available under [AGPL-3.0-or-later](LICENSE) or a separate commercial agreement. See [licensing options](LICENSING.md) or contact <licensing+site@artalis.io>. Preserve the [upstream psi MIT notice](docs/upstream-psi-inventory.md#upstream-license) with derived code and distributions.
