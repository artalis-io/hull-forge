# Project snapshot pilot

Build from a trusted checkout with Hull 0.30.3. The command below supplies all files and proposed calls. It previews the prompt and executes the calls locally. The executable grants no filesystem or network access to the project tools.

```sh
sh qualification/project.sh
./forge-project --allow-write src/a.ts <<'JSON'
{
  "files": [
    {"path":"AGENTS.md","content":"Keep the public API stable."},
    {"path":".psi/prompts/change.md","content":"Update $1"},
    {"path":"src/a.ts","content":"export const n = 1;\n"}
  ],
  "context":{"focus":"src","selected":["src/a.ts"]},
  "prompt":"/change src/a.ts",
  "calls":[
    {"name":"read","arguments":{"path":"src/a.ts"}},
    {"name":"edit","arguments":{"path":"src/a.ts","revision":1,"oldText":"n = 1","newText":"n = 2"}},
    {"name":"grep","arguments":{"path":".","pattern":"n = 2"}}
  ]
}
JSON
```

Inspect `changes` for the final full content of each touched file. Each run starts fresh. Repeat `--allow-write` for each exact writable path. Omitting it makes all files read-only. A failed operation leaves that file unchanged and later calls still run. Exit codes are 0 for success, 1 for any failed operation and 2 for invalid input or setup. Treat output as sensitive because it can include every supplied file.

## Context and prompts

The focus directory defaults to the snapshot root. Forge chooses one guidance file at each level down to that directory, in order of preference from `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD`, then Forge's `AGENT.md` fallback. Set `context.instructions` to false to skip discovery. All supplied files remain readable through tools.

Guidance must fit the estimated project budget of 2,048 tokens by default. Set `context.tokens` up to 8,192. Forge tries additional `selected` files in order and reports omissions. The estimate uses four serialized characters per token. The agent also budgets the complete request with schemas and history. It keeps initial context separate from compacted history. The scripted agent tests exercise this path. The dedicated project gateway uses these same context and permission settings. The original gateway profiles retain the fixture tool.

Use `/name` for a supplied `.psi/prompts/name.md` file. Forge strips leading frontmatter and substitutes quoted positional arguments once with `$1`, `$2`, `$@`, `$ARGUMENTS` or `${@:2:3}`. The last form takes three arguments starting at the second. Templates execute no commands.

## Calls and limits

| Tool | Arguments and behavior |
|---|---|
| read | File `path`, optional one-based `offset` and `limit`. Continue with `next_offset` when present. |
| ls | Directory `path` and optional `limit`. Use `.` for root. |
| find | Directory `path`, relative glob `pattern` and optional `limit`. Supports `*`, `?` and recursive `**/`. |
| grep | File or directory `path`, literal case-sensitive `pattern` and optional global `limit`. |
| edit | File `path`, current `revision`, unique nonempty `oldText` and literal `newText`. |
| write | File `path`, `content` and `revision`. Use 0 for creation. Parent directories are implicit. |

Input is bounded to 1 MiB and 32 calls. Supply up to 256 root-relative UTF-8 files of 32 KiB each and 256 KiB combined. Existing files start at revision 1. Mutations run in order, increment revisions and return a single changed line range. Large diffs retain counts and omit the text. Query results stop at 100 entries or the 4,096-byte result bound. A single oversized line can fail with `line_too_large`.

Remaining work includes richer search and template discovery, host patch application, persistent workspace identity and isolated build/test execution. No host paths are imported or exported automatically.

## Import a working tree

From the root of a trusted Git checkout, use the standalone Python 3 helper with explicit relative paths. Set `FORGE` to the Forge checkout and keep output outside the imported tree.

```sh
umask 077
python3 "$FORGE/scripts/import-project.py" --prompt "Update the total in src/a.ts" --auto 3 AGENTS.md src > "$HOME/request.json"
```

The helper reads working-tree text, including local modifications and untracked files. It applies Git's standard excludes and nested `.forgeignore` files independently, including to tracked files. A match from either source excludes the file. It skips symbolic links, binary and invalid UTF-8 data, Git and Hull metadata, names starting with `.env` and several common key and database suffixes. Oversized selections fail. Review all file contents before authorizing a gateway request. Ignore rules cannot identify all private data.

The importer uses Git and Python's standard library outside the agent. Forge never invokes it. Use the resulting file as `request.json` in the gateway examples. For offline preview, add an empty `calls` array with `jq '.calls=[]' request.json | ./forge-project`.

## Skills and reusable prompts

Forge discovers resources only among files supplied in the initial snapshot. To try the [example project](../examples/project-resources/), run these commands from the Forge root. The preview runs offline and needs Git, Python 3 and jq.

```sh
sh qualification/project.sh
FORGE=$PWD
example=$(mktemp -d)
cp -R examples/project-resources/. "$example/"
(
  cd "$example"
  git init -q
  python3 "$FORGE/scripts/import-project.py" --skills --prompt '/skill:review-change total.ts' .psi .pi total.ts |
    jq '.calls=[]' | "$FORGE/forge-project" | jq '{catalog, prompt, advertised: .context.advertised}'
)
```

Include the skill directory and any references in the import. Each skill lives in a directory with a `SKILL.md` file. Forge searches `.psi/skills/`, `.pi/skills/`, then `.agents/skills/`, in lexical order within each root. Hidden directories and `node_modules` are skipped. A directory with `SKILL.md` is a bundle boundary. Nested examples inside it do not become independent skills. The first valid name wins and the catalog reports conflicts and invalid headers.

```md
---
name: review-change
description: Check proposed edits against the project checklist.
disable-model-invocation: true
---
Read references/checklist.md and cite the affected lines.
```

Headers support single-line scalar fields, optional matching quotes, a UTF-8 BOM and CRLF. The header limit is 8 KiB. A description is required and limited to 1,024 UTF-8 bytes. The name defaults to the directory name and accepts up to 64 lowercase ASCII letters, digits and internal single hyphens. The optional manual flag accepts `true` or `false`. Other fields grant no authority.

| Command or setting | Behavior |
|---|---|
| `/skills` | List the local catalog, advertisements and diagnostics without a model request. |
| `/skill:review-change total.ts` | Supply the chosen skill body, source directory and literal request as user content. The combined prompt must fit 8,192 characters. |
| `/prompts` | List reusable Markdown templates from `.psi/prompts/` then `.pi/prompts/`. |
| `/prompt:explain total.ts` | Expand a template. The shorthand `/explain total.ts` also works. Use the explicit form for names shared with terminal commands. |
| `context.skills` | Set to `true` or use the importer’s `--skills` flag to include available skill descriptions and paths within the project budget. The default is off. |

Manual-only skills remain available by explicit command. Metadata is supplied as user data after guidance and explicit file selections. It can be omitted for budget reasons. The model uses ordinary snapshot reads for skill bodies and bundled references. Resource roots are excluded from automatic ranking. Files remain readable even when metadata is hidden. Do not include private material in a gateway snapshot.

The catalog and explicit commands use the original snapshot throughout the session, including after a fork or resume. Ordinary file tools see the working copy. A new import is required to activate revised instructions. Forge does not execute bundled scripts, load user-home resources or parse arbitrary YAML.

## Automatic file selection

Set `context.auto` to an integer from 1 through 16 to select up to that many additional files. The default is zero. Forge indexes matching ASCII words in the supplied snapshot for the expanded prompt. It prioritizes named paths and filenames, gives rarer terms more weight and favors the focus directory. Guidance files and root `.psi/`, `.pi/` and `.agents/` resources are excluded from automatic selection. Explicit files come first. Oversized candidates appear in `omitted`, and the next candidate can still fit. Inspect `context.automatic` with the offline profile before connecting.

## Symbol map

Use `--map-tokens 192` during import or set `context.mapTokens` in the input JSON to locate definitions and possible callers even when the files are too large to include. To try it from the Forge checkout after building `forge-project`, run the following offline example.

```sh
python3 scripts/import-project.py --prompt "Find projectContext and its callers" --map-tokens 192 lib/project |
  python3 -c 'import json,sys; print(json.dumps(dict(json.load(sys.stdin), calls=[])))' |
  ./forge-project |
  python3 -c 'import json,sys; print(json.load(sys.stdin)["context"]["messages"][-1]["content"])'
```

Look for the `projectContext` definition in `lib/project/context.ts` and a call in `lib/project/prepare.ts`. Each `symbolMap` entry contains a path, one-based line number, declaration kind and name. Simple functions may include parameter names. Each `possibleCallers` pair gives a path and one-based line for a matching call in another file. Forge lists at most three calling files per definition. The offline preview reports the entry count in `context.mapped`.

The map defaults to zero (disabled). Its cap is an integer from 0 through 8,192 estimated tokens within the overall `context.tokens` budget. Guidance, explicit files and skill metadata have priority. Forge trims call sites to fit, skips entries that still exceed the budget and uses the remaining space for `context.auto` files. If nothing fits, Forge sends no map. The map is user data and can disclose paths and identifiers even with tools disabled.

Forge scans the initial JavaScript and TypeScript snapshot, including JSX and TSX, with the same exclusions as automatic file selection. It favors names and paths in the expanded prompt, then the focus directory and references across files. The scanner recognizes common declarations at the start of a line. It can miss aliases, methods and multiline declarations or confuse unrelated names. Verify locations with `read` or `grep` before editing, especially after changes to the working snapshot.

## Tool selection

Without write grants the project registry offers `read`, `ls`, `find` and `grep`. At least one `--allow-write PATH` registers `edit` and `write`. The dispatcher still checks exact paths on each mutation. Only trusted, built-in implementations can be registered.

- Use `--tools read,grep` to restrict the startup selection, or `--tools none` for text only. Unknown names, duplicates and tools without the required grants fail before inference.
- In an interactive session, `/tools` shows the defaults and pending selection. Use `/tools grep` or `/tools none` for the next turn. All calls and continuations in that turn use the same selection. `/tools reset` cancels a pending selection. The startup selection returns after the turn.
- Without `read`, Forge omits automatic skill advertisements. Selection also updates editable-path guidance and the estimated request budget. A hidden tool call is refused before execution.
- Selection limits calls. It does not remove previously supplied context, explicit prompts or earlier results. Exclude private files before import. Filters and review grants are process settings and are not restored from the database.

## Delegated review

Use the project gateway with a file already present in the snapshot. Include `delegate_review` if you specify a tool list. The prompt can ask the parent to call the reviewer and assess its findings. This example makes live requests.

```sh
cat "$KEY_FILE" request.json |
  ./forge-hs-project --send-snapshot "$MODEL_ID" \
  --review-file src/a.ts --tools read,delegate_review > proposal.json
```

Repeat `--review-file` for up to 16 exact paths. One review is permitted per parent turn, including across tool rounds. The model picks one approved path. Review runs in sequence with other operations so it sees the current working revision. It uses the same gateway and model, with a separate agent, in-memory journal and fixed correctness review instructions. The child receives only the path, revision and file content. It has no tools and cannot modify files or delegate. The parent receives the returned findings as tool data and remains responsible for its answer.

The reviewer shares parent cancellation and has one generation attempt, a 4,096-token estimated context ceiling, at most 512 output tokens, and a 4,096-byte result bound. The serialized file input must fit 8,192 characters. Oversized files or results produce tool errors. Review adds model usage. No reviewer is registered by default. Switching with `/resume` or `/fork` drops reviewer grants. To renew them, reopen the saved session with explicit flags.

## One gateway turn

Build with `sh qualification/hs-project.sh`. Follow the [gateway setup](../README.md#connect-to-herding-sparks) for the approved host, key and model. Prepare `request.json` using the example above with the entire `calls` property removed. The model chooses calls. Every supplied file is accessible through the tools, including files omitted from the initial prompt. Only proceed with approval for the entire snapshot and the chosen deployment.

The key must occupy one line ending in a newline. Keep the output private. The following example makes a live request.

```sh
umask 077
cat "$KEY_FILE" request.json |
  ./forge-hs-project --send-snapshot "$MODEL_ID" --allow-write src/a.ts > proposal.json
```

The client performs model discovery and, when tools are enabled at startup, an echo tool probe before sending the prompt. It rejects advertised automatic and cloud routes. The model sees the permitted paths. The dispatcher checks each proposed mutation separately. The response includes the answer, operation outcomes, selected and omitted paths, a proposed patch and its digest. Inspect denied and failed operations even when the turn completed. No changes survive an interrupted turn.

## Streaming a project turn

For a live one-shot request, place `--events` immediately after the model. The same key, snapshot and destination rules apply. This example writes sensitive JSON Lines to a private file.

```sh
umask 077
cat "$KEY_FILE" request.json |
  ./forge-hs-project --send-snapshot "$MODEL_ID" --events --allow-write src/a.ts > turn.jsonl
```

Each line has `version: 1` and a contiguous `sequence` starting at 1. Treat the turn as incomplete until a terminal event arrives. Check the process exit code before using a proposal.

| Event | Meaning |
|---|---|
| `state` | Lifecycle transition and attempt number |
| `text` | Provisional assistant `delta` for one attempt. Tool continuations can start new attempts. |
| `operation` | Operation ID, tool name and phase. Arguments and results stay in the journal. |
| `result` | Terminal success. The `result` field holds the usual one-shot proposal. Review it before approval. |
| `error` | Terminal failure. The `error` field gives a code. Cancellation exits 130 without a proposal. |

Model text may contain source excerpts and terminal controls. Escape it for display and never interpret it as commands. SIGINT cancels the CLI turn. Hull's standard input reads block, so this mode takes one snapshot and accepts no further stdin commands.

### In-process client

A Hull application can import `openTurn` from [client.ts](../lib/project/client.ts) and supply a session factory such as `projectLauncher(host, key, model)`. Keep the model ID consistent with the launcher. Subscribe before starting, then use the returned handle from UI callbacks while the promise is pending.

```ts
const turn = openTurn(start, model, input, writable);
const detach = turn.subscribe(0, renderEvent);
const pending = turn.run();
// A UI callback can call turn.send({ type: "steer", text: "Check rounding" }).
const outcome = await pending;
detach();
```

- `steer` queues literal text for the next model round. `follow` waits until the agent would otherwise finish. Both share the existing limit of 16 pending messages, up to 8,192 characters each. They consume the same turn and tool budgets.
- `turn.send({ type: "cancel" })` interrupts active waits. The turn can run once. Commands outside the active turn are rejected. Embedded clients can supply a `Stop` as the fifth argument to enforce their own deadline.
- Store the last processed sequence. Call `turn.subscribe(sequence, handler)` to replay later events and then follow live progress. The most recent 256 events remain in memory on that handle. Older cursors fail with `cursor_expired`. Up to eight synchronous observers can attach. A throwing observer detaches. Keep handlers short.
- Disconnecting an observer leaves the turn running. Replaying a result never starts another request. There is no process-restart recovery for this event stream.

## Interactive project sessions

Build and configure the same gateway profile as above. The example uses jq to place the request on a single line after the newline-terminated key. The final `cat` forwards terminal input. The first prompt runs immediately and can incur charges.

```sh
umask 077
{ cat "$KEY_FILE" && jq -c . request.json && cat; } |
  ./forge-hs-project --send-snapshot "$MODEL_ID" --interactive --allow-write src/a.ts > approved.json
```

Ask for edits in plain language. The model sees earlier turns and reads the current working snapshot. Guidance, automatic selections and prompt templates come from the initial snapshot. The gateway checks the advertised deployment again before each turn. The session stops if that deployment changes. Each session allows 16 model turns with a three-minute cancellation timer per turn.

| Command | Effect |
|---|---|
| `/diff` | Show the pending changes since the last approval. Each file shows one changed range, removed and added lines, and final newline flags. |
| `/approve` | Accept the reviewed pending changes in memory. Run `/diff` again after another model turn or rollback. |
| `/undo` | Restore the snapshot before the most recent pending editing turn, including any newly created files that need removing. |
| `/reject` | Discard all pending edits and return to the last approved snapshot. |
| `/session` | Show remaining model turns and pending editing turns. |
| `/quit` | Discard unapproved changes and print the cumulative approved patch relative to the original input. EOF has the same effect. |

For example, ask for a change, type `/diff`, then `/approve`. Ask for a second change and inspect it with `/diff`. If you prefer the first version, type `/undo` and `/quit`. The output contains only the first change.

Review commands stay local. Rollback preserves conversation history and tells the model on the next turn to reread files. Approval sets a checkpoint that undo cannot cross. The terminal displays escaped messages and diffs on stderr. Stdout carries the final JSON patch and digest. A later turn failure ends the session with a nonzero exit code and can still return earlier approvals. Keep the output private. The default profile is ephemeral. Use the saved profile below to keep work between processes.

## Saved coding sessions

Build with `sh qualification/hs-project.sh`. Keep the SQLite database and its sidecar files in a private directory. They contain plaintext snapshots, prompts, tool results and responses. The client reads the key anew on each launch. Set `PROJECT_DB` to a private database path. These commands assume the protected key file ends in a newline.

```sh
umask 077
{ cat "$KEY_FILE" && jq -c . request.json && cat; } |
  ./forge-hs-project-session --hull-d "$PROJECT_DB" --send-snapshot "$MODEL_ID" \
  --interactive --new work --allow-write src/a.ts > approved.json

{ cat "$KEY_FILE" && cat; } |
  ./forge-hs-project-session --hull-d "$PROJECT_DB" --send-snapshot "$MODEL_ID" \
  --interactive --resume work --allow-write src/a.ts > resumed.json
```

Completed turns, approvals, rollbacks and compactions each save one checkpoint. A failed or interrupted turn leaves the previous checkpoint intact. A new session first becomes resumable after a successful turn. The checkpoint includes the original request, current and approved files, revisions, pending undo stack, deployment binding and conversation. The size ceiling is 16 MiB per checkpoint. Concurrent stale writers fail. Session IDs use 1–80 letters, digits, underscores or hyphens.

- `/quit` and EOF retain pending edits in the database. Only approved changes reach stdout.
- `/resume ID` switches sessions in the same database and clears write grants. Add `--allow-write PATH` for each path to edit or approve. Use the startup flag for paths containing spaces. Rerun `/diff` before approval.
- `/fork ID` copies the current saved checkpoint into an independent session and switches to it. The fork retains write grants and the turn count. Reviewer grants expire on every switch.
- `/compact` asks the model for a summary. It also works in ephemeral sessions. The full journal remains available in the checkpoint and counts toward its size limit.

A saved session requires the same gateway host and requested model. Forge checks the advertised deployment before further inference. Local review actions do not contact the gateway.

### Find a session and branch from an earlier turn

Set `HSCLI_API_HOST` and use the original model ID. Both commands work without an API key or gateway connection. Opening an older database adds local metadata for existing sessions.

```sh
./forge-hs-project-session --hull-d "$PROJECT_DB" --sessions "$MODEL_ID" "fix parser"
./forge-hs-project-session --hull-d "$PROJECT_DB" --tree "$MODEL_ID" work
```

Inside a saved session, use `/sessions [query]` and `/tree [ID]`. Omitting the ID shows the current family. Search matches literal text in IDs and user or assistant messages, ignoring case. Messages can include file excerpts. Results contain metadata only. Omit the query to list sessions by most recent save. Place `--offset 50` before the query or ID for the next page when `more` is true.

The tree lists branches in depth order with parent IDs and fork turns. The selected session's `turns` array lists available checkpoints. For example, `/fork experiment 2` creates an independent session after turn 2. A numbered fork clears write and reviewer grants. Use `/resume experiment --allow-write src/a.ts` to grant access again, then inspect `/diff` before approving pending work. Previously approved edits remain part of the approved patch.

Forge seals a turn when the next one completes. This includes any approvals, undo operations or compaction before that next turn. Older databases only have the latest workspace for each session. Their earlier turns remain unavailable. Each branch can reach 16 turns including inherited turns and a maximum depth of 64. Historical checkpoints and the message index consume additional disk space. There is no automatic expiration.

## Terminal steering

The separate terminal profile uses the saved project database. Keep stdin and stdout attached to a terminal. Install the optional Hull feature once, then build and test with a simulated gateway.

```sh
hull feature install tui
sh qualification/terminal.sh
```

To resume an existing session, set the original `HSCLI_API_HOST`, `PROJECT_DB` and `MODEL_ID`. This example prompts for the gateway key with echo off. Sending a prompt makes a live request.

```sh
./forge-hs-project-tui --hull-d "$PROJECT_DB" --send-snapshot "$MODEL_ID" \
  --interactive --resume work --allow-write src/a.ts
```

Type a prompt at the normal command line. During generation, the terminal shows the latest assistant output and accepts these keys.

| Input | Effect |
|---|---|
| Type a correction and press Enter | Queue literal steering text for the next model round. This cannot undo a tool call already in progress. |
| `/follow TEXT` and Enter | Queue another instruction for when the agent would otherwise finish. |
| Escape | Clear the draft. Unsubmitted text is discarded when the turn ends. |
| Ctrl+C | Cancel the active turn and exit. Resume from the last successful checkpoint. |

The combined queue holds up to 16 messages. Each message can contain up to 8,192 characters. Wait for the normal command line before using `/diff`, `/approve` or session commands. Steering cannot grant permissions. Terminal output contains control sequences and may include private content. Use the ordinary saved executable for piped imports, large snapshots and clean JSON output.

## Review and approve offline

Both project profiles return a `patch` array with exact before and after text and a SHA-256 `digest` over the ordered changes. A null before value denotes creation. An empty patch needs no approval. Inspect the complete patch using a trusted viewer, including every path. Record the digest from the reviewed output independently. To decline, discard the proposal.

Use a fresh `current.json` containing a `files` array in the original snapshot format. Set `REVIEWED_DIGEST` to the recorded value. This example uses jq to assemble the approval input.

```sh
jq -s '{files: .[0].files, patch: .[1].patch}' current.json proposal.json |
  ./forge-project --approve-patch "$REVIEWED_DIGEST" --allow-write src/a.ts
```

Approval requires a fresh path grant for every change. It checks the digest and the current value or absence of each touched file. If any check fails, the command returns no approved files. Otherwise it prints the full approved changes as JSON. This step works entirely in memory. The digest identifies reviewed content and does not authenticate a reviewer. Approval input is capped at 6 MiB.

## Export a Git patch

Build the offline profile and inspect the JSON proposal or cumulative approved output. Confirm the full digest against the reviewed content. Refresh the imported files in `current.json`. Include all touched existing files. From the target checkout, use the same path grants as for offline approval.

```sh
jq -s '{files: .[0].files, patch: .[1].patch}' current.json approved.json |
  "$FORGE/forge-project" --export-patch "$REVIEWED_DIGEST" --allow-write src/a.ts > change.patch
git apply --check change.patch
```

Export rechecks the digest, grants and base text. It writes full-file Git hunks to stdout and leaves the checkout unchanged. New files use mode 100644. Paths support ASCII letters, digits, underscores, dots, internal spaces, plus, minus and directory separators. Deletion, rename and mode changes are outside this profile. Inspect the patch in the target checkout before applying it.
