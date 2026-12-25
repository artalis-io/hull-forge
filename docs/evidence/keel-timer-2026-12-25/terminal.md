# Final-request timer trial

**No edits or proposal.** The worker attempted a read on its final request. Forge refused the call, returned `terminal_call_failed` and persisted `suspended_budget`. The working and approved change lists were empty. No candidate existed for external verification.

## Review and preflight

One independent reviewer cleared the [24 frozen files](terminal.sha256) over `66429c4` before the run. The reviewer reported 177/177 tests in a disposable copy, including nine independent controls. Mixed and empty read arguments can pass schema-only checks but fail runtime validation. No blocker was reported.

Local macOS ARM64 checks with Hull 0.30.3 passed 168/168 native tests, 85/85 staged checks, strict TypeScript, the 161-module architecture check, disclosure mediation and the compiled loopback tests. The loopback final batch returned two pending files on request four. The pinned Keel baseline passed 15/15 timer tests and the withheld consumer failed to compile because the API was absent.

## Live run on 2026-12-25

The [sanitized receipt](terminal-live.jsonl) covers one standalone attempt using Mistral 5 Nano via the same evaluation profile at api.sparks.herdingsparks.ai. The [frozen prompt](prompt), three selected files from Keel `10fad338355998829987d9dd51244799fd4ef087` and [withheld consumer](oracle.c) matched the [manifest](frozen.sha256) before and after the attempt. The disposable meter and retry configuration matched the [previous run](unified.md). Limits were four requests including the probe, 16,384 cumulative tokens, 4,096 maximum output per request, eight tool calls, four rounds and 90 seconds. No retries, continuation, frontier calls or operator edits occurred.

| Request | Action | Total tokens |
| --- | --- | ---: |
| 1 | Tool probe | 157 |
| 2 | Read header 1–83, implementation 1–101 and tests 1–135 | 2,648 |
| 3 | Read implementation 102–177 and tests 136–249 | 5,743 |
| 4 | Requested test lines starting at 250. Forge denied the read before execution | 7,193 |

The gateway returned HTTP 200 on all four requests with matching requested and served labels. Physical placement is unknown. All usage settled in 13.488 seconds with 15,356 input and 385 output tokens, including 213 reported reasoning tokens within output. The final output allowance was 1,409 tokens and the response used 125. Five completed ranges returned 509 distinct lines out of 601, matching the [offline continuation case](unified-offline.jsonl). The prior live attempt returned 460. Different model choices limit causal comparisons.

An offline reconstruction using the reviewed dispatcher, gateway tool envelope and SHA-256 digest matched the fourth outbound receipt. The only advertised tool was `edit_batch`, requiring both edits and completion. The previous five ranges were returned by two tool calls. The third call was denied. The run ended with five tool slots unused and no remaining inference request. The evidence establishes the outbound schema and local refusal. It does not show how the gateway rendered that schema to the model or why the worker chose a read.
