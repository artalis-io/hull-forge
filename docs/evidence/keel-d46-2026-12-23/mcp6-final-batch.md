# MCP6 final batch and bounded wait trial

On 2026-12-24 both new arms delivered a three-file patch through MCP and passed the independent version-subsystem checks. This is one previously attempted assignment. Neither arm required retries, continuation, operator guidance during inference or supervisor edits. No change was applied to the Keel checkout.

## Matched execution

The [direct baseline](README.md#mcp6-observed-results) was retained. The [previous B and C run](mcp6-rerun.md) supplies the comparison for delivery and polling. The reviewed working tree based on `e2c6fb9` was built with Hull 0.30.3 on macOS ARM64. The original Keel revision, three selected files, prompt, independent verifier, worker grants and ceilings were retained. The assignment used [the original prompt](prompt) without its final newline. The source selection digest was `a4eed6af9f34fa91bdf438a7655f9103e240a29d9101b6520674f303833eaaac`.

C ran first. B used one read-only, five-minute Codex CLI 0.179.0 subscription turn requesting GPT-6.3 Astra at medium effort. The supervisor instructions were unchanged. Each worker requested `mistral5-nano-e32-sm121-tp1` through the Herding Sparks evaluation profile, limited to four requests, 16,384 tokens, 4,096 maximum output per request, eight tool calls and 90 seconds. The changes under evaluation were the worker's final batch option and the MCP wait option. The two workers' first two request body digests matched. Their third digests differed. Physical placement and actual served deployment were not independently established.

| Metric | A direct, retained | B supervised | C Forge alone |
|---|---:|---:|---:|
| Frontier input | 36,710 | 78,268 | 0 |
| Cached input subset | 24,048 | 73,120 | 0 |
| Uncached input | 12,662 | 5,148 | 0 |
| Frontier output | 398 | 449 | 0 |
| Frontier total | 37,108 | 78,717 | 0 |
| Worker input | 0 | 6,506 | 6,506 |
| Worker output | 0 | 1,937 | 1,489 |
| Worker reasoning subset | 0 | 1,351 | 933 |
| Worker total | 0 | 8,443 | 7,995 |
| Worker request body bytes | 0 | 25,789 | 25,789 |
| Worker seconds | — | 30.761 | 24.392 |
| Client seconds through delivery | 60.40 | 49.91 | 28.30 |
| External check seconds | 6.00 | 3.18 | 3.21 |
| Accepted delivery | Yes | Yes | Yes |

Client times exclude setup, independent review and external verification. B's Codex turn ended after 46.37 seconds. B and C include retrieval of all 23 patch pages each. All six worker requests returned HTTP 200. Both grants were revoked after retrieval.

## What changed

Both workers used a capability probe, three reads and a single final edit batch across three inference requests. No tool failed. B's supervisor called policy once, delegated once and requested the result twice, choosing `waitMs=20000` both times. It correctly returned the proposal digest. Compared with the previous B run, result calls fell from ten to two and total supervisor MCP calls from twelve to four. The verifier's separate result and patch reads are excluded from those counts.

Gross frontier tokens rose from 75,524 to 78,717. Uncached input fell from 13,176 to 5,148. Cache state was uncontrolled. The trials cannot isolate the effect of polling on token consumption or demonstrate cost savings.

## External acceptance

The verifier checked each page's digest and offset, applied each patch only to a disposable copy and ran [the frozen checks](verify.sh). Both implementations returned the linked library's macro string, preserved C++ linkage and retained the original assertions. B passed 3/3 tests in each build and C passed 2/2 in each. Both passed all four C11 and C++17 consumer checks across release and prerelease builds. Forge retained its unverified result and outstanding obligations. The harness did not run the compiler itself.

| Arm | Proposal digest | SHA-256 of delivered Git patch |
|---|---|---|
| B | `c60627abbd0243c83579637620563df4addad19143629efb5190ccbdd21dc9ea` | `cf494699ff8ea392f9bfe1b1f8d20307c8f13ccdda1a43717af66481f866f52e` |
| C | `d1fcda7ff905262599aa22a0cc7b1908ef4fe9574e18b0a59effe4f49a7bb866` | `ec6fa5cb033dfe415b9a3e74f670e244ea1e9baaf18c4b38342d6d9e13a81059` |

## Cumulative qualification

Across all MCP6 attempts, A consumed 37,108 frontier tokens. B consumed 215,912 frontier and 19,372 worker tokens. C consumed at least 25,684 worker tokens. The combined total is 253,020 frontier and at least 45,056 worker tokens, with one delivered and accepted result per arm. Separate D4.6 runs are excluded. Earlier missing usage, frontier payload volume, operator time and pricing remain unresolved. No monetary comparison is claimed.
