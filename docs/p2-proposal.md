# P2 proposal · native Herding Sparks

Historical proposal. See [P2 results](p2-qualification.md) for implemented scope and open items. Use the existing [gateway protocol](herding-sparks-integration.md). No live inference, provider credentials or network permissions in P1.

## Adapter boundary

The implemented [Provider](../lib/protocol/types.ts) discovers model records and key ceilings and opens a pull stream with next and close. A Stream can start HTTP lazily on the first next. The stop subscription must close an acquired response, detach waits and close a late handle. The [wire functions](../lib/providers/gateway.ts) project history into Chat Completions, normalize SSE data and classify admission failures. Finish, usage and done are separate. The [collector](../lib/providers/response.ts) validates order, accumulates indexed function arguments, checks usage, bounds buffering and prohibits dispatch from partial streams.

| Existing gateway input | P1 representation and P2 action |
|---|---|
| GET /v1/models and GET /v1/hs/key | Catalog models and limits carry optional context, physical and output fields, hs_serves, hs_route, queue, concurrency and quota limits. Validate positive token limits before use. Keep identity, expiry and incomplete aggregate usage in an adapter-only status projection |
| POST /v1/chat/completions | chatBody maps messages, function tools, tool_call_id, stream_options.include_usage and max_tokens. Send one choice. Provider settings own endpoint and key |
| SSE choices and [DONE] | decode maps text, reasoning_content, indexed tool fragments, finish reason, response/model IDs and usage including choices empty. Never persist hidden reasoning. Reject unsupported modalities and conflicting stream identities |
| Route headers | metadata supports route, routeReason, node and fallback. Validate and bound approved fields before logging. Route receipts cannot authorize disclosure retroactively |
| HTTP error and Retry-After | Failure carries category, status, code, retryability and retryAfterMs. Convert header seconds or supported dates to bounded milliseconds. Discard sensitive response bodies. Honor terminal quota, unknown transport outcomes and partial failure |
| Disconnect | Cancellation.subscribe and Stream.close. Distinguish local closure, verified upstream release and unresolved accounting. No fictional gateway cancel endpoint |

## Proposed steps and exit gates

1. **Network profile.** Separate explicit opt-in manifest with one exact HTTPS host and port, external key injection and no credential forwarding on redirect. Verify the Hull build composes HTTP and SSE on each target. Keep the offline pilot available without network grants.
2. **Discovery and route selection.** Enforce authenticated discovery, narrow cache lifetime and selected model at request boundaries. Bind tool support to independently qualified deployment and route. Require operator approval of data scope before any remote inference. Disable unknown tools and ambiguous routes. Node health is permission-dependent. Fleet uses discovery and observed request results.
3. **Transport tests.** Use hull:http-client and hull:sse-client, explicit header, idle, lifetime, aggregate byte, per-event and unread buffer bounds. Test split multibyte data, interrupted headers and body, stale model, queue saturation, malformed or missing terminal frames, provider errors, usage omissions and backpressure. Close on all exits. Require a solution for pre-header abort before claiming complete cancellation.
4. **Real qualification.** With approved credentials and endpoint, run the exact fixture conversation, then switch models at a new request boundary. Record the discovery snapshot without secrets, route, latency, usage, refusal behavior and cancellation evidence. Compare model-facing call and result IDs against the mock. Repeat a separately approved remote trial where available. Leave unavailable profiles explicitly unqualified.

Request upstream changes separately for missing capability metadata, transport cancellation or build defects. The gateway retains scheduling, credential issuance, provisioning, admission and routing responsibilities.
