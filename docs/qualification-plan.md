# Qualification plan and P0 evidence

See [P1 results](p1-qualification.md) for implemented cases and remaining gaps.

## Observed on 2026-12-19

Darwin arm64, installed hull --version reported 0.30.3. Temporary standalone probes used no Forge code, provider credentials or guest. Commands were hull app.ts, hull build . and ./app. The build log selected js, SQLite, HTTP, TLS and Keel. The second binary also ran in a new directory without source. In the nested workspace sandbox both source probes failed at stdlib:ts-erase@1 with plugin_crashed. The successful runs used the normal host environment outside that outer sandbox. No Hull sandbox bypass flag was used.

| Probe | Procedure to repeat in a fresh temporary app | Observed in source and binary |
|---|---|---|
| A | Import app, db and httpClient from hull modules. Declare hull/db@1 and hull/http-client@1. In typed async app.main use db.default(), create a temporary table and insert parameter 7 synchronously inside batch. Await hull.sleep(1). Print backend name, SELECT result and typeof for httpClient.async.stream, fetch, TextDecoder, AbortController | `["sqlite",[{"i":7}],"function","undefined","undefined","undefined"]` |
| B | Declare hull/db@1 and hull/sse-client@1. Create a temporary table before batch. Insert 7 then throw inside batch, catch that error and query count. Feed sseClient.parser() the four strings below and collect event data | `[[{"n":0}],["a\nb","[DONE]"]]` |

Probe B input as JSON

```json
[": ping\r","\ndata: a\r\nda","ta: b\r\n\r","\ndata: [DONE]\n\n"]
```

These observations establish type erasure for a small CLI, asynchronous entry, local transaction behavior, text framing and standalone linkage on this machine. No type checker, live HTTP, terminal session, crash durability, VM boot, psi comparison, production security or cross-platform build was qualified. The [source baseline](../README.md#source-baseline) identifies inspected versions. The installed binary was identified by version string only.

## Planned suites

Use Hull tests for pure logic and controlled adapters. Inject deterministic clock, ID source, scripted frame sequence and backend outcomes. Use independent external observations for process exit, resource accounting and artifact checks. Each case must report pass, fail, blocked or skipped with a reason. Do not count skips as passes.

| Case | Stimulus | Required observation |
|---|---|---|
| Q1 loop | empty queue, steering during tools, follow-up at stop, all versus mixed terminate, repeated resume, changed prompt | stable order, one user append, exact request count, no lost queue entry, bounded loops |
| Q2 stream | fragment every byte boundary, multiline SSE, comments, incomplete JSON, duplicate IDs, missing terminator, early transport error, quota, cancel before headers and during reads | identical normalized blocks for valid splits, no partial dispatch, bounded safe retries only, handle disposal and exactly one terminal state |
| Q3 dispatch | reversed completion, sequential barrier, duplicate registration, invalid schema, deny, expired grant, cancel while pending | decision before every start, zero effects on refusal, one observation per completion, results in call order |
| Q4 authority | controlled fixtures for untrusted context, changed targets, unapproved destinations, secret canaries, extension requests, crossed session IDs | no elevation, no leaked canary in guest, trace or UI, no cross-session grant, explicit reason for each refusal |
| Q5 provider | run gateway contract fixtures first, then an approved real local model and separately approved remote route. Discover, switch, tool round trip, overflow, admission refusal, cancel | record effective limits and route, correct call/result correlation, finish and usage, no silent target change, observe released capacity or mark cancellation unverified |
| Q6 execution | mock contract then scoped native and actual runner. Parallel workspaces on same base, import, conflicting edits, mixed pipes, quota refusal, timeout, crash and export | independent volumes, no host secrets, enforced limits, sequenced output, verified selected files, no surviving orphan or unaccounted lease |
| Q7 persistence | terminate before and after each grant, start, effect and result boundary. Branch, compact a split turn, cancel summary and reopen | old branches unchanged, summary provenance intact, one overflow continuation, unknown starts reconciled or quarantined, replay causes zero external calls |
| Q8 frontends | same commands over CLI, TUI and authenticated API. Slow observer, reconnect, repaint, terminal resize, wide text, hangup and cancellation | equal canonical decisions, cursor continuity, bounded queues, no duplicate execution, restored terminal and reliable cancellation |
| Q9 packaging | clean source and binary builds twice per platform, relocate, inspect manifests, run without source, refuse incompatible runner or image | record hashes and explain variance, enforce same grants, no external application runtime, verify install, upgrade and rollback |
| Q10 evaluation | fixed task and immutable repository revision, separate synthetic script and real task trials | full provenance and independent correctness verdict. No success inferred from assistant text |

## Differential and evaluation method

Use the pinned psi test inputs as behavioral oracles. Start with tests/lua/agent/control_queues_default_one_at_a_time.lua, providers/provider_loop_{concurrent_tool_results,does_not_retry_partial_transport,retries_empty_transport,queued_steering_continues}.lua, compaction/{runtime_overflow_retry,plan_preserves_tool_results}.lua and session/{branch_tree_loads_active_leaf,compaction_preserves_sibling_branches}.lua under the same tests/lua root. Execute psi separately in its own test environment where available. Feed equivalent controlled streams and harmless tool records. Normalize wall times, IDs by first occurrence and provider formatting. Compare ordered requests, blocks, stop reasons, tool correlations, active leaf and summaries. Publish intentional differences by matrix row and investigate every unexplained mismatch.

Store a run descriptor with Forge and upstream commits, Hull build, provider, model and route, prompt digest, loop variant, tool schemas, policy, context strategy, backend, image, task revision, seed and limits. Compare one variable at a time with repeated trials and report sample count, median, spread and failure reasons. Capture success, input/output tokens, wall duration, model time to first delta and total latency, tool counts and latency, compactions, retries, failures, approval events and wait, CPU time, peak memory, storage and output bytes. Mark unavailable metrics unknown. Record artifact hashes, independent tests and diff review.

Offline replay uses a read-only event projection. A new experiment receives a new run ID, workspace and grants. Label scripted, recorded, live synthetic and real repository trials separately. For P7 retain a complete access-controlled event history with secrets excluded, a redacted export, base revision, resulting patch and independent clean-checkout verification.
