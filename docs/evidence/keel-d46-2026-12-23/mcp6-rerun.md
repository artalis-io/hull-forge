# MCP6 rerun on 2026-12-24

Codex admitted one Forge worker without operator intervention. Both workers produced changes that passed the frozen external checks. Both exhausted the request allowance before submitting a final response. Neither delivered an authorized proposal. Direct Codex remains the only accepted arm.

## Matched assignment

The [pilot](README.md#mcp6-observed-results) supplies the direct baseline. B and C ran sequentially on macOS ARM64 with Forge `e2c6fb9`, Hull 0.30.3 and the original [assignment](prompt) without its trailing newline. Both used the same three files from Keel `10fad338355998829987d9dd51244799fd4ef087`. The selection digest was `a4eed6af9f34fa91bdf438a7655f9103e240a29d9101b6520674f303833eaaac`.

Each fresh queue bound the assignment and request ID to one job with a five-minute grant lifetime. Both jobs retained four requests, 16,384 total tokens, 4,096 maximum output per request, eight tool calls and 90 seconds. Private read diagnostics were enabled. The requested and authorized model was `mistral5-nano-e32-sm121-tp1` via the Herding Sparks evaluation profile. Served model identity and physical placement were not independently recorded. All eight worker calls returned HTTP 200. No retry, continuation, operator guidance or supervisor edits occurred. Both grants were revoked.

| Metric | A direct, retained | B supervised | C local |
|---|---:|---:|---:|
| Frontier input | 36,710 | 75,099 | 0 |
| Cached input subset | 24,048 | 61,923 | 0 |
| Frontier output | 398 | 425 | 0 |
| Frontier total | 37,108 | 75,524 | 0 |
| Worker input | 0 | 9,104 | 10,470 |
| Worker output | 0 | 1,825 | 1,134 |
| Worker reasoning subset | 0 | 1,329 | 620 |
| Worker request body bytes | 0 | 36,273 | 41,700 |
| Client seconds through result | 60.40 | 47.69 | 21.80 |
| External check seconds | 6.00 | 2.76 | 2.80 |
| Accepted delivery | Yes | No | No |

B used one read-only Codex CLI 0.179.0 subscription turn requesting GPT-6.3 Astra at medium effort. It inspected policy once, called `forge_delegate` once and polled `forge_result` ten times. C submitted directly through stdio. Timings exclude queue setup and private reconstruction. B used 13,176 uncached input tokens versus 12,662 for A. Most of the gross token difference was cached input. The counts alone cannot isolate polling cost or establish monetary savings.

## Delivery and independent checks

Both workers used request one for the probe, request two to read all three selected files, request three for one edit operation spanning the selection and request four to reread all three. No unavailable reads or failed operations occurred. Both final responses requested tools. The ledger recorded `request_budget_exhausted`, zero patch releases and no outstanding token reservations.

Private reconstruction from copies of the suspended checkpoints returned three files each. Review confirmed the original assertions were preserved. The [external verifier](verify.sh) ran on disposable copies without VM isolation. B added a test and passed 3/3 tests in each build. C extended an existing test and passed 2/2 in each. Both passed all four C11 and C++17 consumer checks. Only the version subsystem was tested. Neither checkout changed. These observations did not modify completion, approval or verification records.

| Arm | Private proposal digest |
|---|---|
| B | `e730b7acb9f3f7bc32d725168b052b83004239a980e7b83b55b6c2a445fc65a0` |
| C | `00c3669c2a97f98fbe82336c23ae88e7cf7f4ebc31b5da632d80faa3b581ea6f` |

## Cumulative qualification

Including the pilot, A consumed 37,108 frontier tokens, B consumed 137,195 frontier and 10,929 worker tokens, and C consumed at least 17,689 worker tokens. Across MCP6 this totals 174,303 frontier and at least 28,618 worker tokens. The separate D4.6 runs consumed another 23,812 worker tokens. Offline recovery used no additional model calls. Operator review time, frontier payload bytes and prices were unavailable. No cost per accepted delegated or local task can be estimated with zero accepted deliveries.

The next offline control should assess whether a final batch can explicitly signal completion under the existing grant and verification rules. Retain suspension for ordinary edits and reads. Passing tests alone must never trigger release.
