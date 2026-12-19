# Durable session pilot

The offline P4 executable runs one scripted fixture turn per invocation. The existing offline and Herding Sparks executables keep their in-memory journals. No VM, gateway key or network access is required.

## Try a session

Run in a trusted checkout. Use a fresh private directory and a synthetic fixture. The executable requires Hull's explicit `--hull-d` database argument. Each command below runs in a new process.

```sh
sh qualification/sessions.sh
(
    umask 077
    dir=$(mktemp -d)
    cp -R fixtures forge-session "$dir/"
    cd "$dir" || exit 1
    printf 'Session directory %s\n' "$dir"
    ./forge-session --hull-d sessions.db new demo --approve-read
    ./forge-session --hull-d sessions.db resume demo
    ./forge-session --hull-d sessions.db replay demo
    ./forge-session --hull-d sessions.db fork demo experiment 2 1 "Read once"
    ./forge-session --hull-d sessions.db resume experiment
)
```

The first turn reads the fixture. The second sees the first turn's messages but has no read approval. Replay shows sequence, session, turn, event kind, state and operation phase, plus a final resumption decision and unresolved operation IDs. It never calls a provider, asks for approval or runs a tool.

The SQLite file stores plaintext events including fixture content. Operator summaries also appear in command arguments. Keep the directory private, avoid sensitive inputs and remove the test directory when finished. No automatic expiry or encryption is provided. Replay intentionally omits content and arguments from its output.

## Branches and compaction

`fork PARENT CHILD TURN` freezes the parent history through a completed turn. Future parent and child writes are independent. Add `THROUGH_TURN "SUMMARY"` to replace the first complete turns in the child's model input with one operator-supplied user message. The example retains turn 2 verbatim. Summaries are limited to 4,096 UTF-16 code units. A child inherits existing summary coverage unless it explicitly replaces it with equal or greater coverage. Use the original parent for an earlier branch.

The full chain remains available for replay and duplicate tool-call checks. A summary cannot split a call from its result. Compaction changes the prompt only. It does not reclaim database space, transfer tool approval, or reset the 16-turn limit. The offline executable never contacts a model. Gateway users can opt into model compaction below.

## Failure behavior

Each append updates the expected sequence and inserts its event in one synchronous SQLite transaction. A competing writer with a stale sequence cannot append. The parent prefix is immutable. A branch is limited to 16 levels including the root, 32,768 events and 4,194,304 serialized event code units including ancestors. These limits apply per branch. No global storage quota is enforced.

Only complete conversations can resume. Failed, cancelled or incomplete turns remain inspectable. A started operation without a known result requires reconciliation. Never infer that an interrupted effect did not happen. To continue from an earlier completed turn, explicitly fork there after reviewing the unresolved operation. Forking leaves the original record unchanged.

## Evidence and limits

`sh qualification/sessions.sh` stages the database profile in a temporary directory, runs the journal tests and builds a standalone executable. The process test reopens the database, checks fresh approval and redacted replay, compares the parent before and after a compact fork, and kills a child while waiting for the scripted response. It verifies refusal to resume the incomplete turn. Operation boundaries use injected journal events. The workspace tests use an in-memory backend with synthetic ASCII data.

The [Q7 crash matrix](qualification-plan.md) remains open. It includes process termination at each real effect boundary, backend reconciliation, summary cancellation and upstream parity. The [disposable job contract](jobs-v1.md) awaits implementation. Mock tests do not establish guest isolation.

## Saved gateway conversations

Run `sh qualification/hs-session.sh` to build `forge-hs-session`. The build script performs offline tests using a separate executable with simulated HTTP and no outbound host grant. Build `forge-session` with `sh qualification/sessions.sh` for offline replay and branching.

The following commands **send data to the configured gateway** and may incur charges. Use an approved gateway and model, a trusted single-operator directory with restricted permissions, a protected key file and synthetic prompts. Discover model IDs with the in-memory `forge-hs --hs --models` command first. Set `HSCLI_API_HOST`, `MODEL_ID` and `KEY_FILE` before running.

```sh
umask 077
export HSCLI_API_HOST
./forge-hs-session --hull-d sessions.db new demo --turn "$MODEL_ID" "Remember the word amber." < "$KEY_FILE"
./forge-hs-session --hull-d sessions.db resume demo --turn "$MODEL_ID" "Which word?" < "$KEY_FILE"
./forge-session --hull-d sessions.db replay demo
```

- A new ID cannot overwrite an existing conversation. Each invocation needs a fresh key. No read approval survives a restart. Recorded tool results remain in history even if tools are now disabled.
- A different hostname or requested model is rejected before discovery. A change to the advertised served model stops the turn after discovery and before a probe or inference. These checks cannot identify the account or attest the physical backend. Use the same trusted account and deployment throughout.
- Only completed turns can resume. Use offline `fork` to branch at an earlier completed turn or supply a summary. Children inherit the gateway binding. Scripted and gateway sessions cannot resume each other. Replay omits message content. Normal live output includes new messages.
- The journal stores plaintext events. It does not store the connection key, discovery identity or hidden reasoning. Do not put secrets in prompts, summaries or fixture files. Keep the database, sidecars and output logs private. Earlier scripted databases gain nullable destination columns on creation of a new session or fork.
- The persistent gateway profile has passed simulated cross-process checks. The [P2 live evidence](p2-qualification.md) covers the original in-memory client. Live persistence and the full Q7 crash matrix are unqualified.

## Interactive sessions

The in-memory and saved profiles share a line-oriented command loop. Set the approved host and model as described above, then enter the gateway key at the terminal prompt. For persistent sessions use a private directory and a restrictive umask.

```sh
umask 077
./forge-hs-session --hull-d sessions.db new notes --interactive "$MODEL_ID" --auto-compact
./forge-hs-session --hull-d sessions.db resume notes --interactive "$MODEL_ID" --auto-compact
```

The first command ends when you quit or close stdin. Run the second to resume. Model text streams to stdout. Prompts and notices go to stderr. Control characters other than line feeds and bidirectional overrides are escaped. A pipe supplies the key on its first line and commands on subsequent lines. Only pipe trusted operator input into this interface.

| Input | Effect |
|---|---|
| `/help`, `/h` | Show available commands |
| `/session` | Print the ID and remaining turn count |
| `/model` | Show the selected model. The interactive session uses one destination |
| `/compact` | Ask the selected model to summarize history without consuming a conversation turn |
| `/approve-read` | With `--tools`, allow one fixture read in the next message's turn. Unused permission expires at that turn's end |
| `/quit`, `/q`, `:quit`, `:q`, EOF | Leave without another provider request |

Unknown slash commands stay local. Each nonempty message is one line, up to 8,192 UTF-16 code units. The 16-turn cap still applies after reopening or summarizing. The session deadline includes time at the prompt. Synchronous input can delay timeout reporting until the read returns. This pilot does not provide in-flight steering, a full-screen editor or a web interface.

## Model compaction and overflow

`--auto-compact` opts into checks before each inference round. Both automatic and explicit compaction can incur additional gateway charges and send older conversation content to the selected model. A separate request with no tools summarizes the prefix. It includes prior summaries, calls and results. Long tool results are shortened to 900 Unicode code points with an omission count. The model's summary can be inaccurate. It is included as untrusted history in a user message and grants no permissions.

The planner uses the measured token count plus a heuristic tail when available. It reserves up to 16,384 tokens, capped at one fifth of the effective window, and respects the prompt and requested output limits. The recent tail target is up to 20,000 tokens or one third of the input budget. A cut never separates a call from its results. Long tool loops may summarize an earlier part of the current turn while retaining the latest complete tool group. Summary output is limited by the gateway, operator settings, 80% of the reserve and 1,024 tokens. Completed summaries must be nonempty and at most 4,096 UTF-16 code units.

An HTTP 400 or 413 admission rejection with code `prompt_too_long` before any partial response permits one compact-and-continue attempt per turn. It reuses the recorded question and tool results. Quota errors, ambiguous transport errors and partial streams do not trigger this path. If there is no reducible prefix or a summary cannot fit, Forge stops. It never silently drops the tail.

Each successful compaction appends its reason, prompt revision, model, input estimate, reported usage, summary and absolute message boundary. The original transcript and tool IDs remain intact. Manual failure or cancellation leaves the prior completed head unchanged. An interrupted automatic turn follows normal incomplete-turn recovery. Redacted replay reports coverage without printing the summary. See the [psi comparison](upstream-parity-matrix.md#compaction-and-interactive-commands).
