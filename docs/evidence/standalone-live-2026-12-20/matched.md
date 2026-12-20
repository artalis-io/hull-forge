# Matched Forge-on-Forge tasks · 20 December 2026

**No autonomous assignment passed in these four-task series.** No ranking by model size is possible. The existing Herding Sparks catalog at `api.sparks.herdingsparks.ai` advertised only `qwen38-flash-fp4l-sm121-tp1` and `hs-chat` pointing to it. The catalog gave no parameter count. We selected the direct ID. No additional model was loaded or deployed. The historical [Qwen3 4B llama.cpp run](README.md) is the independent baseline.

[Task arguments and selected-input digests](tasks.json) · [Per-attempt receipts](matched.jsonl)

All three series use the same selected bytes on the two [pinned trees](README.md#revisions), prompts, write grants, tool definitions, eight-call turn allowance, 16,384 context setting and 1,536 completion cap per request. Each task starts a session. No guidance within any scored turn. The original serial refactor followed a separate overlapping timeout. Guided recovery is excluded. The catalog, tokenizer, server defaults, reasoning settings and hardware can vary. The comparison measures the combined provider, model and harness.

| Task and required outcome | Historical 4B | Fleet, original S1 | Fleet, instrumented repeat |
|---|---|---|---|
| Explain approval and resume accurately with exact locations | Correct locations, wrong semantics | Call limit | Call limit |
| Identify the mutable cached descriptor and changed second probe signature | Incorrect diagnosis | Output exhausted | Output exhausted |
| Fix descriptor aliasing while retaining qualification and types | Edit did not match | Call limit | Output exhausted |
| Rename only the target function and its uses across both files | Partial | Output exhausted | Call limit after five completed edits |

| Series | Requests | Reported input | Reported output | Missing usage | Sum of elapsed seconds |
|---|---:|---:|---:|---:|---:|
| Historical 4B | 15 | 28,414 | 3,199 | 0 | 175.025 |
| Fleet | 23 | 65,692 | 6,168 | 2 | 240.190 |
| Fleet repeat | 25 | 71,207 | 8,007 | 2 | 264.682 |

The first fleet pass used the original S1 executable. The second used SHA-256 `e00cac9357cd9c1e0bd72c83b2637f7ba8af54b26a48320a9f4392462ba95681` with passive model-label recording. The same disclosure boundary recorded 23 and 25 attempts respectively, each with a 200 response. HTTP success alone does not establish a complete stream. All 25 repeat requests yielded the requested label. A label does not attest physical placement. First-pass failed turns lacked persisted served labels. Historical 4B first-turn metadata survives for seven refactor streams. Unknowns stay null. Missing token reports make totals lower bounds.

Forge rejects a tool fragment index outside the remaining allowance with `call_limit`. It reports `output_exhausted` for a length finish or excessive completion usage. These receipts cannot distinguish subcauses. The eight fleet turns yielded no reviewable proposal or completed explanation. Partial text and completed tool operations do not qualify. No independent patch verification was possible. These are completion failures under this contract. The evidence cannot establish a semantic error rate, a provider outage, or a model-size effect. Cost per accepted task is undefined.

Keep the existing loop fixed. For the next comparison retain per-request termination reasons, remaining calls and completion limits, then repeat when a second distinct deployment is advertised. No frontier run or automatic review.
