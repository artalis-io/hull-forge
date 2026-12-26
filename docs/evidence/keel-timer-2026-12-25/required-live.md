# Keel timer repeat after gateway r87

On 25 December 2026 the required final selection reached the fleet. **No proposal was delivered.** The final response ended with `length`. Reported usage exceeded the 16,384-token ceiling by 288 tokens. The guard stopped processing before dispatch. No continuation or retry occurred.

## Conditions

Forge f5375e1 on macOS ARM64, with the disposable [previous trial](terminal.md) instrumentation (WorkerBudget and zero retries), added measurement of the serialized request digest, offered tools, tool choice and parallel flag after output clamping. The new operator flag was `--required-final-tool`. The fleet endpoint api.sparks.herdingsparks.ai advertised required single-tool support for mistral5-nano-e32-sm121-tp1 via hscli-mistral-eval. Requested and returned model labels matched. Node placement is unknown.

The [frozen manifest](frozen.sha256) matched before and after the run. Only the three timer paths were selected and writable in the disposable overlay. The original prompt, baseline and first two serialized payload digests matched the previous trial. The histories diverged before the last request, so this is not a controlled estimate of the effect of forced selection. The original test suite passed 15/15 and the withheld consumer failed to compile against the baseline as expected.

Limits were four requests including the probe, 16,384 context, 16,384 cumulative tokens, 4,096 maximum output per request, eight tool calls, four rounds and 90 seconds. Planning and reuse were off. No frontier inference or operator intervention.

## Receipt reconciliation

All four payload digests in the [sanitized record](required-live.jsonl) matched durable disclosure receipts with attempts and HTTP 200 responses. The first three omitted both selection fields. Request four offered only edit_batch with tool_choice required and parallel_tool_calls false.

| Request | Input | Output | Reasoning within output | Output allowance | Finish |
|---|---:|---:|---:|---:|---|
| Tool probe | 85 | 176 | 163 | 512 | tool_calls |
| Exploration | 2,530 | 104 | 62 | 4,096 | tool_calls |
| Exploration | 5,376 | 135 | 84 | 4,096 | tool_calls |
| Terminal | 6,738 | 1,528 | 1,398 | 1,528 | length |

Five reads completed in two rounds. No edit ran. No saved project checkpoint or proposal was available for independent verification. Elapsed time was 38.145 seconds. The terminal stream left 130 non-reasoning output tokens. The receipt cannot establish what those tokens contained.

After three requests, 8,406 tokens had been consumed. Of the remaining 7,978, [WorkerBudget](../../../lib/delegation/budget.ts) reserved an estimated 6,450 input and allowed 1,528 output. The [estimator](../../../lib/context/budget.ts) uses serialized character count. The provider counted 6,738 input. Even with an exact estimate, the remaining output allowance would have been only 1,240.

All four usage samples sum to 14,729 input and 1,943 output (16,672 total). The disposable meter recorded the final sample and charged usage before its guard threw token_budget_exhausted. The outer RunUsage counter therefore marked one request unreported and counted only three settled requests. The guard error preceded completion validation, so the top-level result was failed rather than a resumable output exhaustion. Treat the estimate as insufficient for hard admission. Future hard-capped trials need exact provider-side accounting or a proven upper bound before transmission.
