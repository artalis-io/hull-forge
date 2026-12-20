# Matched standalone context trial · 20 December 2026

[Reviewed build and qualification](s2-review.md) · [Task arguments](tasks.json) · [Pinned inputs](README.md#revisions) · [Sanitized observations](s2-matched.jsonl)

## Protocol

Run each of the four historical assignments once per arm against the direct Herding Sparks catalog ID `qwen38-flash-fp4l-sm121-tp1` at `api.sparks.herdingsparks.ai`. Both arms use the same executable and B1 envelope. Add `--provider herding --headless --experiment B1` to the recorded task arguments. The planned arm alone adds `--plan-context --reuse-reads`. Each attempt starts a fresh session. The underlying read cache and progress ledger are active in both arms. No batch tool, operator guidance, test feedback, restart of a suspended attempt or change of model is allowed during a scored turn.

Match all four selected-input hashes against tasks.json before inference. Keep context at 16,384, output at 1,536 per generation, tool calls at 16 per turn and turn deadline at 180 seconds. Alternate the first arm across repair, rename, explanation and diagnosis, starting with planned repair. Use one private ledger across attempts, capped at 1,500,000 total tokens, 200 inference requests and 45 minutes. Discovery is outside the inference count. Reserve the full advertised input ceiling plus requested completion before each generation. Only a terminal usage report releases the unused balance.

## Grading

- Repair must preserve tool qualification, types and deployment checks, eliminate descriptor aliasing and independently pass the three-discovery regression. A separately tested reference correction is excluded.
- Rename must preserve every byte except the identifier changes in both selected files. Compare before-images and after-images independently against the pinned source transformation, then type-check and run native suites on each disposable copy.
- Explanation must give the review and approval rules, restart semantics and the exact definition and caller in the pinned revision (changes.ts line 50 and interactive.ts line 189).
- Diagnosis must explain the cached mutable descriptor, first qualification changing its signature, second discovery triggering a fresh probe, stabilization and a safe fix.

A harness limit is an incomplete attempt. Only completed answers are graded for semantic correctness. Completion labels and step counts alone cannot establish engineering acceptance.

## Results

| Assignment | Control | Planned with read reuse |
|---|---|---|
| Historical repair | Output exhausted, zero edits | Output exhausted, zero edits |
| Two-file rename | Accepted, 26,470 tokens | Accepted, 39,119 tokens |
| Approval explanation | Output exhausted | Tool calls exhausted, one missing usage |
| Repeated probe diagnosis | Output exhausted | Complete answer, partial credit only |

The two rename proposals shared digest `0b852f004444e12e0e9964553cde1365ca39ba3ba4ae4bd707a84fd9e57c2392`. Each made five edits, matched both before-images and the exact expected transformation, passed strict TypeScript checking, 88/88 core tests and 38/38 provider and project tests. The checks ran separately in disposable trees. Neither proposal was applied to the development checkout. The operator supplied no in-turn guidance. Forge did not execute those tests itself.

The planned diagnosis correctly identified the shared catalog descriptor, mutation after qualification, changed cache signature and stabilization after the redundant second probe. Its proposed shared cache key retained only the ID, context length, completion cap, served ID and catalog limits. That would omit model-level prompt and context bounds (max_prompt_tokens, max_model_len and model_context) and leave the shared descriptor mutated. It fails the safe-fix criterion. The reference correction leaves the full qualification key intact and returns fresh descriptor objects.

| Aggregate over four attempts | Control | Planned with read reuse |
|---|---:|---:|
| Accepted | 1 | 1 |
| Inference requests | 24 | 33 |
| Reported input tokens | 72,999 | 117,505 |
| Reported output tokens | 10,186 | 11,184 |
| Reported total tokens | 83,185 | 128,689 |
| Requests without settled usage | 0 | 1 |
| Sum of attempt durations | 285.765 s | 338.607 s |
| Serialized source and map bytes | 64,932 | 44,610 |
| Serialized tool-result bytes | 137,824 | 323,458 |
| Read cache hits | 0 | 0 |

All 57 requests carried the requested model label in the response. Across both arms, 211,874 tokens were reported. The planned explanation reached the tool-call limit without a terminal usage report for its final request. The ledger kept the full 132,608-token reservation. The final balance of 1,155,518 tokens and 143 requests reconciles exactly. Attempt durations sum to 624.372 seconds. No additional inference was run with the remaining allowance.

## Decision

Keep planning and read projection reuse opt-in. The combined treatment reduced source and map bytes by 31.3% in this run, but sent more tool-result bytes and used at least 54.7% more tokens overall. Source bytes include the guidance, symbolMap, availableSkill and sourceExcerpt categories. Tool bytes include repeated history. Byte totals are independent of provider cache pricing. A read cache hit measures reuse of a tool result during execution, distinct from compacting previous results in a request.

There is one observation per task per arm and one distinct accepted task. These data cannot isolate the two features, establish causality or predict deployment-wide cost. The next controlled comparison should replay identical histories to measure the projection effect separately from model-driven tool choices. Further live evaluation requires fresh authority.
