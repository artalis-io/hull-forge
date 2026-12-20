# Supervisor workflows and delegation costs

Use [Forge MCP](supervision.md) to resolve captured facts and identify work requiring judgment. The supervisor chooses the plan. The separate `forge-work` CLI maintains local progress in SQLite. It has no provider, shell or file grants. It never schedules inference, approves a patch or executes a proposed change.

## Resume a dependent plan

Build with `sh qualification/work.sh`. Use a private database for each trust boundary. The following example tracks two steps. The operator performs and verifies each step outside the coordinator before recording acceptance. The token counts here are illustrative.

```sh
umask 077
./forge-work --hull-d tasks.db --create direct <<'JSON'
{"cohort":"demo1","steps":[
  {"id":"locate","mode":"deterministic","after":[]},
  {"id":"review","mode":"supervisor","after":["locate"]}
]}
JSON
./forge-work --hull-d tasks.db --claim direct locate 1
# Resolve the symbol and verify the evidence.
./forge-work --hull-d tasks.db --accept direct locate 2 0
./forge-work --hull-d tasks.db --status direct
./forge-work --hull-d tasks.db --claim direct review 3
# Review the result and obtain measured usage from the supervisor.
./forge-work --hull-d tasks.db --accept direct review 4 400
```

Every mutation returns the plan, current revision, ready IDs and completion flag. IDs use 1–80 letters, digits, underscores or hyphens. Put dependencies before their consumers. Each plan supports 1–64 unique steps with up to 16 predecessors per step. The cohort ID identifies a frozen workload, snapshot and acceptance oracle. Use opaque IDs and keep task instructions in the supervisor's own record.

- Claim a ready step with the latest revision. Concurrent claims contend on one conditional update. Only the successful caller may proceed. Refresh status after any conflict or uncertain delivery.
- To resume, run `--status PLAN` against the same database. A running claim stays running. Reconcile it against the original evidence or the worker ledger before continuing. There is no automatic retry after a crash.
- Use `--accept PLAN STEP REV TOKENS` or `--reject PLAN STEP REV TOKENS` for a claimed step. Acceptance is the operator's verdict. Rejection blocks dependent steps transitively. Independent steps can continue.
- Use `--cancel PLAN STEP REV` to end a pending or running claim and block its dependants. This cancels workflow scheduling only. Interrupt any separate worker process directly and reconcile its report. Cancelled or blocked steps leave incomplete cost evidence.

## Compare a delegated plan

Create a second plan with the same cohort, step IDs and dependency edges. Change the review step to `{"id":"review","mode":"delegated","worker":"reviewJob1","after":["locate"]}`. Give each worker a fresh task ID. Claim the step first, then run [forge-delegate](delegation.md) with that task ID and the same SQLite database. A worker must start and finish inside the claimed interval. Its own idempotency key and explicit model, scope and budget remain mandatory. Inspect the result independently. Only a completed worker can be accepted.

For direct steps, supply total supervisor input plus output tokens. For delegated steps, supply **additional** supervisor tokens for review and coordination. The coordinator adds the supervisor usage already supplied to the job and takes worker usage from its terminal report. Enter `unknown` when unmeasured. Use zero only for known zero usage. Wall time runs from claim through the operator verdict, so it includes review and idle time. Worker duration is recorded separately. Summed step durations can overlap.

```sh
./forge-work --hull-d tasks.db --compare direct split 10 1
```

The final two arguments are nonnegative integer cost units per supervisor and worker token, respectively. At least one must be positive. Use `1 1` for a token-only comparison. The first plan must be direct. Forge matches task IDs, reports gains and losses, and divides each arm's total tokens, elapsed milliseconds and cost units by its accepted count. Rejections consume resources. Zero acceptances yield a null ratio. Incomplete usage, outstanding reservations and mismatched workloads prevent comparison. Operators are responsible for the meaning of cohort IDs, task IDs, verdicts and rates.

The [offline qualification](../qualification/work.py) runs the full comparison using a simulated worker. Its rates and observations illustrate accounting only. The results cannot qualify a model or change the [routing policy](model-routing.md).
