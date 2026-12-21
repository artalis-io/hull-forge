# Forge editor protocol v1

A trusted local editor can start one Forge process per session over private stdin and stdout pipes. The editor acts with operator authority. Never forward model text, repository commands or untrusted plugin messages as requests. Treat answers, diagnostics and source text as untrusted display data. Keep transcripts private.

## Start a session

```sh
FORGE_HOST=127.0.0.1:8080 FORGE_MODEL=my-model \
  forge --stdio --include src --allow-write src/example.ts
```

Choose the host, model, selected paths and optional overlay write grants at launch. Repeat `--include` and `--allow-write` as needed. A turn can send selected source and session data to the configured endpoint. Launching and resuming alone make no inference call.

For loopback, wait for the ready event immediately. For HTTPS, the launcher must first write one private line consisting of `Bearer ` and the provider key followed by a newline. Keep that line out of frame logs. Never put a credential in JSON or command arguments. Keep stderr separate.

Read newline-delimited UTF-8 JSON. Forge announces `event: "ready"` with version `v`, session ID, baseline digest, model, writable paths and initial status. A new ID becomes resumable only after a checkpoint. To reconnect use `--resume ID` with the same working directory, selection, baseline, provider, host and model. Grant write access again if needed.

## Exchange

Send one request at a time. Wait for its response before sending another. This example starts a task and asks for a full review.

```jsonl
{"v":1,"id":1,"method":"status"}
{"v":1,"id":2,"method":"turn","params":{"prompt":"Simplify src/example.ts while preserving its public API."}}
{"v":1,"id":3,"method":"review"}
```

Before the first turn, the status response is `{"v":1,"id":1,"result":{"started":false}}`. Recoverable errors have an `error` code instead of `result`, for example `{"v":1,"id":3,"error":"stale_id"}`. Invalid envelopes can have a null ID. Use strictly increasing positive safe integers per process, including after a refusal. IDs provide no replay protection across restarts. Inspect saved state before retrying interrupted work.

The adapter checks a 65,536-byte request limit after reading each line. Send only the listed fields. Omit empty params. All parameters are strings. Responses with patches can be much larger than requests.

| Method | Params | Behavior |
|---|---|---|
| status, close | None | Return current status. Close ends the loop. EOF also ends it. |
| turn | prompt | Start or continue inference. Inspect answer, taskOutcome, error, pending and suspended. |
| streamTurn | prompt | Run a turn with ordered progress events before the final response. |
| files, context | None | List pending spans or inspect the context summary. Neither marks edits reviewed. |
| preview | path | Read one pending file change without granting approval. |
| approveFile, rejectFile | digest, path | Decide one path from the latest full review. Review again for the remaining files. |
| inspect | kind, value | Query the overlay using locate, definition, references, callers, dependencies, impact or instructions. |
| task, update, unblock | None, or field and value for update | Read or change persistent operator notes using [task fields](standalone.md). |
| review | None | Return the pending patch against the approved overlay and its digest when nonempty. |
| approve | digest | Require a fresh review and current write grants. Check that the returned status is approved. |
| undo, reject | None | Undo one pending edit turn or discard all pending edits. |
| export | None | Return the approved Git patch against the original baseline and its digest. Pending edits block export. |
| compact | None | Request compaction, which can use inference. |
| requestCheck, reportCheck | recipe or json respectively | Create an external check request or supply a serialized report. No command runs. |
| verification | None | Read the request, reported outcome and handoff status. |
| repair | operation | Explicitly release the matching failure diagnostic to the provider for one repair turn. |

For `streamTurn`, read all frames with the request ID until the final result or error. Progress frames have `event` set to `progress`, a sequence starting at 1 and a nested `progress` object containing text deltas, operation phases or state. Treat deltas as provisional. Non-text events and started status responses include cumulative request and token usage when available. Ordinary `turn` retains one response per request.

Only status, turn, streamTurn and close are available before starting a session. Display the entire review to the operator. Send approve only after explicit approval of that exact digest in this process. A further turn, rollback or reconnect requires another review. Export never writes the checkout. A reported pass is untrusted.

The loop is sequential. It cannot consume steering or cancellation frames during inference. Use SIGINT to request cancellation and wait for process exit. Background signal delivery can be unreliable. A failed or suspended turn can end the loop after its result. A fatal error ends it with an event carrying an error code and exit status. Check the process exit even after close because final run accounting can fail. Resume from the last saved boundary. See [standalone limits](standalone.md) and [checkpoint compatibility](standalone-architecture.md#checkpoint-compatibility).
