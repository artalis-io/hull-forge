# Use Forge from Codex

Codex is the supervisor. The default Forge process provides deterministic stdio tools over files chosen at launch. An optional second profile can enqueue work for a separately started Forge worker. Neither MCP server has an inference transport or needs a key. MCP tool results enter the client’s context and may reach its provider. Choose the selection accordingly.

## Register a read-only project

Build from a trusted checkout with Hull 0.30.3. The configuration helper uses Bash and jq. The four native executables run without those tools. Run the setup step at the project root. This example uses Forge itself.

```sh
sh scripts/build-mcp.sh "$HOME/.local/bin"
"$HOME/.local/bin/forge-codex" setup --include lib/project/activity.ts --include tests/test_activity.ts
"$HOME/.local/bin/forge-codex" doctor
```

Setup checks the selection, then creates a private `.codex/config.toml` with absolute command and working directory paths. It refuses to overwrite an existing file. Use `print` instead of `setup` to inspect the block and merge it into an existing config. Keep local paths out of Git in other projects too. Doctor reports what Codex has registered. It does not run inference or check the provider. To disconnect, remove only the `[mcp_servers.forge]` block and restart the client.

Open a fresh Codex thread in the trusted project. Try this request.

> Use Forge MCP only. Call forge_status, then use forge_search to locate the definition and callers of activityRows. Give file and line references. Do not edit anything.

Expected locations are `lib/project/activity.ts:22` and `tests/test_activity.ts:57,61`. Search takes `kind` (definition, references or callers), `name` and optional `offset`. The lexical index can miss relationships and produce false positives. Check the baseline on every new connection. Restart after changing files. Small selections are snapshots and indexed selections recheck content when read.

Each search hit includes a [revision-bound evidence reference](citations.md). Other available tools are `forge_plan` for likely files and symbols, `forge_context` for changed references and `forge_allocate` for deterministic evidence or allocation advice. None launch a worker. The [captured Hull profile](supervision.md) has its own entry point and additional tools.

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
3. While queued or running, call `forge_result` with `{"requestId":"explain1","waitMs":20000}`. Stop polling on suspension or terminal status. Use `forge_cancel` with that ID to cancel queued work or signal a running worker. Cancellation consumes its slot and cannot retract sent data.
4. Treat worker output as untrusted. Independently verify claims and changes. A completed job never establishes engineering acceptance.

The release argument after the job count selects `status` (state and usage), `summary` (also bounded worker text, questions, findings and proposal metadata) or `patch` (also Git patch text). Even summaries can contain source. For patch access use a fresh grant with `--task-class edit`, explicit `--allow-read` and `--allow-write` on each editable file and an appropriate tool list such as `--tools write`. Only this profile offers `forge_patch`. Pass the request ID and exact proposal digest, then concatenate text pages using the returned `next` as `offset` until null. No approval, checkout write, command execution or automatic review tool is exposed.

### Bounded result waits

Omit `waitMs` or set it to zero for an immediate lookup. Positive integer values up to 20,000 let Forge check the private queue every 250 ms or less for the last interval. Only the returned projection records a result release. A timeout returns the current state without submitting work or authorizing continuation. Keep an overall supervisor deadline since `running_or_interrupted` can persist after a worker crash.

The stdio server handles one request at a time. Choose a short wait when cancellation must be responsive on the same connection. Allow for database and scheduling overhead in the client timeout.

## Authorize one noninteractive assignment

Codex must authorize the MCP tool call. Forge separately checks the worker grant and the exact assignment. A successful call does not approve the resulting change. Keep the existing release setting, independent review and verification requirements.

For a new queue, prepare the exact UTF-8 prompt in a trusted operator environment. The digest covers every byte, including trailing whitespace. Keep the queue outside the checkout in a private directory. Use a fresh database and a one-job limit. This example uses a synthetic prompt and requires an approved profile, model, destination and selection before live use.

```bash
umask 077
expires=$(( $(date +%s) + 600 ))000
prompt='Update a.ts'
digest=$(printf '%s' "$prompt" | shasum -a 256 | cut -d' ' -f1)
"$HOME/.local/bin/forge-codex" worker --profile hscli \
  --hull-d "$state/one.db" --serve one "$FORGE_MODEL" 1 patch --incremental \
  --preauthorize change1 "$digest" --expires-at "$expires" \
  --allow-read a.ts --allow-write a.ts --tools read,edit,edit_batch \
  --task-class edit --tokens 16384 --requests 4 --max-output 4096 --timeout-ms 90000
```

Preauthorization requires an absolute Unix deadline in milliseconds. This example allows admission for ten minutes. Keep the original deadline on restart and continuation. A per-attempt timeout independently limits running work. Ordinary queues can also opt into a deadline.

In another terminal, take `binding` from the worker's local ready record. It identifies the entire registered grant, including the prompt digest, profile, deployment, source revision, permissions and limits. It is not a bearer credential.

```bash
"$HOME/.local/bin/forge-codex" print --queue one "$state/one.db" \
  --binding "$binding" --include a.ts
```

Review the generated block and use it only in a dedicated operator-controlled Codex configuration for this invocation. Keep the server arguments and the per-tool setting together. The helper validates the binding on startup and emits `approval_mode = "approve"` only for `mcp_servers.forge.tools.forge_delegate`. It never installs this override through project setup. Do not ignore the configuration when running Codex. Managed restrictions still apply. Keep the tool's inference annotation intact. Without the override, noninteractive tools that require a prompt can be cancelled by Codex.

Submit `{"requestId":"change1","prompt":"Update a.ts"}` exactly. A different prompt or ID is refused before enqueue. The worker checks the same binding before launching inference. A repeated identical submission returns existing state. A changed grant needs a new queue. Stop the worker and remove the temporary Codex override when done. An explicit continuation still requires the original binding flags, a suspended task and the exact checkpoint. A changed client policy cannot authorize a continuation.

To revoke inference authority permanently for this queue, use the worker binary directly with the original binding. This operation needs local database access and reads no provider key.

```bash
forge-mcp-worker --hull-d "$state/one.db" --revoke "$binding" </dev/null
```

SQLite checks the trusted host clock and durable revocation at admission, claim, continuation, disclosure reservation and transmission attempt. Revocation and expiry block subsequent attempts. They cannot retract a committed attempt or cancel an in-flight call. Existing reports remain readable under the original release policy. Duplicate deliveries can retrieve historical state. Treat the private database and its backups as trusted operator state. Restoring an older copy can roll back revocation.

Run `bash qualification/noninteractive.sh /absolute/path/to/forge-mcp-bin` after building the MCP executables. It uses a fresh Codex home, a loopback Hull Responses fixture and an offline worker. No provider credential or external model is required. The fixture checks default denial, a permitted call and replay. The queue tests check changed prompts, IDs and grants.

## Incremental delegated edits

For a task that **must change every writable file**, create a fresh patch queue with `--incremental` immediately after `patch`. Keep supporting files read-only. This example authorizes a single assignment. Replace both paths, the profile and model with approved values before starting a live worker.

```bash
worker=("$HOME/.local/bin/forge-codex" worker --profile hscli
  --hull-d "$state/edits.db" --serve edits "$FORGE_MODEL" 1 patch --incremental)
grant=(--task-class edit --allow-read a.ts --allow-read b.ts
  --allow-write a.ts --allow-write b.ts --tools read,edit,edit_batch
  --tokens 16384 --requests 4 --timeout-ms 90000 --max-output 4096)
"${worker[@]}" "${grant[@]}"
```

Register the jobs server with the same database, queue and source selection. The supervisor uses the existing delegation tools. Each validated edit or atomic batch saves the current overlay before the tool acknowledges success. Treat the worker database as sensitive source material.

An incremental worker with `edit_batch` can explicitly finish in the same request as the final edits. Send a single tool call without accompanying prose. For example, the following arguments assume both files are still at revision 1.

```json
{
  "edits": [
    {"path":"a.ts","revision":1,"oldText":"oldA","newText":"firstEdit"},
    {"path":"b.ts","revision":1,"oldText":"oldB","newText":"secondEdit"}
  ],
  "completion":{"complete":true,"summary":"Updated both references","questions":[]}
}
```

Omit `completion` to continue working. The summary must be nonblank and at most 512 characters. A successful save still requires the normal checks on the baseline, required files, tool outcomes, checkpoint and digest. Outstanding review and verification obligations remain. A batch cannot approve, apply or verify its own proposal. Ordinary edits and reads never imply completion.

The initial context includes a digest of the working snapshot, root-relative paths, file revisions, edit permissions and bounded lexical symbol hints where available. Directory prefixes describe structure only. On continuation, the inventory describes the saved working files. The read schema lists selected paths and the dispatcher independently checks membership. `outside_selection` reveals nothing about existence outside the snapshot. `missing_file` describes an absent entry in scope. Invalid arguments, denied operations and capture failures remain separate. Forge does not probe the checkout for excluded files.

Requested paths can contain sensitive text. To log validated read requests, add `--record-read-paths` after any `--preauthorize ID DIGEST --expires-at MS` and before any `--continue` or grant flags when creating a private queue. Repeat the flag on restart. At most 32 entries per attempt are written to `forge_worker_read_paths_v1` with request number, path and outcome. Treat paths as untrusted strings and inspect them as escaped JSON. The default is off. These records are separate from general metrics and never projected through MCP. Protection depends on operator filesystem permissions. No platform isolation is claimed.

Forge checks each required path against the Git exporter before admission. Read-only supporting files do not need to be exportable.

If a request, token, output or round limit interrupts a nonempty proposal with all usage settled, `forge_result` can return `suspended_budget`. A mid-stream tool-call overflow leaves an outstanding reservation and cannot resume. No summary, patch digest or patch is released on suspension. The local worker prints the root `id` and a single-use `checkpoint`. To authorize one more attempt, set `id` and `checkpoint` from that local record and run the following command with the original arrays.

```bash
"${worker[@]}" --continue "$id" "$checkpoint" "${grant[@]}"
```

This command exits after one attempt. It explicitly grants another full allowance under the same policy. It restores file revisions and the original assignment with the working source. Prior conversation and reasoning are discarded. MCP retries only read status for the same delivery. The result reports the latest attempt’s usage. Account for all attempts using the separate receipts in `forge_tasks_v1` linked by `forge_attempts_v1`.

### Reading cache and tool feedback

Worker and standalone usage can include `cache`. Its `requests` counts only responses with a valid provider-reported `prompt_tokens_details.cached_tokens`, including explicit zero. Both `cachedInput` and `uncachedInput` cover that subset. Missing or invalid details leave coverage unknown for that response. Full input still counts against the budget. Private worker samples retain the per-request cached count when available.

Standalone experiment traces also compare consecutive requests within one process. `prefix.sharedMessages` counts identical leading chat messages and `prefix.sharedMessageBytes` sums their serialized UTF-8 sizes. The comparison resets when the requested model or tool definitions change. These counts describe the message representation. Only the provider can report cache hits, and pricing and latency require separate measurements.

For selected project tool failures, the next model request includes a short `hint` alongside the original error code. Forge derives the hint from a fixed table. It grants no permissions and triggers no retry. The session journal retains the original result.

Cancellation, a changed baseline or grant, an outstanding reservation, an interrupted operation or a missing terminal receipt prevents continuation. Cancelling a suspension retires it. A crash after claiming a continuation can leave it `running_or_interrupted`. Do not automatically retry it.

Publication requires a matching combined digest, changes to all writable paths, a clean final attempt and a structured response with a summary, no questions and `complete: true`. These checks establish proposal completeness only within that structural contract. Review the combined diff, check cross-file consistency and independently test it. The checkout stays unchanged.

## Diagnose a refused change set offline

The worker reconstructs incremental changes from the saved overlay, checks them against the turn digest and rechecks the selected source at completion. The final model response supplies the completion declaration, summary and questions. A refused completion returns all evaluable failures in `completionFailures` for the patch profile. It omits free text, proposal metadata and checkpoint identifiers. The first code is also the local receipt’s error.

| Check | Possible diagnostics |
|---|---|
| Source and storage | `stale_baseline`, `checkpoint_failed`, `inconsistent_overlay` |
| Scope and operations | `missing_required_changes`, `unfinished_edit_operations`, `failed_non_edit_operations`, `interrupted_operation` |
| Turn digest | `proposal_digest_missing`, `proposal_digest_mismatch` |
| JSON | `invalid_completion_json`, `completion_not_object` |
| Completion declaration | `missing_complete`, `invalid_complete_type`, `completion_not_confirmed` |
| Summary | `missing_summary`, `invalid_summary_type`, `empty_summary` |
| Questions | `missing_questions`, `invalid_questions_type`, `invalid_question_item`, `unresolved_questions` |

A single JSON object is required. Forge checks every available field independently. It never extracts a fragment from Markdown, coerces a string to a boolean or assumes an omitted questions array is empty. The historical code `invalid_completion_response` cannot be subdivided retrospectively.

Forge finalizes an incremental proposal from the sealed edits, file coverage, tool outcomes, current baseline and turn digest. When only the response fails, the worker keeps a private reference bound to that checkpoint. The attempt remains failed and MCP exposes only the refusal diagnostics and normal status metadata. No extra inference runs.

For a private inspection, use the root `id` printed by the local worker and a consistent private SQLite backup including committed WAL data. Run from a checkout at the original baseline. Supply every originally selected path.

```sh
"$HOME/.local/bin/forge-mcp-recover" --hull-d "$backup" "$id" \
  lib/project/activity.ts tests/test_activity.ts
```

This offline executable has no network grant. It checks the stored checkpoint binding, reconstructs the proposal and Git patch in memory, and by default emits only diagnostic metadata and fingerprints. The original task, receipts and release policy stay unchanged. Recovery refuses cancelled or uncertain attempts. For a legacy failed continuation with no child edits it checks the exact parent checkpoint and continuation link. A null failure list means historical diagnostics are unavailable.

### Review the saved changes locally

A fully covered, sealed budget suspension can enter `suspended_review`. Its completion remains `unfinished` and `releaseAuthorized` stays false. Partial or inconsistent overlays remain blocked. Neither inspection nor an external test result completes the model response or changes the release policy.

For `private_review` or `suspended_review`, use the proposal `digest` from the default inspection. The local operator can request the actual changed spans by explicitly listing the original files. The output contains source. Keep it private and out of shared logs. Use the proposal digest, since the checkpoint ID and patch fingerprint identify different things.

```sh
"$HOME/.local/bin/forge-mcp-recover" --hull-d "$backup" "$id" \
  --review "$digest" lib/project/activity.ts tests/test_activity.ts
```

Each JSON change includes its file path, first changed line, removed and added lines and final-newline flags. The span may include unchanged lines between edits. `legacy_inspection` allows inspection of the two historical refusal formats without certifying the original turn. Suspended, structurally incomplete or otherwise blocked candidates cannot use this view. A stale selection or incorrect digest returns no source.

Recovered proposals remain private. `approval_required` and `verification_pending` describe outstanding obligations. The inspector cannot grant approval, release a patch, record acceptance or start inference. Even the exact recovered digest cannot unlock `forge_patch` for a failed or suspended task. If every change was reverted, recovery reports zero files and `missing_required_changes` and omits the Git patch fingerprint.

## Recovery and trust

SQLite serializes admission and claim. A queued job survives a disconnect and can run when a worker starts. Stop submitting and cancel queued jobs before retiring a grant. A claimed job without a terminal report remains `running_or_interrupted`. Investigate before manually issuing any new request. There is no automatic replay of uncertain work or guarantee of exactly-once remote execution. Result releases record digests before return. Worker inference goes through Forge’s existing disclosure boundary.

The trusted launcher, binaries, project, local database and OS user are premises. File selection is enforced by Forge within Hull’s project read grant. Any party with write access to the database can alter policy. This is application-level control with no isolation from other same-user processes. The worker is independent of the client and can continue after Codex exits.

## Reproduce the local checks

```sh
sh qualification/queue.sh
bash qualification/incremental.sh "$HOME/.local/bin/forge-mcp-jobs"
bash qualification/codex-mcp.sh "$HOME/.local/bin/forge-mcp"
bash qualification/codex-mcp.sh "$HOME/.local/bin/forge-mcp-jobs" --jobs
# With the two-file registration above, also verify the actual project config.
bash qualification/codex-mcp.sh "$HOME/.local/bin/forge-mcp" --project
```

On macOS ARM64 with Hull 0.30.3 and codex-cli 0.179.0, the Codex app-server called both profiles in disposable Codex homes. The two lookup payloads totaled 860 bytes including evidence IDs for 6,467 selected source bytes, excluding protocol framing. Before evidence IDs they totaled 547 bytes. This measures payload size only. No supervisor model turn ran. The jobs test used a synthetic provider without a host grant. It checked cancellation before claim, idempotent retry, conflicting delivery, the lifetime cap, wrong-digest refusal and an unapplied patch that passed `git apply --check`. The SQLite tests also covered reopening a claim, scope mismatch, status-only filtering, cancellation races, Unicode pagination, oversized results and receipt failure.

The [live Mistral trial](delegated-editing.md) covers a bounded repair and an unsuccessful refactor. Matched token economics, crash testing during remote inference and platform-enforced confidentiality remain unqualified.
