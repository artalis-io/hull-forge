# Supervisor interface

Build and exercise the operator CLI with `sh qualification/supervise.sh`. The resulting `forge-supervise` accepts [workflow commands](workflows.md) plus allocation, incremental context, explicit worker dispatch and summary retrieval. Use one private SQLite database per trust boundary. Keep this CLI under operator control. Only the separate [read-only MCP profile](supervision.md) is intended for direct exposure to an MCP client.

## Run a lookup without inference

From the checkout root, the following commands create a private plan, claim one step, retrieve source spans from an in-memory capture and record an operator verdict. Inspect the result before recording acceptance.

```sh
umask 077
dir=$(mktemp -d)
db="$dir/tasks.db"
./forge-supervise --hull-d "$db" --create demo <<'JSON'
{"cohort":"demo1","steps":[{"id":"find","after":[],"mode":"deterministic","contextBytes":1024}]}
JSON
./forge-supervise --hull-d "$db" --claim demo find 1
./forge-supervise --hull-d "$db" --allocate demo find 2 <<'JSON'
{"kind":"spans","target":"sum","capture":{"version":1,"captured":"2026-12-20T01:00:00Z","hull":{},"files":[{"path":"a.ts","content":"function sum() {}"},{"path":"b.ts","content":"sum();"}]}}
JSON
./forge-supervise --hull-d "$db" --status demo
```

The expected spans are `def:a.ts:1:10:13` and `call:b.ts:1:1:4`. After checking those values, run `./forge-supervise --hull-d "$db" --accept demo find 3 0`. Use the latest returned workflow revision for every operation. Concurrent updates and stale deliveries fail closed.

## Evidence budget

Each step accepts an optional `contextBytes` from 128 through 65,536, defaulting to 8,192. The coordinator charges UTF-8 bytes of the complete JSON response, excluding its trailing newline, for each successful evidence read. It persists the charge and next revision before writing stdout. Lost output stays charged. A response exceeding the remaining allowance returns `context_exhausted` without partially publishing evidence or changing the revision. The step's `context` in status reports its limit and spending. Legacy plans without a budget remain usable through `forge-work` and require a new plan for budgeted reads.

This cap covers the three evidence commands below. Workflow metadata, CLI inputs, the operator's prompt construction and MCP traffic are outside it. Actual model tokens come from inference receipts. Client-side tokenization and prices vary independently of the serialized byte count.

| Command after the database argument | Input and output |
|---|---|
| `--allocate PLAN STEP REV` | Send a JSON object with `capture`, `kind`, `target` and optional `known` and `offset`. Receive a local decision and, when available, a bounded evidence page. |
| `--delta PLAN STEP REV` | Send `capture`, `previous` and optional `offset`. The previous map contains file paths and their prior references. Only new, changed and removed file references are returned. |
| `--result PLAN STEP REV [KNOWN]` | Retrieve the bound worker's compact report, including usage, proposal digest and unresolved questions. The patch body stays in the ledger. |

The first two commands use the [capture and query contract](supervision.md). Cache each returned `evidence.ref` alongside its value within the authorized project scope. Sending a matching reference returns an unchanged marker, which also consumes budget. Read results while the step is running. An exhausted budget never expands automatically. Raw reports and patches remain available to the operator through the separate [delegation CLI](delegation.md).

## Explicit delegation

Create a step such as `{"id":"review","after":[],"mode":"delegated","worker":"review1","contextBytes":4096}`. Claim it before dispatch. The example below assumes a workflow named `trial`, a current revision of 2 and a [worker input file](delegation.md) with task ID `review1`. The operator supplies a protected newline-terminated key and an approved model and host. This command can incur inference charges.

```sh
cat "$KEY_FILE" job.json | ./forge-supervise --hull-d "$db" --delegate trial review 2 "$MODEL_ID" \
  --allow-read valid.ts --tools none --tokens 2048 --max-output 1024 --requests 1 --timeout-ms 45000
./forge-supervise --hull-d "$db" --result trial review 2
```

Dispatch returns a status acknowledgement. It preserves the plan revision. A single SQLite transaction checks that the step is running at that revision, claims the job and binds its ID to the plan and step. Duplicate delivery reuses the worker ledger. Conflicting bindings, scopes and budgets cannot start a second worker. No model selection, fallback or automatic approval is performed. Inspect the summary, then explicitly accept or reject using the new revision. Interrupt any active worker separately before cancelling its workflow.

See [disclosure controls](disclosure.md) for evidence history, inference receipts and their limits. The [matched benchmark](supervisor-benchmark.md) exercises the operator interface on synthetic tasks.
