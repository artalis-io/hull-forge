# Required single-tool selection, 25 December 2026

Three streamed synthetic checks on Mistral 5 Nano passed through the Forge standalone disclosure transport on macOS ARM64. The evaluation profile used api.sparks.herdingsparks.ai. The [sanitized record](required.jsonl) includes requested and reported model identifiers. Physical placement is unknown.

A disposable native Hull probe used the final edit_batch schema and Forge serializer with tool_choice set to required and parallel_tool_calls false. It validated arguments without dispatch. This directly tested the wire option because the live catalog advertised no selection metadata. It did not exercise the gated CLI against the live gateway.

| Fictional input | Outcome | Reported tokens | Elapsed ms |
| --- | --- | ---: | ---: |
| Two files containing red at revision 1 | Both exact replacements with blue | 615 | 4,161 |
| Same task with prior read and preference for another read | Both exact replacements with blue | 771 | 6,116 |
| Missing filename, revision and source | Explicit incomplete response, no edits | 616 | 4,396 |

All three returned one edit_batch with tool_calls framing and no prose. Total elapsed time including discovery was 15,061 ms. Reported usage was 1,152 input and 850 output tokens. Limits were three requests, 2,048 output each, 12,288 combined and 90 seconds. No retries, real repository inputs, tool execution or fleet changes.

The [earlier named selection](tool-choice.md) returned stop with a call. The gateway preserves backend framing. No finish reason was rewritten or accepted more broadly. The new mode uses required selection instead. These three observations do not establish grammar enforcement, fleet-wide consistency or success on the frozen timer assignment.

Offline Forge checks covered explicit selection, unadvertised capability, spent calls, refusal, empty success, ignored selection and pending approval. The separate gateway worktree tested deployment metadata, alias failover and streaming against loopback fixtures. No production service definition was edited.
