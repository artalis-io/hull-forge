# Counted timer trials, 26 December 2026

**Neither job delivered a proposal.** Both respected the per-job 16,384-token ceiling. The [sanitized receipts](counted-live.jsonl) retain both failures. The [earlier estimate-based trial](required-live.md) exceeded its ceiling by 288 tokens.

## Deployment

Both spark-3eb0 and spark-7468 accepted signed Herding Sparks r99 (d85b4ee65971) with Mistral definition 36c122325730bc812a489bfdbcb9e592e7c07af6adb3e06842e0000bcd6bf5d0. Qwen remained drained. The r100 rollback artifact matched r97 byte for byte and was staged locally. It was never applied.

Both nodes passed zero-room refusal, one-token clamping and synthetic required tool selection at default and low effort. An earlier edge 503 preceded the separately authorized replacement refusal on spark-3eb0. The active edge version was f8883ebb-59d0-4ee3-8116-e0d435475bf1.

## Matched standalone runs

On macOS ARM64, two disposable native Forge builds pinned the advertised definition, required single-tool selection, counted admission and low-effort support. Retries were disabled. The second build added reasoning_effort low before request serialization, including the tool probe. Both used the same evaluation profile at api.sparks.herdingsparks.ai and matching requested and served Mistral labels. Each fresh overlay selected only the three writable [frozen files](frozen.sha256) from Keel 10fad338 with the original [prompt](prompt) stripped of its final newline. Hashes matched before and after each run.

Both used headless development with engineering inventory, batch edits, required final tool, context 16,384, output cap 4,096 per request, four requests including the probe, eight tool calls, four rounds and 90 seconds. No continuation occurred.

| Effort | Input | Output | Total | Final output used / available | Time |
|---|---:|---:|---:|---:|---:|
| Default | 15,363 | 962 | 16,325 | 665 / 724 | 27.892 s |
| Low | 15,375 | 1,009 | 16,384 | 804 / 804 | 33.583 s |

Each backendInputOutput pair records input and completion tokens in request order. Time-ordered counted gateway records matched Forge totals and gateway input counts matched backend usage on all eight requests. This is aggregate reconciliation without hardware attestation. Each local disclosure attempt had a matching HTTP 200 response.

Both runs completed five read items in two calls. Default explicitly declined with complete=false and no edits, classified by the [batch contract](../../../lib/project/registry.ts) as incomplete. Low exhausted output before dispatch. Neither left pending changes. The baseline passed 15 timer tests and the withheld [consumer](oracle.c) failed to compile against the missing API as expected. There was no candidate to verify. One pair cannot establish a reasoning-effort advantage. The project journals report 122, 0 and 594 reasoning tokens for the default engineering requests and 44, 5 and 674 for low effort. These are included in output. The capability probe is outside the project journal.
