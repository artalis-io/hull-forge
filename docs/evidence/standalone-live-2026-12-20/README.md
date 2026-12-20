# First Forge-on-Forge campaign · 20 December 2026

**Independent provider interoperability demonstrated for one local configuration. S1 autonomous engineering acceptance remains open.** No inference credentials, external provider, VM, auto-review or checkout application by Forge. No generated patch was applied to the development repository.

## Revisions

- macOS ARM64, Hull 0.30.3, Forge `f469180c4b3ac7e6fa2ea7e65c710871ae956bd3` (merged as `3c31b9579c8313ad2776759ceaf296f4ea99d188`), standalone binary SHA-256 `dff9d22a67488b7cb7e69af6c155831ed083cbd9c4306bd1b92f451101ce6646`.
- Pre-review defect tree from `f32743d` plus the 27 files identified by [the frozen manifest](pre-review.sha256). The defect is the original catalog method returning its mutable configured object. The initial diagnosis and fix used only the old chat and compatible source files. The reviewed solution stayed outside that input.
- llama.cpp 9950 (`961e4b26a`), offline loopback, one slot, context 16384, temperature 0, seed 41, Jinja enabled, reasoning disabled. Forge limits varied by task. No cross-model score is warranted.
- Qwen/Qwen3-4B-GGUF revision `bc640142c66e1fdd12af0bd68f40445458f3869b`, Q4_K_M SHA-256 `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5`.
- bartowski/Mistral-7B-Instruct-v0.3-GGUF revision `61fd4167fff3ab01ee1cfe0da183fa27a944db48`, Q4_K_M SHA-256 `1270d22c0fbb3d092fb725d4d96c457b7b687a5f5a715abe1e818da303e562b6`.

## Acceptance record

| Assignment | Observation | Grade |
|---|---|---|
| Compatible inference | Qwen passed echo and readiness JSON, streamed real turns and emitted usage. Mistral initially had not finished loading. After readiness its echo failed validation. No Mistral project calls followed. | Qwen pass. Mistral blocked on this configuration. |
| Locate approval definition and caller | Exact `lib/project/changes.ts:50` and `lib/project/interactive.ts:189`. The answer claimed tool verification despite zero tool calls. | References pass. Verification claim unsupported. |
| Explain review and resume | Confused approved and original baselines, described approval as application, and failed to explain restoration of pending changes without a review token. | Fail |
| Diagnose repeated probe | Blamed checkSchema. Actual issue was mutation of a cached model descriptor changing the probe signature. | Fail |
| Fix repeated probe | First edit had no matching text. A guided attempt copied only the outer object. After explicit nested-object feedback, the resulting change cloned each descriptor and preserved limits. | Assisted functional pass. Formatting still needs cleanup. |
| Rename lines to splitLines in lib/project/lines.ts and tools.ts | Overlapping first attempt timed out behind another task. A serial retry changed only the first file. Stale edits were refused. Resuming after compaction hit the call limit. A subsequent recall retained the decision and obligation. Three operator-directed steps completed the remaining edits. | Assisted pass. No autonomous pass. |
| Stale approval | After changing the selected baseline in a disposable copy, export returned session_origin_mismatch, emitted no patch and preserved the changed file. Restoring the original recovered the frozen hashes. | Pass |
| Eleven-turn review of changedLines | After two compactions the answer retained goal, constraint, evidence, decision and obligation. A separate semantics answer incorrectly said firstChangedLine was always 1 for identical files. | Continuity pass only |
| Interrupt and resume | Redirecting TUI stdout failed before generation. With a terminal attached, Ctrl-C during generation after a completed read returned 130. The pre/post review JSON matched byte-for-byte. The resumed answer was “Verify final-newline reporting.” | Pass with terminal attached |

## Independent checks

An external operator inspected both diffs, approved only the corrected overlays, exported Git patches and ran Git checks, strict native TypeScript checking and Hull builds on disposable copies. The corrected discovery patch SHA-256 is `9985f4b83736ed7d17215b6db78d1943f1bd5cdd9c3136a528c2de029c07a56c`. With the same two questions about changedLines and lines, actual inference requests fell from four to three, including probes. Both answers matched. Observed input/output tokens were 2656/87 and 2495/67. Elapsed times were 3.696 and 4.986 seconds. One pair establishes no latency advantage.

The refactor patch SHA-256 is `3e1bd2dcbf6a7540f7b7299776166b426c43a8a07748ee29c25e0bb969a388a2`. Reversing the identifier substitution reconstructed both original files byte-for-byte. The JSON field named lines was unchanged. The project session reported tools.ts omitted from automatic context. Whether this caused the missed edits is unknown.

[Selected machine receipts](receipts.jsonl) omit model answers, source and session IDs. The refactor sequence including retries, compaction and recall recorded 25 requests, 43,987 input and 3,270 output tokens with two requests unreported. The foreground cancellation separately reported three requests, one unreported, 1,601 input and 57 output tokens. Missing usage is unknown. No monetary cost, hardware energy or aggregate success rate is inferred.

## Matched follow-up

The [Herding Sparks comparison](matched.md) and [budget sensitivity study](envelopes.md) are separate campaigns using only the selected public Forge files. The offline provider statement above applies to the original llama.cpp campaign.

## What to fix next

Make omitted target files visible before an edit, distinguish an actual change from an attempted tool call, and preserve the exact verification scope. Investigate queue timeout behavior and Mistral tool framing before comparing families. Keep the independent [host verification contract](../../host-execution-contract.md) separate from the model. Inkleberry Finn, Linux, frontier and incumbent harness comparisons remain open.
