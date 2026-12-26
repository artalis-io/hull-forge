# Mistral tokenizer parity, 25 December 2026

**The initial release gate failed.** See the [subsequent canary](counted-live.md) for the corrected runtime. The two healthy
DGXs served Mistral 5 Nano with Qwen drained. Neither service was modified.
No timer source files were sent.

The 24 synthetic inputs from the separate `qualification/token-parity.ts.in` generator cover
six cases, two effort settings and two gateway node labels. Stage a fresh
standalone source tree with stage-forge.ts, replace its app.ts with this
offline generator and run it with Hull 0.30.3. Its output reproduced the
tokenizer queries and corresponding chat body digests byte for byte.
The generator has no inference transport or credentials.

The [sanitized results](token-parity.jsonl) cover each input once. Local
/tokenize requests went to port 8088 on spark-3eb0 and spark-7468. The
disposable native chat probe used Forge's standalone disclosure transport
and the evaluation profile on api.sparks.herdingsparks.ai. No tool ran.
The requested and returned model was mistral5-nano-e32-sm121-tp1.
The gateway's node-1 and node-2 labels identify serving routes, without
hardware attestation. The first routing prediction used ascending scores.
The probe stopped after one stream. Reversing the sort to match fleet
rendezvous preserved all 24 payload digests. The resumed probe skipped the
spent digest. The table joins each usage sample to its actual node's counts.

| Case | Deployed tokenizer | Generation at 128 output tokens |
|---|---|---|
| Plain, Unicode, echo, tool inventory | 16 exact matches | 16 usage reports |
| Prior tool calls | 4 HTTP 400 | 4 usage reports |
| Prior calls plus required final batch | 4 HTTP 400 | 1 HTTP 400, 3 unattempted |

All 21 unique chat digests matched local disclosure attempts and HTTP
response confirmations. The 20 usage reports total 10,793 tokens. Three
Unicode responses ended at the length limit. A complete usage report does
not establish semantic correctness. Null HTTP status means no chat attempted.
The installed mandatory grammar reserves 128 tokens plus two framing tokens.
The first required request was below this minimum. Its response body was
not retained, so the exact rejection message remains unknown.

The deployed tokenizer rejected a ValidatorIterator where Mistral expects
a list. On both nodes an offline tokenizer-only replay used TokenizeChatRequest,
maybe_serialize_tool_calls and truncate_tool_call_ids before applying the
local Mistral chat template. The normalized column matched 20/20 available
input counts. The four remaining normalized values are predictions only.
The upstream patch applies to both pinned source files. A packaged HTTP
retest with sufficient mandatory output allowance is still required.

Reasoning tokens totaled 841 at default and 461 at low across ten reports
per arm. The small synthetic sample and length limits preclude engineering
effectiveness conclusions. These calls tested the current chat service.
They did not exercise the proposed counted request envelope.

## Mandatory-tool replacement checks at 256 tokens

The [supplemental records](token-parity-256.jsonl) preserve the original
128-token refusal. Run the offline generator with `--required-256` to
reproduce the four new body digests. Both generator modes reproduced
their respective input sets byte for byte. Removing the completion limit
leaves identical tokenizer inputs between the two runs. The normalized
counts come from the earlier isolated replay.

The live probes used the same fleet, deployment, authorization boundary
and synthetic prompts. Three distinct bodies have send attempts and
HTTP 200 response headers in Forge. No body was resubmitted. No tools
executed. Gateway events were correlated by service, node and timestamp.
The gateway journal does not provide a matching Forge body digest.

| Intended route | Effort | Outcome |
|---|---|---|
| spark-7468 | Default | Gateway reported 368 input and 112 output. The disposable probe called the validator on the schema and failed before writing its result. No client-side validation claim. |
| spark-7468 | Low | The stream and gateway both reported 368 input and 108 output. Forge parsed a complete edit batch without dispatching it. |
| spark-3eb0 | Default | The primary returned 503 draining. The fleet forwarded to spark-7468. The probe refused fallback. The peer recorded 499 with partial usage. |
| spark-3eb0 | Low | Held while the node was drained. |

The two complete gateway counts match the 368-token prediction for
spark-7468. Only one has a retained client usage report. The 364-token
prediction for spark-3eb0 remains unconfirmed. The primary refusal and
peer disconnect show why HTTP headers alone cannot establish completion.
The live service used the ordinary fleet route. The proposed counted
route is still undeployed. Keep admission disabled until both patched
tokenizer endpoints pass the full matrix.

## Packaged tokenizer candidate, 25 December 2026

Both DGXs independently rebuilt vLLM 3hstokenize from the pinned 2hsdefault
wheel. Both produced the same wheel SHA-256
`ae7a42730dabd790aa7404d63cef86022011d844be299c4a517871247e85dd85`
and the same wheelset declaration beginning with `16fca853d504`.
Each isolated GPU-free renderer loaded the extracted candidate ahead of the
base dependencies and answered all 24 loopback HTTP tokenizer requests.
Both test servers were shut down. Serving installations remained unchanged.

The [comparison records](tokenizer-candidate.jsonl) join the original request
digests to both HTTP counts, the earlier normalized predictions and available
usage. All 24 candidate counts were identical across hosts and matched the
normalized values. The 21 saved client reports agreed. One additional case
agreed using time-correlated gateway accounting only. For the two missing
spark-3eb0 mandatory comparisons, 364 is still a tokenizer result without
an independent generation usage report.

The candidate gateway helpers used both renderers with a temporary local
test policy. Both hosts passed 24 zero-room refusals, 24 reductions to the
remaining 256 tokens and 24 unchanged output limits of 512, or 144 checks
in total. This exercised counting and admission without generation. The
full production route, including live usage settlement, remains unqualified.
No new generation requests were sent during this packaging pass.

## Completion after spark-3eb0 reopened, 25 December 2026

**All 24 candidate counts agree with observed input usage.** The
[resumed probes](token-parity-resumed.jsonl) close the two missing
comparisons above. Join their digest to replacementDigest in the
[packaging checkpoint](tokenizer-candidate.jsonl). This gives 23 client
usage reports and one gateway-only comparison. The earlier interrupted
attempt remains in the supplemental records.

Both requests used the Mistral 5 Nano evaluation profile through the fleet
with a 256-token output cap. The default case was an explicitly authorized
replacement. The low case was previously unsent. Both returned node-1
without fallback and finished with tool_calls. Each edit_batch passed
Forge's plan parser. No operation was dispatched. Each digest matched its
local disclosure attempt and HTTP 200 confirmation. Time-correlated backend
usage matched both streams.

| Effort | Predicted input | Reported input | Output | Reasoning within output |
|---|---:|---:|---:|---:|
| Default | 364 | 364 | 159 | 95 |
| Low | 364 | 364 | 83 | 18 |

These two requests used 970 tokens. They tested prompt parity against the
existing serving deployment. The packaged tokenizer and counted gateway
still need an end-to-end canary before enabling production discovery.
The two samples do not establish comparative engineering effectiveness.
