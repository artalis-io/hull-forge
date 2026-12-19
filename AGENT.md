# Working on Hull Forge

Read [README.md](README.md) for the pilot scope and [docs/roadmap.md](docs/roadmap.md) for the status of each phase. The P3 disposable job contract is agreed but the runner is still pending. The implemented runtime is Hull 0.30.3 with erasable TypeScript and explicit type imports.

## Find the change point

| Concern | Files |
|---|---|
| Offline entry and capability grants | `app.ts` |
| Outbound entry and CLI | `qualification/herding.ts.in`, `lib/live.ts` |
| Interactive commands and display | `lib/interactive.ts` |
| Compaction and regression tests | `lib/context/compact.ts`, `tests/test_compaction.ts` |
| Turn state, cancellation and token budgets | `lib/agent/engine.ts`, `lib/protocol/`, `lib/context/budget.ts` |
| HTTP, wire decoding and stream validation | `lib/providers/herding.ts`, `gateway.ts` and `response.ts` in the same directory |
| Approvals, dispatch and native reads | `lib/policy/read.ts`, `lib/tools/dispatch.ts`, `lib/execution/native.ts` |
| Session events and recovery | `lib/sessions/journal.ts`, `lib/sessions/recovery.ts`, `lib/sessions/sqlite.ts` |

## Preserve the boundaries

- Keep the root manifest offline. Stage HTTP and SSE through the separate Herding Sparks profile. Use Hull modules for runtime I/O. Avoid Node dependencies and host process fallbacks.
- Validate provider data before dispatch. Preserve call IDs, result ordering and terminal framing. Never replay a partial response or an operation with an uncertain outcome.
- Keep the fixture path, byte limit and approval scope consistent across policy, dispatcher, backend and manifest. Exercise denial and cancellation alongside success.
- Keep credentials out of arguments, logs, fixtures and commits. Treat transcripts as potentially sensitive. Live trials require an approved endpoint, data scope and operator authorization.

## Check the work

Run from the root of a trusted checkout.

```sh
hull test .
sh qualification/sse.sh
sh qualification/smoke.sh
./qualification/herding.sh
sh qualification/sessions.sh
sh qualification/hs-session.sh
git diff --check
```

Add agent regressions to `tests/test_agent.ts` and injected gateway tests to `qualification/test_herding.ts.in`. The latter runs in a staged profile. For strict checking, generate declarations with `hull types` and run a native TypeScript compiler with `tsc -p .`. Hull erases types during assembly.

Keep generated binaries, declarations and databases out of commits. Preserve historical evidence under `docs/evidence/`. Document the platform, exact scenario and observed limitations when adding qualification results. Distinguish locally rerun checks from previously recorded trials.
