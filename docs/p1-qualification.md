# P1 headless qualification

19 December 2026 · Hull 0.30.3 · Darwin ARM64. P1 acceptance met for the bounded macOS pilot. Production deployment, live inference, durable recovery and guest execution remain unqualified.

## Implemented profile

- app.ts wires the scripted provider, memory journal, one-use approval, fixture backend and JSONL observer. It declares fs, encoding, time and UUID modules and one read path. No network host, child executable, environment, database API or filesystem write grant is requested. Source mode may still create Hull's default data.db. No Forge session data is written there.
- lib/agent/engine.ts owns the state graph and one active writer. Idle or completed enters preparing. Streaming can back off, dispatch, continue or complete. Cancellation moves through cancelling to cancelled. Failure and cancellation close this pilot session. Steering is checked before requests and before follow-ups at stop boundaries.
- lib/protocol and lib/providers separate typed messages, cancellation, frame validation, scripted input and pure gateway conversion. Provider requests are detached snapshots. Stream close runs on every exit. Only a successful terminal frame commits an assistant message. Deltas from a failed response remain diagnostic events. Reasoning text is excluded from session facts.
- lib/tools, lib/policy and lib/execution separate planning, approval and execution. Unknown tools and invalid parameters yield correlated errors. The sole real plan accepts exactly the simple JSON fixture path shape, with whitespace allowed. Escaped spellings and extra or repeated keys are refused. Provider call IDs cannot be reused within a session. The operator flag grants one named read. Session grants in the policy API are bound to session, backend, operation kind, path and byte limit. Revocation clears grants and invalidates outstanding decisions.
- lib/sessions/journal.ts is the explicit synchronous append and inspection port. Version 1 facts carry session UUID, per-session sequence, timestamp, turn and attempt. Operation IDs combine session, turn, attempt and call index. Proposed, approval_requested, authorized, started, completed, failed, denied and interrupted are separately visible. A known failure returns a tool error. A lost started result is uncertain and halts the turn. No automatic replay, re-execution or process restart recovery is provided.
- lib/context/budget.ts intersects served, physical, key and pilot limits. On a matching model and schema, measured usage anchors the next estimate with a heuristic tail. Otherwise estimate serialized messages and schemas. Reserve 32 tokens plus the selected output budget. The estimate is approximate. Unknown context or output capacity fails closed.

### Bounds and residual limits

16 turns per session, 12 rounds and 8 calls per turn, four overlapping calls per batch, 16 queued inputs, 8192 UTF-16 code units per user input. At most two retries per request with exponential 1 s and 2 s base delays. A longer declared delay is honored up to 60 s, beyond which the request fails. Retry requires an explicit retryable transport or admission failure with no partial output. No retry of tools.

Each response is limited to 2048 frames and 131072 serialized UTF-16 code units, with 4096 code units of arguments per call. The output request ceiling is 512 tokens, further clamped by discovery. Reject reported excess completion usage. P2 still needs raw wire byte limits, I/O deadlines and cancellation during connection setup. P1 cancellation detaches blocked waits. No generic timer forcibly terminates an uncooperative external adapter.

The native read checks file kind and size, reads the one literal path, checks actual size again and requires valid UTF-8. Install a trusted fixture under a trusted application directory. Approval binds to the path. File content can change. There is no compare-and-open guarantee against concurrent replacement. The synchronous filesystem primitive cannot be interrupted mid-syscall. In-flight interruption was exercised with a controllable backend. A real slow stream was simulated with a Hull timer for signal tests.

## Reproduction

```sh
hull types .
hull test .
sh qualification/sse.sh
sh qualification/smoke.sh
sh qualification/psi.sh /path/to/built/psi
```

For development type checking, run a native TypeScript compiler on tsconfig.json after hull types. The local check used the installed native Darwin ARM64 tsc from the adjacent Hull-VM development tools. No compiler or JS compatibility runtime is part of the application. The psi comparison requires only a separate test checkout at the [pinned revision](../README.md#source-baseline). It never executes inside Forge.

| Observation | Result |
|---|---|
| Strict no-emit TypeScript including tests | Passed |
| Hull regression suite | 27/27 passed, including authorities, stream errors, context, retry, cancellation, ordering, operation history and CLI |
| Isolated Hull SSE test | 1/1 passed with comments, CRLF and split Unicode text. This tests text framing, not network byte decoding |
| Upstream psi oracle | 8/8 selected reference cases returned their expected outputs. See [comparison scope](upstream-parity-matrix.md#p1-comparisons) |
| Approved source and standalone | All [27 normalized events](../qualification/approved.jsonl) identical across launch modes after replacing UUID and clock fields. Two user turns, three provider requests, one read of 35 bytes, two completed states. Relocated executable consumed changed fixture data |
| Denial | No started phase, no fixture content, denial propagated to provider |
| SIGINT and SIGTERM during delayed streaming | Both launch modes emitted cancelling then cancelled, exited 130 and started no operation. Automated smoke uses SIGTERM |
| macOS restricted outer sandbox | Blocked at TypeScript plugin startup |
| Linux ARM64 and x86-64 | Both signed-platform cross-builds linked. Both launches refused missing Landlock. Source execution blocked. See [investigation](build-environments.md) |

The independent psi oracle was built from unmodified tracked sources with Lua 5.4.8, argtable3 8137dff4, libcjson, curl and zlib. Build settings were REPL_EDITLINE=0, TUI=0, LUA_PKG_CONFIG=lua5.4 and CPPFLAGS=-D_DARWIN_C_SOURCE. This differs from upstream's default Lua 5.5 build. The comparison covers the selected observables on that build only. A preliminary run with --no-session failed the upstream durable-file assertion. The registered comparison runs with persistence in a temporary directory.
