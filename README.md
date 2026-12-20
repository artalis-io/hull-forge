# Hull Forge

Hull Forge is a TypeScript coding agent harness built on [Hull](https://github.com/artalis-io/hull/tree/v0.30.3). Import a text snapshot, work with a model through Herding Sparks, review changes and export a Git patch. Forge can save project sessions in SQLite and delegate a single file to a separate read-only reviewer.

The default `app` is a small offline demonstration with one approved fixture read. The project profiles work on supplied files. Shell commands, direct checkout writes and isolated build jobs are unavailable.

| Executable | Build and test | Purpose |
|---|---|---|
| `forge-project` | `sh qualification/project.sh` | Preview context and tool calls offline, check approvals and export Git patches |
| `forge-hs-project` | `sh qualification/hs-project.sh` | Run a one-shot or interactive project session |
| `forge-hs-project-session` | Same command | Search, resume, branch and compact saved project sessions |
| `forge-hs-project-tui` | `sh qualification/terminal.sh` | [Steer a running turn](docs/project-pilot.md#terminal-steering) in a saved session with Hull's optional TUI feature |
| `forge-mcp` | `sh qualification/mcp.sh` | Answer read-only MCP queries about selected Hull facts, symbols and proposed changes |
| `forge-delegate` | `sh qualification/delegate.sh` | Run one scoped worker with a deadline, request limit and token budget |
| `forge-route` | `sh qualification/route.sh` | Preview a deployment using matched evidence offline |
| `forge-supervise` | `sh qualification/supervise.sh` | [Resolve evidence, manage context budgets and dispatch an explicit worker](docs/supervisor.md) |
| `forge-work` | `sh qualification/work.sh` | Track dependent tasks and compare direct and delegated costs |

## Supervise a project

Follow the [Forge MCP setup](docs/supervision.md) to prepare a private capture and connect a client over stdio. The server resolves captured facts, returns compact references and reports changed files. [Supervisor workflows](docs/workflows.md) track dependencies and measure costs across restarts. Use [budgeted delegation](docs/delegation.md) to submit a scoped task and retrieve its proposal separately. Use the [offline routing preview](docs/model-routing.md) to compare recorded worker outcomes without inference. The [supervision roadmap](docs/roadmap.md#development-supervision-workstream) covers model routing and isolated verification.

## Try it offline

Install Hull 0.30.3 and run these commands from a trusted checkout. The scripted provider needs no gateway account.

```sh
hull app.ts -- --approve-read
hull build .
./app
./app --approve-read
```

Compare the two standalone runs. The first records a denied read and continues the conversation. The second reads the fixture once and reports `copper lantern`. Both can exit successfully. Keep the fixture beside the executable under `fixtures/`. To try cancellation, run `./app --slow --approve-read` and press Ctrl-C.

## Work on a project snapshot

The [project guide](docs/project-pilot.md) shows how to select relevant files, explore and edit a snapshot locally or through a dedicated Herding Sparks profile, and review and approve a patch offline. Use [interactive sessions](docs/project-pilot.md#interactive-project-sessions) for multi-turn editing with `/diff`, `/approve`, `/reject` and `/undo`. The project gateway can disclose any file in the supplied snapshot. Only use approved data and destinations.

Use [streaming project turns](docs/project-pilot.md#streaming-a-project-turn) with `--events` for JSON Lines progress and a final proposal. Embedded clients can steer, queue follow-ups, cancel and reconnect observers.

For TypeScript and JavaScript, add `--map-tokens 192` during import to include a [symbol map](docs/project-pilot.md#symbol-map) with definition lines and possible callers. It shares the project context budget and defaults to off.

Project tools default to `read`, `ls`, `find` and `grep`. Add `--allow-write PATH` for scoped `edit` and `write`. Use `--tools read,grep` to narrow the session or `/tools read` for one turn. With a gateway profile, `--review-file PATH` enables [delegated review](docs/project-pilot.md#delegated-review) for that file. A reviewer can add inference charges.

The [saved project profile](docs/project-pilot.md#saved-coding-sessions) persists snapshots, pending edits, approvals and undo history in plaintext SQLite. Search locally with `--sessions MODEL [query]`, inspect lineage with `--tree MODEL ID`, or use `/fork experiment 2` to branch from turn 2 without write grants. [Import selected Git paths](docs/project-pilot.md#import-a-working-tree) and [export reviewed patches](docs/project-pilot.md#export-a-git-patch) separately. The [live qualification](docs/project-qualification.md) used synthetic data on macOS ARM64.

[Skills and prompt templates](docs/project-pilot.md#skills-and-reusable-prompts) are available from the imported snapshot. Inspect them with `/skills` and `/prompts`, or invoke one with `/skill:review-change total.ts`. Try the [example project](examples/project-resources/).

## Try durable sessions offline

Run `sh qualification/sessions.sh` to build and test `forge-session`. The [session pilot](docs/session-pilot.md) shows how to reopen a scripted conversation, branch at a completed turn, supply a summary and inspect a redacted replay. Its SQLite file contains plaintext fixture data.

## Connect to Herding Sparks

The commands and flags in this section use the fixture profile. The [project profile](docs/project-pilot.md#tool-selection) takes a list of tool names after `--tools`.

Build the separate network-enabled executable with `./qualification/herding.sh`. This runs simulated gateway tests and a missing-key check offline. The default `app` retains its offline manifest.

Every live inference profile writes [disclosure receipts](docs/disclosure.md) to SQLite. Use `--hull-d FILE` before application arguments to select a private database and share its revocations across profiles. Use a directly addressed model. A different advertised deployment is refused. These application checks assume a trusted gateway. Platform isolation and general confidentiality remain unqualified.

For live requests, set `HSCLI_API_HOST` to an approved lowercase DNS hostname without a scheme, port or path. Set `KEY_FILE` to a protected key file outside the checkout. The client reads the key from standard input and uses HTTPS on port 443. Live requests can incur charges.

```sh
export HSCLI_API_HOST
./forge-hs --hs --models < "$KEY_FILE"
./forge-hs --hs --turn "$MODEL_ID" "Reply briefly" < "$KEY_FILE"
```

Set `MODEL_ID` to a discovered model before the second command. Repeat `--turn MODEL_ID "prompt"` to share history across turns, including model changes. Only use deployments approved for the full conversation and any fixture contents. The adapter rejects advertised automatic and cloud routes. A missing route header cannot establish where inference ran.

| Option | Effect |
|---|---|
| `--tools` | Run an echo probe before offering the read tool. Reads still require approval. |
| `--approve-read` | With tools enabled, authorize one fixture read. |
| `--approve-session-read` | With tools enabled, authorize repeated fixture reads for this session. |
| `--max-output`, `--max-context` | Bound output tokens and estimated context within discovered limits. |
| `--timeout-ms` | Set the session deadline, default 180,000 ms. Expiry exits 124. |

### Talk to the model

For a line-oriented session, run the following command in a terminal after setting the gateway host and model. Enter the key at the hidden prompt. Leave stdin connected to the terminal so you can type messages.

```sh
./forge-hs --hs --interactive "$MODEL_ID" --auto-compact
```

Try `/help`, `/model`, `/session`, `/compact` and `/quit`. With `--tools`, type `/approve-read` before a message to allow one fixture read during that turn. Interactive mode rejects the batch approval flags.

Both gateway executables accept `--auto-compact` in interactive and batch modes. It can incur extra model calls to summarize older messages. See [context management](docs/session-pilot.md#model-compaction-and-overflow) for the limits and retry policy.

### Save gateway conversations

Build `forge-hs-session` with `sh qualification/hs-session.sh`. This opt-in profile binds each conversation to one gateway hostname, requested model and advertised deployment. It stores plaintext prompts, answers and tool results. Review the [persistence instructions](docs/session-pilot.md#saved-gateway-conversations) before using it. The original `forge-hs` keeps conversation history in memory.

## Verify a checkout

```sh
hull test .
sh qualification/sse.sh
sh qualification/smoke.sh
./qualification/herding.sh
sh qualification/sessions.sh
sh qualification/hs-session.sh
sh qualification/project.sh
sh qualification/hs-project.sh
sh qualification/import.sh
sh qualification/mcp.sh
sh qualification/delegate.sh
sh qualification/route.sh
sh qualification/work.sh
sh qualification/supervise.sh
python3 qualification/architecture.py
```

These checks run offline. The [P2 qualification report](docs/p2-qualification.md) covers macOS ARM64, Linux ARM64 and Linux x86-64. Both live model IDs resolved to one deployment. The Linux ARM64 multi-call trial produced an extra read. Cancellation before response headers can leave upstream work running.

## Project guide

- [Harness comparison and prioritized gaps](docs/harness-review.md)
- [Architecture](docs/architecture.md) and [threat model](docs/threat-model.md)
- [P1 offline pilot](docs/p1-qualification.md) and [Herding Sparks protocol](docs/herding-sparks-integration.md#p2-compatibility)
- [Roadmap](docs/roadmap.md) and [agreed P3 disposable job scope](docs/jobs-v1.md)
- [Engineering review and source revisions](docs/p0-report.md) and [psi parity](docs/upstream-parity-matrix.md)
- [Agent contributor guide](AGENT.md) and [Claude Code instructions](CLAUDE.md)

## Contributing

Read the [contributor terms](CONTRIBUTING.md) before submitting changes. Each contribution requires a commit sign-off acknowledging copyright assignment to Artalis Ltd.

## License

Hull Forge is available under [AGPL-3.0-or-later](LICENSE) or a separate commercial agreement with Artalis. See [licensing options and component scope](LICENSING.md) or contact <licensing+site@artalis.io>.

Preserve the [upstream psi MIT notice](docs/upstream-psi-inventory.md#upstream-license) with derived code and distributions.
