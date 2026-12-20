# Synthetic worker routing trial

20 December 2026 · macOS ARM64 · Hull 0.30.3 · Explicit models · No tools

**Outcome** — Qwen completed nine tasks. Mistral was unavailable through the fleet. There are zero matched model pairs and no basis for a routing recommendation.

| Phase | Qwen exact | Prompt tokens | Completion tokens | Total wall time | Deterministic index |
|---|---:|---:|---:|---:|---:|
| B1 definition and caller spans | 2/3 | 376 | 1,393 | 33.148 s | 3/3 |
| B2 Hull runtime facts | 3/3 | 297 | 276 | 8.803 s | — |
| B3 boundary review | 3/3 | 414 | 550 | 15.236 s | — |
| Total | 8/9 | 1,087 | 2,219 | 57.187 s | — |

The Qwen service reported the requested model on the local route through the same fleet node for all nine requests. Each returned a well-formed array in one attempt. The `ping` answer failed the exact set comparison. The driver discards answer text, so the specific discrepancy is unknown. The deterministic index passed the same three fixtures offline. B2 uses multiple choice and B3 includes two seeded errors and a clean control. The fixtures are too small and similar for statistical qualification.

Both direct gateways rejected the client credential with `fleet_only`. The fleet catalog exposed Qwen and the shared alias. Forge stopped before sending a Mistral prompt because discovery lacked the explicit model. A separate request for the first synthetic fixture at the fleet chat endpoint returned HTTP 404 `model_not_found` for `mistral5-nano-e32-sm121-tp1`. The node itself reported a healthy service with all four slots busy. Treat this as a fleet availability issue. To rerun, verify that the fleet both advertises and routes each exact model ID for the approved client.

## Measurement limits

Wall time includes starting Forge, discovery and the streamed response. A fixed Python driver supplied the prompts, with zero supervisor inference. Point samples before the run showed 96% GPU utilization on the Mistral node and 0% on the Qwen node. Device memory usage was unavailable. These samples cannot attribute accelerator time, energy or peak memory to individual tasks. External billing was unverified. Missing values exclude this evidence from economic selection. No gateway policy or deployment changed.

## Reproduction

Build the [Herding Sparks profile](../qualification/herding.sh). With an approved fleet hostname in `HSCLI_API_HOST` and a protected credential file referenced by `KEY_FILE`, run the [trial](../qualification/live-routing.py) explicitly. Each run incurs fresh inference. No live calls run in CI.

```sh
python3 qualification/live-routing.py --synthetic < "$KEY_FILE"
```

The [fixtures](../qualification/routing_cases.py) and expected answers are fixed. Each task uses a fresh process, 1,024 output tokens and a 45-second deadline. The driver alternates the first model and stops scheduling a deployment after discovery failure or inconsistent identity. It logs operational metrics and verdicts. The offline suite exercises the same location fixtures through the deterministic comparator. A new paired run must repeat both arms under comparable conditions.
