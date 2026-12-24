# Standalone context ordering and tool feedback

On 2026-12-24 we ran two previously specified Keel changes with four standalone Forge builds on macOS ARM64 and Hull 0.30.3. We used the [version assignment](../keel-d46-2026-12-23/prompt) and [error predicate assignment](../keel-error-2026-12-24/prompt) without trailing newlines. Each job started with an empty state directory and just the corresponding three source files from Keel `10fad338355998829987d9dd51244799fd4ef087`. All three files were writable in the overlay. The checkout and external oracles stayed outside the selection.

## Design

| Profile | Task field order | Tool errors |
|---|---|---|
| A | 70857ec | Original codes |
| B | Fixed operator fields first | Original codes |
| C | 70857ec | Codes plus known recovery hints |
| D | Fixed operator fields first | Codes plus known recovery hints |

We used standalone Forge because the MCP worker does not send the persistent operator task. An MCP run would collapse A with B and C with D. Standalone headless completion also differs from delegated final-batch delivery. These results cannot be combined with MCP6 as additional replicates.

The temporary builds shared the usage decoder, prefix tracker, per-request timing and WorkerBudget guard. A used the committed behavior with this common instrumentation. The four staged trees differed only in task projection and feedback wiring. For each job we set `--headless --provider herding --batch-edits --tool-calls 8 --rounds 4 --timeout 90 --context 16384 --output 4096` and granted the same three paths for the given task. The guard capped inference at four requests including the probe and 16,384 tokens using Forge's prompt estimate at reservation and gross provider totals at settlement. Automatic retries were disabled. No continuation, operator coaching, context planning, read reuse or frontier inference was used.

Serial order was A version, D error, B version, C error, C version, B error, D version, A error. This reverses relative order across tasks. There was no control over provider cache residency or fleet scheduling. Each cell has one observation. The endpoint was `api.sparks.herdingsparks.ai` via the operator's evaluation profile.

## Acceptance and measurement

A delivered result requires a successful terminal response with a proposal. We checked the patch digest, three exact paths and matching original bytes, inspected changes, and tested copies externally using the [version verifier](../keel-d46-2026-12-23/verify.sh) or [error API checks](../keel-error-2026-12-24/README.md#independent-checks). A completed edit alone earns no credit. No private recovery, manual repair or checkout application counts toward acceptance.

The per-request records contain counts, operation codes, model labels and body digests from disclosure receipts. They omit source, prompts, model output and credentials. Prefix bytes sum UTF-8 bytes of whole identical leading message objects under identical tools and model. This excludes separators and any partial match within a changed message. First delta measures client time from the meter reservation to the first nonempty text, reasoning or tool argument fragment. It includes network and scheduling time. Neither measurement establishes provider prefill time.

## Results

Only A delivered both changes. Its version patch passed two tests in each of the release and prerelease builds plus the C11 and C++17 consumers in each build. Its error patch passed 13 tests and both consumers, with all 28 original messages preserved byte for byte. The other five edit batches completed at tool level without delivering a terminal proposal. Their engineering correctness remains unknown. C error reported incomplete work after eight exploration tools and delivered an empty change set.

| Job | Reported tokens | Seconds | Shared message bytes | Mean first delta ms | Tool errors | Result |
|---|---:|---:|---:|---:|---:|---|
| A version | 12738 | 24.679 | 13932 | 1859 | 0 | Accepted |
| D error | 14931 | 34.730 | 12522 | 1697 | 0 | Request limit |
| B version | 13806 | 39.742 | 13932 | 1412 | 0 | Request limit |
| C error | 15840 | 62.452 | 6994 | 1647 | 0 | No edits |
| C version | ≥7343 | 21.539 | 13932 | 1291 | 1 | Request limit |
| B error | 15135 | 35.079 | 12522 | 1195 | 0 | Request limit |
| D version | 10648 | 15.831 | 18555 | 1041 | 0 | Request limit |
| A error | 14972 | 28.576 | 12522 | 1547 | 0 | Accepted |

Times cover the Forge run through outcome, excluding independent verification. First delta averages the three post-probe requests per job. The [request metrics](measurements.jsonl) follow execution order. `hints` counts hints in each request, including repeats. One C version read returned `missing_file`. Its hint appeared in two subsequent requests. The first led to a successful batch. The last stream did not settle, leaving an 8,021-token reservation. This reservation is excluded from reported consumption. No other job received a hint.

All 32 inference receipts had HTTP 200 and matching requested and served labels `mistral5-nano-e32-sm121-tp1`. Physical placement is unknown. Of 31 settled reports, none supplied a usable cached-token count. Cache coverage, uncached volume, prefill time and monetary costs are unknown. Request bodies totaled 378,998 bytes. First post-probe payload digests matched A with C and B with D on each assignment. Identical starting requests produced different outcomes. A fixed field order may move the revision boundary earlier when evidence is empty. Whole-message counts cannot resolve that difference.

| Profile | Accepted | Total reported tokens | Seconds | Reported tokens per acceptance |
|---|---:|---:|---:|---:|
| A | 2/2 | 27,710 | 53.255 | 13,855 |
| B | 0/2 | 28,941 | 74.821 | Undefined |
| C | 0/2 | ≥23,183 | 83.991 | Undefined |
| D | 0/2 | 25,579 | 50.561 | Undefined |

Across qualification, 91,142 reported input and 14,271 output tokens give a lower bound of 105,413, or 52,706.5 per acceptance including unsuccessful jobs. No pricing or node-hour comparison is justified.

## Interpretation

The trial does not demonstrate a benefit from either change. With only one exposed failure and one observation per cell it also cannot establish that the treatments caused the delivery difference. The probe used one of four requests. The standalone agent's four-round limit counted only task rounds. Thus the last available inference could still request tools and leave no response slot. Four of the five request-limit failures ended with a settled tool-call response. The fifth had an unsettled final stream. Investigate this mismatch offline before further inference. Preserve the existing budgets and refusal semantics.
