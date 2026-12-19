# Hull Forge

Hull Forge is a TypeScript agent harness with batch and interactive modes built on [Hull](https://github.com/artalis-io/hull/tree/v0.30.3). It streams model responses, checks tool calls against an approval policy, and returns each result to the model. In batch mode, a JSON event log shows what the model requested, what the operator allowed, and what ran.

The pilot has one tool. It can read up to 4,096 bytes from `fixtures/read.txt`. The default executables keep sessions in memory. Repository editing, shell commands and isolated jobs are outside the current pilot.

## Try it offline

Install Hull 0.30.3 and run these commands from a trusted checkout. The scripted provider needs no gateway account.

```sh
hull app.ts -- --approve-read
hull build .
./app
./app --approve-read
```

Compare the two standalone runs. The first records a denied read and continues the conversation. The second reads the fixture once and reports `copper lantern`. Both can exit successfully. Keep the fixture beside the executable under `fixtures/`. To try cancellation, run `./app --slow --approve-read` and press Ctrl-C.

## Try durable sessions offline

Run `sh qualification/sessions.sh` to build and test `forge-session`. The [session pilot](docs/session-pilot.md) shows how to reopen a scripted conversation, branch at a completed turn, supply a summary and inspect a redacted replay. Its SQLite file contains plaintext fixture data.

## Connect to Herding Sparks

Build the separate network-enabled executable with `./qualification/herding.sh`. This runs simulated gateway tests and a missing-key check offline. The default `app` retains its offline manifest.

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

Build `forge-hs-session` with `sh qualification/hs-session.sh`. This opt-in profile binds each conversation to one gateway hostname, requested model and advertised deployment. It stores plaintext prompts, answers and tool results. Review the [persistence instructions](docs/session-pilot.md#saved-gateway-conversations) before using it. The original `forge-hs` remains in memory.

## Verify a checkout

```sh
hull test .
sh qualification/sse.sh
sh qualification/smoke.sh
./qualification/herding.sh
sh qualification/sessions.sh
sh qualification/hs-session.sh
```

These checks run offline. The [P2 qualification report](docs/p2-qualification.md) covers macOS ARM64, Linux ARM64 and Linux x86-64. Both live model IDs resolved to one deployment. The Linux ARM64 multi-call trial produced an extra read. Cancellation before response headers can leave upstream work running.

## Project guide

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
