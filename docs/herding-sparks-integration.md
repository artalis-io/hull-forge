# Herding Sparks provider review

Herding Sparks is the preferred adapter. The engine can run entirely against a scripted provider. No live model or gateway was called for P0. Protocol statements below come from [pinned sources](../README.md#source-baseline).

## Wire contract and scope

The node implementation is scripts/gateway.py. The fleet entrypoint is edge/fleet/src/index.js with route.js and cloud.js. hscli/lib/{api,wire,types,capabilities}.ts and commands/try.ts demonstrate a TypeScript Hull client. hsctl/lib/infer.ts is operator-side SSH health logic. Forge must never import that authority.

Use an operator-selected HTTPS origin with a narrow manifest host and port grant. Send Authorization Bearer with an externally supplied API key. Keep the key and request headers out of session data. Never forward credentials to a changed origin. No node provisioning, key issuance, fleet headers, quota ledger or routing algorithm in Forge.

| Endpoint | Evidence and mapping |
|---|---|
| GET /v1/models | Gateway.models_listing around gateway.py lines 3460–3493 returns data with allowed available IDs and optional limits. Public aliases may report hs_serves. Fleet selects a node for discovery, so this is a snapshot. Refresh on switch or stale availability |
| GET /v1/hs/key | key_report includes policy, expiry, limits and usage. Fleet keyReport aggregates node reports. Preserve incomplete usage as incomplete. Discard unnecessary identity fields |
| POST /v1/chat/completions | OpenAI-style messages, model, stream true, explicit max_tokens and stream_options.include_usage true. Send one choice. Include function tools only after qualification |
| GET /v1/hs/health | Node requires health_read. Fleet handle exposes only chat, models and key. Treat absent health as unknown. Report authenticated discovery and recent inference separately |

**Budgets.** Follow model_limits and hscli/lib/capabilities.ts. Validate positive safe integers. Combined capacity is the smaller supplied max_model_len or context_length, further bounded by model_context if supplied. Physical context alone does not establish a served window. Bound input by model and key max_prompt_tokens, output by model max_completion_tokens and key limits.max_tokens. Reserve requested output and a measured safety margin before fitting estimated input including tool schemas. Refuse an unbudgeted request if combined or output limits cannot be established. The gateway counts eligible prompts internally. No public tokenize route is exposed. Treat prompt_too_long as a possible one-time replan, never truncate silently.

**Capability discovery.** Model listings do not establish reliable tool use, strict schema enforcement, parallel calls, reasoning or images. Keep a tri-state per feature. Require a gateway declaration or recorded conformance trial for the selected deployment, model and route. Expire evidence on identity or policy changes. If an alias can move between unqualified targets, disable tools. A model change takes effect at a request boundary, after pairing prior calls with results and checking context and disclosure policy again.

**Routing.** Direct service inference and fleet-routed remote inference share the public chat interface. For eligible keys, hs-auto and cloud entries carry hs_route hints. The fleet handles private grants and Bedrock conversion. cloud.js maps function tools, assistant tool_calls, tool role replies and tool_call_id, with a restricted set of supported shapes. Local backend behavior varies. For local-only content require a verified local route and matching key policy. Exclude cloud, automatic and ambiguous targets. X-HS-Escalate never is an auto-routing hint. It cannot authorize disclosure or constrain an explicitly selected cloud alias. Capture safe routing metadata such as x-hs-route when available.

## Stream and failure state machine

1. Request through httpClient.async.stream with explicit header, idle, lifetime, buffer and total byte bounds. Handle thrown errors and an absent response. For non-2xx read a capped diagnostic, validate error.code and Retry-After, then close.
2. Require SSE for streaming success. Use sseClient.events with maxEventBytes, which Hull measures in UTF-16 code units. Ignore keepalive comments. Decode JSON data, collect text and accumulate tool fragments by choice and tool index. Bound count, argument size and nesting. Validate names, unique call IDs and complete JSON objects against active schemas.
3. Require a compatible finish reason and [DONE]. Accept a separate usage chunk with empty choices. Record prompt and completion tokens when reported. Never substitute zero for missing usage. Treat an error event, malformed input, conflicting IDs, length cutoff with pending calls or premature EOF as incomplete. No tool runs from an incomplete stream.
4. Commit successful assistant content once. Send results as tool messages keyed by tool_call_id on the next request. Keep observed usage distinct from estimates and key-wide counters.
5. On cancellation close the active stream, stop retries, discard late frames and record any unresolved accounting. Gateway records client disconnects including internal 499. No per-request cancellation endpoint was identified. Test actual slot release, especially before headers and via fleet.

| Observation | Proposed decision |
|---|---|
| 401 invalid_api_key or key_expired, 403 model_not_permitted | stop, surface sanitized operator action |
| 404 model_not_found, 400 invalid_max_tokens, max_tokens_exceeded or prompt_too_long | refresh or replan within limits, never silently change target |
| 429 too_many_pending, queue_full or queue_timeout | bounded backoff on a clear refusal, honor Retry-After within deadline |
| 429 quota_exceeded | stop for current budget. Fleet has its own fallback policy |
| 503 draining or service_unavailable | surface temporary availability, retry only a confirmed pre-generation refusal |
| 502 upstream errors, connection loss, provider error after output | mark failed or indeterminate. Never blindly replay possibly billed inference |

Source anchors include gateway.py PROMPT_FIELDS, model_limits, admission and wait_admitted, key_report, health_report and the SSE relay around lines 2157–2222. Compare tests/gateway-{contract,admission,usage,hybrid,health}-fixture.py and edge/fleet/test/{route,cloud}.test.mjs for Q5. Propose explicit versioned model capabilities and request cancellation receipts separately if needed.

## P1 update

The [P2 implementation proposal](p2-proposal.md) maps current protocol types, pure Chat Completions codecs and tested failure handling to the gateway. No network adapter or live integration is included.

## P2 compatibility

Reviewed Herding Sparks tree `2d5b959fad6aaf72aa5041d346c848731c0c16cd`, including scripts/gateway.py (model_limits, models_listing, proxy cleanup, admission.finish), edge/fleet/src/route.js and hscli/commands/try.ts. The deployed revision was not independently attested. [Adapter](../lib/providers/herding.ts) and [codecs](../lib/providers/gateway.ts) use the existing endpoints.

| Gateway surface | Forge behavior | Evidence and limits |
|---|---|---|
| HTTPS bearer GET /v1/models and /v1/hs/key | Refresh each user turn. Project model IDs, served ID, route, model and key ceilings. Omit account identity | Live on fleet. Duplicate IDs and invalid positive bounds fail closed. No management credentials |
| Model capabilities | Unknown tool support by default. Explicit tools mode requires an exact structured echo response. No echo execution. Cache in memory per adapter, model metadata and key limits | Two successful live selections. A probe cannot attest every backend behind the alias. Auto and cloud routes excluded |
| POST /v1/chat/completions | stream, include_usage, max_tokens, function schemas and correlated tool_call_id. Require SSE, check reported route and response identity | Live text, read, denial, missing file and continuation. Operator must trust gateway routing before transmitting data |
| SSE choices and delta | One choice. Accept reasoning and reasoning_content as partial output without recording their text. Assemble indexed function fragments, retain text and require matching finish and [DONE] | Live multi-call. Injected segmentation, interleaving, ID conflict, invalid MIME, bad JSON, missing finish, EOF and error controls |
| usage and finish_reason | Prompt, completion and total when present. Validate usage and reset measured estimate on model change. Length stops dispatch | Live usage and length. Interrupted usage may be unknown |
| HTTP rejection and event error | Preserve status, safe code and bounded retry policy. Distinguish provider, admission, transport, protocol and stream failures | Live fleet fallback on draining. Direct refusals and transient retry covered by injected streams. No induced fleet saturation |
| Disconnect | Close acquired HttpStream on stop or collector exit. Reject late headers. Gateway ClientGone path records 499 and releases admission | [Timed observation](p2-qualification.md). No cancellation endpoint assumed. Pending connect and header phases remain H2 |

No independent scheduling, provisioning, health polling or cloud credential logic. Availability here means discovery and observed stream results. Response headers report routing after submission. Use only a trusted local-inference gateway for this profile.
