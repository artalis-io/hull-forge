# Read reuse and provider discovery · 20 December 2026

The [execution-envelope trial](envelopes.md) counted repeated messages across requests. We replayed only its three persisted, successful rename histories locally using [the Hull measurement entry](../../../qualification/read-reuse.ts.in). Each request boundary reconstructs the full message history up to that point. The project projection uses the same two writable selections and original saved context settings. No model was queried. No failed session, probe or compacted history is included.

| Profile | History requests | Original bytes | Duplicate read references only | Including exact project spans | Shortened occurrences |
|---|---:|---:|---:|---:|---:|
| B3 | 7 | 55,263 | 55,263 | 49,503 | 6 |
| B1 | 8 | 77,814 | 77,814 | 71,094 | 7 |
| B4 | 8 | 60,226 | 60,226 | 54,466 | 6 |
| Total | 23 | 193,303 | 193,303 | 175,063 | 19 |

The change is 18,240 bytes, or 9.44% of serialized history. Each repetition of an eligible message in a later prompt counts again. The denominator excludes project and task prefixes, tool schemas, transport framing and server templates. This is a fixed-history comparison. It cannot measure token, latency, prefix-cache, semantic or acceptance effects. A real model could change subsequent actions. The option remains off by default.

For local reproduction, stage the measurement entry as app.ts beside lib/ in a private directory. Supply events.json as an array of the three local checkpoint objects with input and events members, in original completion order. These objects contain source and session content. Keep them private. Run Hull with an in-memory database. Only aggregate counts are printed.

## Reasoning discovery

The existing mediated Herding Sparks catalog returned `hs-chat` pointing to `qwen38-flash-fp4l-sm121-tp1` and the same direct model. Neither model advertised a recognized reasoning field at the top level or under capabilities, supported_parameters, parameters or features. Forge looks for reasoning, reasoning_effort, reasoning_budget, reasoning_budget_tokens, max_reasoning_tokens, thinking, thinking_budget, enable_thinking and supports_reasoning. A field name alone is insufficient to infer semantics or allowed values. Silence is inconclusive about server-side support.

R0 can use the existing B1 observations on the three measured assignments. R1–R4 were not run. No guessed request parameters, new deployments or additional inference were used. Future trials require explicit control semantics, known permitted values and new budget authorization. B1 was the smallest successful allowance on the rename. Its measured total was 34,944 tokens against 26,940 for B3 and 29,287 for B4. A single observation per profile does not establish a cost ranking.
