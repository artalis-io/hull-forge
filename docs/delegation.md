# Budgeted delegation

Use one worker when a supervisor has already chosen the task and files. The operator sets the model, exact paths, tools, request count, token allowance and deadline. Forge sends a private copy of the selected files to the approved gateway. The worker can propose edits within those files. Only the operator can grant access, retrieve a proposal and start the independent review process.

This is a separate execution profile. The [MCP server](supervision.md) remains read-only. The ordinary `delegate_review` tool still runs its own single-file reviewer.

## Run the offline checks

```sh
sh qualification/delegate.sh
```

This builds `forge-delegate` and uses injected gateway streams for the tests. The packaged fixture checks that a successful edit with a tool probe takes three inference requests, replay uses zero requests, and a two-request cap prevents publication of a partially edited workspace. No live credentials are needed.

## Submit one task

The following example makes live requests. Use the [gateway setup](../README.md#connect-to-herding-sparks) and an approved model that reports prompt and completion tokens. Set `KEY_FILE` to a protected file with one newline-terminated key and `TASK_DB` to a private SQLite database. Keep the database, sidecars, inputs and outputs private. They can contain source and model text. The database retains terminal reports and full proposals without automatic expiration.

```sh
umask 077
cat > task.json <<'JSON'
{
  "taskId": "total-01",
  "idempotencyKey": "delivery-01",
  "prompt": "Correct the addition function. Preserve the exported name.",
  "files": [
    {"path":"total.ts", "content":"export const total = (a: number, b: number) => a - b;\n"}
  ]
}
JSON
cat "$KEY_FILE" task.json |
  ./forge-delegate --hull-d "$TASK_DB" --send-snapshot "$MODEL_ID" \
    --allow-read total.ts --allow-write total.ts --tools read,edit \
    --tokens 4096 --requests 4 --timeout-ms 60000 > report.json
```

Check the process exit code and the report's `status`, `toolFailures`, `questions` and `truncated` fields. A completed task means the model finished, even if a tool was denied. Model text is untrusted. A report contains a summary of up to 512 characters and up to four unresolved questions of 160 characters each. A null question list means Forge could not parse the requested structured answer.

- Choose a fresh task ID and idempotency key, each 1–80 letters, digits, underscores or hyphens. Reuse the identical pair and request only for duplicate delivery.
- Select 1–16 distinct existing paths with repeated `--allow-read PATH`. Write grants must be a subset. The worker gets no other files from the input. Supply a literal task prompt up to 7,677 UTF-16 code units for typed reviews or 7,680 for other tasks. Initial selection uses the project context budget, so include `read` for files that may not fit.
- Explicitly select a subset of `read,ls,find,grep,edit,write` or `none`. Write tools require a write grant. Nested delegation, shell commands, policy flags in task JSON and checkout changes are unavailable.
- Optionally include `"supervisorUsage":{"input":100,"output":25}` in the input. The supervisor supplies these counts. Missing counts remain null. Forge reports worker usage separately.

## Check progress and retrieve the proposal

These commands read the private ledger without gateway credentials. Substitute the task ID and digest from a successful report.

```sh
./forge-delegate --hull-d "$TASK_DB" --status total-01
DIGEST=$(jq -er '.proposal.digest' report.json)
./forge-delegate --hull-d "$TASK_DB" --proposal total-01 "$DIGEST" > proposal.json
```

The proposal contains the original patch and its digest, never an approval. Review the exact before and after text against a fresh checkout. Follow [offline approval](project-pilot.md#review-and-approve-offline) before export. To share only change summaries, use the [capture adapter](supervision.md#capture-contract) with `--snapshot task.json --proposal proposal.json`.

A SQLite insert claims both identities before discovery. Reusing either identifier for a different task, scope, destination or budget returns `task_conflict`. Replaying an identical request returns its recorded report. The initial request identifies the run, including any subsequent steering. Resubmission cannot steer or replay its operations. A process killed before the terminal update leaves a `running` claim. Reconcile such a claim manually before intentionally starting another task. A running claim is not evidence that the process is still alive.

## Accounting and interruption

Use `--task-class` on either delegation CLI to select an operator-controlled response contract and default output ceiling. Omit the option for the original 512-token behavior and compatible delivery fingerprints. Requests cannot set their own class through prompt text.

| Task class | Default output tokens per generation | Write grants |
|---|---:|---|
| `locate` | 512 | Denied |
| `explain` | 1,024 | Denied |
| `review` | 2,048 | Denied |
| `edit` | 1,024 | Explicit paths only |

These are initial configuration choices. The review ceiling follows the [diagnostic runs](supervisor-benchmark.md). Use `--max-output N` for an explicit 1–4,096 token override. The total job token allowance, separate tool probe and gateway limits still apply. The effective cap and explicit class participate in the delivery fingerprint.

All three positive integer limits are required. The maximums are 131,072 tokens, 16 inference requests and 180,000 ms. Discovery GETs count against time only. Every inference attempt, including the tool probe and retries, reserves estimated input plus a capped output allowance before sending. The input estimate uses serialized messages and schemas at four characters per token plus 32. The gateway's reported usage replaces the reservation. Unsettled attempts retain their reservation. A successful response without complete usage fails the task.

**The token allowance is an admission estimate.** A provider may count more input tokens than estimated. Forge records the excess, stops before dispatching that response's tool calls and publishes no proposal. Only the provider can enforce a hard billing ceiling. Cancellation also cannot reverse provider charges. The worker reports measured input, output and total tokens, request count and remaining unsettled reservations.

SIGINT cancels the CLI task. The [embedded controller](../lib/delegation/worker.ts) exposes `run()` and `send()` for concurrent steering, follow-ups and cancellation through the existing turn controller. Steering consumes the same budget. The CLI reads a single request to EOF and cannot take additional commands on stdin. Cancellation, timeout and worker failure leave no retrievable proposal.

## Typed review contract

With `--task-class review`, request a review of the selected files. Retrieve the terminal report with `forge-delegate --status` or the supervisor's budgeted `--result`. The latter returns the report under `evidence.value`. A successful review contains an explicit `review` object and has no edit proposal. For example, a completed review can contain this finding.

```json
{"kind":"complete","findings":[{"code":"LOW","path":"valid.ts","line":1,"severity":"medium","message":"The guard rejects zero."}]}
```

Only `complete` may contain findings. An empty array requires an explicit completed review. Each finding requires an in-scope path, valid one-based line, unique code/path/line combination, 1–48 character alphanumeric, underscore or dash code, severity of low, medium, high or critical, and nonempty message up to 240 JavaScript string units. At most 16 findings are permitted. Oversized or malformed results fail as a whole. Allocate enough evidence bytes to read the complete report. No shortening or summary conversion occurs.

| Terminal review kind | Meaning |
|---|---|
| `complete` | Structurally valid output. Independent acceptance still requires checking the findings. |
| `budget_exhausted` | Output, request, token, context, round or deadline limit reached. |
| `invalid_output` | The answer did not meet the completion contract. |
| `cancelled` | The controller observed cancellation. |
| `failed` | A reason code identifies missing context, failed tools, transport failure or another failure. |

A running delivery has no terminal verdict. Any incomplete review prevents workflow acceptance, including a failed worker that returned a partial array. Use a fresh task and approval for a new attempt. Typed findings remain project-only evidence and are never part of the status-only projection.
