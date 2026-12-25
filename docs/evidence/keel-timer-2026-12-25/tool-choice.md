# Mistral 5 Nano tool selection, 25 December 2026

**The evaluation fleet accepts named selection. Forge rejected both named responses.** The previous timer request advertised one tool without forcing selection. This experiment does not establish whether forced selection would have solved the assignment.

A disposable Hull 0.30.3 build used Forge's project registry, streaming parser, budget guard and standalone disclosure transport. No production code, provider configuration or fleet state changed. The profile was hscli-mistral-eval on api.sparks.herdingsparks.ai with the explicit deployment label in the [sanitized record](tool-choice.json). The selected catalog object did not advertise tool choice.

The synthetic task requested red-to-blue edits on fictional a.txt and b.txt at revision 1. It expressed a preference for another read, supplied a previous read and used Forge's final instruction. Named requests added the following before serialization and authorization.

```json
{"tool_choice":{"type":"function","function":{"name":"edit_batch"}},"parallel_tool_calls":false}
```

All three HTTP requests returned 200. No tool ran and no repository source was submitted. The first two tool-list digests match the previous live timer's final schema.

| Mode | Advertised tools | Observed outcome |
| --- | --- | --- |
| Named | edit_batch | Forge rejected invalid_finish. Raw finish and usage were not retained. |
| Automatic | edit_batch | One valid call, both requested replacements, no prose, tool_calls. |
| Named | read and edit_batch | Observed edit_batch, no prose, arguments accepted by the terminal planner, stop. Forge rejected invalid_finish. |

The first run ended on the parser exception. The two remaining distinct controls used added frame diagnostics and lower combined limits of 8,000 tokens and 26 seconds. No inference retry occurred. All requests were capped at 2,048 output tokens. The last two reported 1,642 total tokens. The full trial total is unknown. The final control's usage is the second process's totals minus the automatic case. It checked planner validity, not replacement correctness. One sample per configuration cannot establish reliability.

## Cross-check and next test

The local Herding Sparks checkout at bbc3c52 records the r85 rollout on both nodes in docs/serving-results/20261225-rollout/README.md. In docs/serving-results/20261224-native-default/C1/default.jsonl, all 24 successful streamed named cases ended with stop and all 16 successful streamed required cases ended with tool_calls. These are historical isolated tests of the same wheelset. The test validator in benchmark/muse-glimmer/provider/contract.py allows stop for explicitly named calls only. Forge's lib/providers/response.ts rejects stop when calls are present.

Test tool_choice set to required, parallel_tool_calls set to false and exactly one advertised terminal schema before changing stream validation. This combination was not live-tested here. Keep strict validation of name, call count, completion metadata, absence of prose, revision, editing authority and complete terminal framing. Never force a mutation solely because a tool slot remains. An explicit finalization policy must retain a safe incomplete outcome. Do not retry on ambiguous delivery. Expose supported modes and finish semantics through provider capability metadata before enabling automatically.
