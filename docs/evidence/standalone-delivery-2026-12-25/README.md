# Standalone delivery after request accounting

**Neither assignment delivered a change.** On 2026-12-25 Forge completed two headless turns on macOS ARM64 with Hull 0.30.3. Both returned an empty proposal and explicitly reported incomplete work. Neither result qualifies for engineering acceptance.

| Keel assignment | Requests | Input | Output | Total | Seconds | Edited files |
|---|---:|---:|---:|---:|---:|---:|
| [Version API](../keel-d46-2026-12-23/prompt) | 3 | 7,213 | 505 | 7,718 | 12.602 | 0 |
| [Error API](../keel-error-2026-12-24/prompt) | 3 | 7,746 | 530 | 8,276 | 12.637 | 0 |

## Scope and review

The [13-file review manifest](review.sha256) identifies the request accounting and final-batch increment in the working tree based on 70857ec. The manifest covers the review scope only. Independent review found no blocker. A completion-bearing batch in a mixed response is refused, while separately authorized sibling calls may run. The standalone guide now explains this behavior.

Fresh offline runs passed 160 core and 73 staged tests. Against a loopback fixture the packaged executable returned a two-file pending proposal in two requests with a final batch and three with ordinary edits. Both preserved the checkout. The live trial used an instrumented temporary build with the same separate cumulative token guard and timing measurements as the [previous trial](../standalone-cache-2026-12-24/README.md). Retries were disabled. The new production flag limits request count only.

## Matched inputs

Eversion then Eerror used the earlier three-file selections and prompts from Keel 10fad338355998829987d9dd51244799fd4ef087, each in a fresh archive with independent state. We retained profile D's task ordering and failure feedback and added request-aware completion and the standalone final-batch schema. Each job used headless batch editing, four rounds, eight tool calls, a 16,384-token context, 4,096 maximum output per request, 90 seconds and four total inference requests including the probe. The separate guard reserved against 16,384 cumulative tokens per job using estimated input, then charged actual usage.

Both original suites passed before inference (2 version tests and 11 error tests). Both external consumers failed compilation on the missing public APIs as expected. No candidate existed for post-run compilation. Both three-file selections still matched the pinned revision after execution.

## Interpretation

All six [inference receipts](measurements.jsonl) recorded HTTP 200 on api.sparks.herdingsparks.ai with matching requested and served labels for mistral5-nano-e32-sm121-tp1. Request bodies totaled 58,929 bytes. No cache counts were reported. Placement and prefill time remain unknown. There were no frontier calls, retries, continuations or operator interventions. Cost per accepted task is undefined.

Both jobs followed the same sequence. The probe succeeded, the first task response requested three successful reads, and the next response ended with stop. The last two requests in each job had identical non-null tool-schema digests. Both had an unused request slot. No edit, recovery hint, terminal batch or final tool-free request was observed.

In the earlier trial D produced edits on both tasks and exhausted its allowance. A delivered both changes. The new trial does not establish a causal regression. The reminder in the third request mentions both the last tool opportunity and a text-only answer. Its wording may have prompted an early stop. A future controlled comparison could omit only that reminder, retaining the final request reservation, schema and limits. No additional inference was run.
