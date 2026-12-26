# Keel timer query trial

**No proposal delivered.** The standalone run ended with tool errors and explicitly reported incomplete work. Engineering acceptance was withheld.

On 2026-12-25 we used the same instrumented build as the [previous two assignments](../standalone-reminder-2026-12-25/README.md) on macOS ARM64, Hull 0.30.3. Forge checkpoint `66429c4` includes the source. The temporary build disabled retries and added measurement and cumulative budget enforcement. No harness change preceded the fresh task.

## Frozen assignment

The [prompt](prompt) requested a read-only pending timer query with precise behavior during callbacks. Only include/keel/timer.h, src/timer.c and tests/test_timer.c from Keel `10fad338355998829987d9dd51244799fd4ef087` were selected and writable in the overlay. To check the [manifest](frozen.sha256), extract those paths under work/ alongside the prompt and [independent consumer](oracle.c). The consumer was withheld from the model. The prompt omitted its final newline.

The pinned timer suite passed 15/15. The consumer failed compilation against the baseline because the new API was absent. Its syntax passed C11 and C++17 checks with only the intended declaration injected. Acceptance required preserved behavior and existing tests, new no-sleep regression coverage, the public API, and passing consumers including cancellation, heap growth, non-root queries and callback transitions. There was no candidate to test. Input hashes were unchanged after the attempt.

## Evidence

We ran one headless job via api.sparks.herdingsparks.ai with Mistral 5 Nano on the evaluation profile. Limits were four inference requests including the probe, 16,384 cumulative tokens using the previous reservation guard, 4,096 maximum output per request, eight tool calls, four rounds and 90 seconds. No retries, continuations, operator intervention during inference or frontier calls occurred.

The [receipt](measurements.jsonl) records 30.603 seconds, four HTTP 200 responses and 7,015 reported tokens. One unsettled stream retained a reservation of 8,182. Its actual usage is unknown. The reservation is excluded from reported consumption. Requested and returned model labels matched. There were no measured cache hits or misses.

1. The tool probe succeeded.
2. Five operations ran. Two reads returned lines 1–95 of the implementation and 1–100 of the tests, with next offsets 96 and 101. A directory listing succeeded. Two requests for headers outside the selection returned missing_file.
3. Three tool slots remained. The journal shows streaming followed by preparation without dispatch or usage settlement. Under the frozen engine and collector this indicates a batch exceeding the remaining allowance. The request closed before the usage frame. The rejected calls' contents are unknown.
4. The reserved tool-free response reported no changes. The final request had no tool schema. The proposal was empty and verification was not run.

A useful offline control would present the exact available paths separately from edit permissions and expose the remaining call allowance to the tool adapter. Preserve atomic refusal of oversized batches. This run cannot establish whether those changes would improve acceptance.

## Engineering mode repeat, 2026-12-25

**No patch and no engineering acceptance.** The [repeat receipt](engineering.jsonl) covers one authorized job on the same macOS ARM64 host, using the same build instrumentation, limits, frozen assignment and Mistral deployment label. The source was the working tree over `66429c4` with the standalone engineering changes. We added `--engineering` to the earlier headless invocation with `--batch-edits`. All five frozen hashes matched before and after the job. No retries, continuation, frontier calls or operator edits occurred.

The probe and all three assistant responses settled. The provider reported 9,751 input and 963 output tokens, including 634 reasoning tokens within output, in 22.864 seconds of job time. No cache-hit measurement was available. The first attempt has missing usage, so an exact token comparison is unavailable.

| Request | Action | Observed result |
| --- | --- | --- |
| 1 | Probe | Passed |
| 2 | One read batch | Header lines 1–34, implementation 1–28, tests 1–36 |
| 3 | One read batch | Implementation 29–77, tests 37–109 |
| 4 | Reserved answer without tools | Explicitly reported incomplete work |

Two calls completed five ranges without outside-selection reads. The ranges returned 220 of 601 lines through these tools. This excludes initial context. Sharing 4,096 bytes per call limited coverage despite the higher line ceiling. The implementation pages stopped before cancellation and firing. Six tool calls remained unused, but no tool-enabled request remained. No edits were attempted and there was no candidate for the independently frozen consumer. The aggregate status `completed` describes the turn only. This single repeat cannot isolate effects of the inventory, schema, pagination or model variability.

## Offline source coverage after per-file paging

On macOS ARM64 with Hull 0.30.3 the [scripted replay](replay.ts.in) used the same pinned files, task, baseline and development settings on the working tree over `66429c4`. No provider was contacted. The replay reserves the probe slot and uses up to three agent responses, eight calls, four rounds, a 16,384-token context and 4,096 maximum output. It verifies every returned line against the original text. The [results](offline.jsonl) cover only tool ranges, excluding automatic source excerpts. Calls use normalized JSON and scripted IDs. The replay ends with synthetic text and makes no edit.

| Read strategy | Distinct lines out of 601 | Next input estimate | Tools still enabled |
| --- | ---: | ---: | --- |
| First three-file batch | 319 | 5,201 | Yes |
| Both batches using prior absolute offsets | 392 | 6,547 | No |
| Both batches following new offsets | 509 | 6,198 | No |
| One hand-selected targeted batch | 177 | 4,124 | Yes |

The earlier live run returned 98 lines after one batch and 220 after two. Following the new offsets covers the complete header and implementation and lines 1–249 of the tests. The targeted batch reads the full header, timer_cancel, kl_timer_fire and the callback example at test lines 209–241. These are operator-selected ranges. Whether a model selects them remains untested.

The first input estimate is 2,374 tokens. Using the prior 203-token probe and 163-token first model output as illustrative charges, the targeted path leaves 9,520 of the cumulative 16,384 tokens before the next response, enough for the 4,096 output ceiling under this estimate. Following both new offsets with the prior 74-token second output leaves an estimated 2,171 tokens for a text-only answer. Estimates use Forge's JSON-length heuristic. The replay checks context fit and does not measure new provider usage, pricing or engineering acceptance.

To reproduce, run from the Forge root with the pinned Keel repository alongside it.

```sh
set -eu
d="$PWD/docs/evidence/keel-timer-2026-12-25"
r=$(mktemp -d)
cp -R lib "$r/"
cp "$d/replay.ts.in" "$r/app.ts"
cp "$d"/{oracle.c,prompt,frozen.sha256} "$r/"
mkdir "$r/work"
git -C ../keel archive 10fad338355998829987d9dd51244799fd4ef087 include/keel/timer.h src/timer.c tests/test_timer.c |tar -xf - -C "$r/work"
cd "$r"
shasum -a 256 -c frozen.sha256
hull app.ts -d :memory: >results
cat results
jq -sce 'length==4 and all(.[];.state=="completed" and .maxInput<=12288)' results >/dev/null
```

## Reviewed per-file paging trial, 2026-12-25

**No proposal delivered.** Following [independent review and re-review](review.md), we repeated the frozen timer task once on macOS ARM64, Hull 0.30.3. We used the same disposable measurement and reservation guard, no retries, the same prompt and three-file selection, the evaluation profile on api.sparks.herdingsparks.ai, and the same engineering and batch-edit flags. The limits remained four requests including the probe, 16,384 cumulative tokens, 4,096 maximum output per request, eight calls, four rounds and 90 seconds. No frontier inference or operator intervention occurred during the job.

The [sanitized receipt](per-file.jsonl) records 19.469 seconds, 9,746 input and 817 output tokens including 585 reported reasoning tokens, 10,563 total. All four requests settled with HTTP 200 and matching requested and served Mistral labels. Physical placement is unknown. All frozen hashes matched before and after the run.

1. The tool probe passed.
2. The model requested each selected file using ordinary `read` with its path and revision 1. The default schema accepts path, offset and limit. All three calls returned `invalid_arguments`.
3. Retrying with paths alone returned header lines 1–83, implementation lines 1–95 and test lines 1–100.
4. The reserved text-only response reported incomplete work. Two of eight calls remained, with no tool-enabled request available. Neither `read_batch` nor C navigation was exercised. No edits were attempted. There was no patch for external verification.

A disposable offline control reproduced all three denials using the same arguments on synthetic bodies and accepted the path-only calls. With `--read-lines 100`, the paged schema accepted revision 1 and rejected stale revision 2. That control passed alongside the 167 native tests. It establishes a schema difference. The effect of consistent revision support on model choices or successful delivery remains unknown.
