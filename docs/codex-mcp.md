# Use Forge from Codex

Codex is the supervisor. The default Forge process provides deterministic stdio tools over files chosen at launch. An optional second profile can enqueue work for a separately started Forge worker. Neither MCP server has an inference transport or needs a key. MCP tool results enter the client’s context and may reach its provider. Choose the selection accordingly.

## Register a read-only project

Build from a trusted checkout with Hull 0.30.3. The configuration helper uses Bash and jq. The three native executables run without those tools. Run the setup step at the project root. This example uses Forge itself.

```sh
sh scripts/build-mcp.sh "$HOME/.local/bin"
"$HOME/.local/bin/forge-codex" setup --include lib/project/activity.ts --include tests/test_activity.ts
"$HOME/.local/bin/forge-codex" doctor
```

Setup checks the selection, then creates a private `.codex/config.toml` with absolute command and working directory paths. It refuses to overwrite an existing file. Use `print` instead of `setup` to inspect the block and merge it into an existing config. Keep local paths out of Git in other projects too. Doctor reports what Codex has registered. It does not run inference or check the provider. To disconnect, remove only the `[mcp_servers.forge]` block and restart the client.

Open a fresh Codex thread in the trusted project. Try this request.

> Use Forge MCP only. Call forge_status, then use forge_search to locate the definition and callers of activityRows. Give file and line references. Do not edit anything.

Expected locations are `lib/project/activity.ts:22` and `tests/test_activity.ts:57,61`. Search takes `kind` (definition, references or callers), `name` and optional `offset`. The lexical index can miss relationships and produce false positives. Check the baseline on every new connection. Restart after changing files. Small selections are snapshots and indexed selections recheck content when read.

Other available tools are `forge_plan` for likely files and symbols, `forge_context` for changed references and `forge_allocate` for deterministic evidence or allocation advice. None launch a worker. The [captured Hull profile](supervision.md) has its own entry point and additional tools.

## Opt in to a worker

This grants the client the ability to initiate billable inference. Use only a trusted client, approved provider and approved files. A caller controls the task text. Maintain separate operator-owned databases for distinct grants and clients. The database contains plaintext prompts, reports and potentially patches. Keep it outside the repository in a private directory. Protect it and its SQLite sidecars.

Set `FORGE_MODEL` to an authorized Herding Sparks deployment. Run the worker in a separate terminal at the project root. Explicitly select the profile whose policy lists that deployment. For instance, replace `hscli` below with `hscli-mistral-eval` if you have that evaluation profile.

```sh
umask 077
state=$(mktemp -d)
printf 'Queue database %s\n' "$state/jobs.db"
"$HOME/.local/bin/forge-codex" worker --profile hscli \
  --hull-d "$state/jobs.db" --serve inspect "$FORGE_MODEL" 2 summary \
  --task-class explain --allow-read lib/project/activity.ts \
  --tools none --tokens 16384 --requests 4 --timeout-ms 90000
```

The launcher targets `api.sparks.herdingsparks.ai` and opens `$XDG_STATE_HOME/<profile>/api-key` (default state root `~/.local/state`) on stdin. The key must be a nonempty regular file owned by the operator with mode 400 or 600. There is no fallback to another profile. The local ready event reports the selected name. The grant binds that label across restarts. It cannot establish the key’s current policy or model availability. Restart after key rotation and use a new database when switching profiles.

The native `forge-mcp-worker` still supports a manually supplied `HSCLI_API_HOST` and stdin redirection from a protected file. Never put keys into Codex configuration or prompts. To adjust only one worker’s output cap, add `--max-output 4096` to its grant at creation. The overall token, request and time limits still apply.

Wait for the ready message. Use the printed absolute database path in a second terminal at the same project root.

```sh
"$HOME/.local/bin/forge-codex" print --queue inspect /absolute/private/jobs.db \
  --include lib/project/activity.ts
```

Replace the previous Forge block with the printed block and restart Codex. Both sides must select exactly the same files at the same revision. The worker accepts up to 16 explicit read paths. A changed grant needs a new database. The example grants two jobs over the database lifetime, each with its own request, token and time limits. Keep the same database and arguments to restart the worker.

1. Inspect `forge_policy` and `forge_status` before submitting work.
2. Call `forge_delegate` with e.g. `{"requestId":"explain1","prompt":"Explain how activityRows orders its results."}`. Reuse the exact pair on delivery retries. A changed prompt requires a different ID.
3. Poll `forge_result` with `{"requestId":"explain1"}`. Use `forge_cancel` with that ID to cancel queued work or signal a running worker. Cancellation consumes its slot and cannot retract sent data.
4. Treat worker output as untrusted. Independently verify claims and changes. A completed job never establishes engineering acceptance.

The release argument after the job count selects `status` (state and usage), `summary` (also bounded worker text, questions, findings and proposal metadata) or `patch` (also Git patch text). Even summaries can contain source. For patch access use a fresh grant with `--task-class edit`, explicit `--allow-read` and `--allow-write` on each editable file and an appropriate tool list such as `--tools write`. Only this profile offers `forge_patch`. Pass the request ID and exact proposal digest, then concatenate text pages using the returned `next` as `offset` until null. No approval, checkout write, command execution or automatic review tool is exposed.

## Recovery and trust

SQLite serializes admission and claim. A queued job survives a disconnect and can run when a worker starts. Stop submitting and cancel queued jobs before retiring a grant. A claimed job without a terminal report remains `running_or_interrupted`. Investigate before manually issuing any new request. There is no automatic replay of uncertain work or guarantee of exactly-once remote execution. Result releases record digests before return. Worker inference goes through Forge’s existing disclosure boundary.

The trusted launcher, binaries, project, local database and OS user are premises. File selection is enforced by Forge within Hull’s project read grant. Any party with write access to the database can alter policy. This is application-level control with no isolation from other same-user processes. The worker is independent of the client and can continue after Codex exits.

## Reproduce the local checks

```sh
sh qualification/queue.sh
bash qualification/codex-mcp.sh "$HOME/.local/bin/forge-mcp"
bash qualification/codex-mcp.sh "$HOME/.local/bin/forge-mcp-jobs" --jobs
# With the two-file registration above, also verify the actual project config.
bash qualification/codex-mcp.sh "$HOME/.local/bin/forge-mcp" --project
```

On macOS ARM64 with Hull 0.30.3 and codex-cli 0.179.0, the Codex app-server called both profiles in disposable Codex homes. The two lookup payloads totaled 547 bytes for 6,467 selected source bytes, excluding protocol framing. This measures payload size only. No supervisor model turn ran. The jobs test used a synthetic provider without a host grant. It checked cancellation before claim, idempotent retry, conflicting delivery, the lifetime cap, wrong-digest refusal and an unapplied patch that passed `git apply --check`. The SQLite test also covered reopening a claim, scope mismatch, status-only filtering and receipt failure.

Live model delegation, matched token economics, crash testing during remote inference and platform-enforced confidentiality remain unqualified.
