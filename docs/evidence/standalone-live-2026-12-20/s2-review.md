# Standalone S2 review and qualification

Base commit `eb7737f7b9ab1b6ed72baeccb57fef56fa45614c`. [The source manifest](s2-reviewed.sha256) identifies the 59 reviewed changes relative to this commit. Its SHA-256 is `2187e0c2f8c2e654b0e4d7e092ddb3c7eda9e4f375ada269febb188fac9640d0`. Run `shasum -c docs/evidence/standalone-live-2026-12-20/s2-reviewed.sha256` from the repository root at this checkpoint. This report, the manifest itself and subsequent trial evidence are outside the review.

A separate Codex reviewer inspected the frozen source read-only. The first review identified two blockers. After remediation the same reviewer verified all manifest entries and cleared both findings by source inspection. The reviewer did not run tests, inspect live results or grant contribution sign-off.

| Finding | Resolution | Negative controls |
|---|---|---|
| A provisional usage frame could release a reservation even if the stream then failed. | The metered chat adapter requires finish, a single usage frame and terminal framing before settlement. | EOF after usage, duplicate usage, usage before finish, late delta and missing usage all leave the reservation unreported. |
| Unknown runtime tags could yield acceptance or reach job submission. | Validate and capture the action before dispatch. Treat unknown observations and missing terminal receipts as uncertain. | Invalid action has zero backend effects. Unknown outcome and missing receipt cannot establish acceptance. |

## Separate local execution

The frozen tree passed 109 core tests and 46 staged provider and project tests. Strict native TypeScript checking passed for the checkout and staged test sources. The standalone executable built on macOS ARM64 and printed its help. Binary SHA-256 was `72d66c9c7ffe31f84f201e98b2ae81f4c9895b7b47f53dc5ed0ab2dae62999b9`.

The historical three-discovery regression failed on the pre-review catalog implementation with two echo probes (38/39 checks passed). Replacing only compatible.ts with the known correction produced one probe and 39/39. These controls are separate from candidate grading.

## Boundaries

Campaign accounting assumes accurate gateway limits and usage, a stable wall clock and a trusted private SQLite ledger. Model labels do not establish physical deployment identity. External reports remain advisory. No native development-job backend, checkout mutation, VM isolation, platform mediation or general confidentiality is qualified. Atomic edits cover an individual overlay batch with a maximum of 16 distinct files and the existing 4,096-character provider argument limit.
