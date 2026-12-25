# Engineering mode review handoff

The [frozen inputs](pre-review.sha256) cover the standalone changes over `66429c4`, including the untracked C scanner and replay. Check with `shasum -a 256 -c docs/evidence/keel-timer-2026-12-25/pre-review.sha256` from the repository root. Exclude the unrelated roadmap and drafts.

## Independent checks requested

- Confirm opt-in scope, session grants, indexed-file freshness and the absence of new network or checkout authority.
- Exercise invalid and duplicate arguments, mixed valid and refused ranges, multi-byte source and repeated paths. Check the per-file and aggregate result ceilings and the original limits on other tools.
- Check C lexical hints against comments, literals, directives, multiline signatures, ambiguous names, stale revisions and function boundaries. Check that the distinction between navigation and verified evidence survives projection.
- Exercise oversized streamed calls, missing usage, interrupted delivery and malformed indices. Require no partial dispatch or unearned budget credit.
- Trace tool calls, completed items, dispatch rounds and usage into receipts. Check that no new source data enters accounting.
- Compare the [offline replay](README.md) with its stated scope. Report reproducible findings separately from limitations.

## Local preflight

On macOS ARM64 with Hull 0.30.3, the root suite passed 165/165 and staged checks passed 73/73. The standalone build, loopback checks, strict TypeScript check, 161-module architecture check and disclosure mediation checks passed. All four replay rows matched the saved file byte for byte. The pinned Keel timer suite passed 15/15 and the withheld consumer failed to compile against that baseline because the new API is absent.

These are local preflight results. Independent source review and a new live trial are separate gates.

## Independent review outcome

One independent Codex reviewer inspected the 20 files, reproduced two issues and cleared both fixes against the [final manifest](reviewed.sha256).

- The C scanner reported a leading attribute as a function. It now rejects multiple outer parameter groups while preserving nested callback parameters. Macro expansion and semantic analysis remain outside scope.
- Appending the inventory could exceed the project-message allocation. A 25-path indexed control produced an estimated 509 tokens against 128 configured. The projection now drops optional hints first, then rows or the whole inventory. Both indexed and materialized controls passed at 128. This is a serialized-size estimate.

The reviewer reported 173/173 tests in a disposable copy, including six independent controls. Local checks on the final files passed 167/167 native tests, 73/73 staged checks, strict TypeScript, 161-module architecture checks, disclosure mediation, the loopback executable and all four byte-identical replay rows. The independent controls were temporary. The final manifest covers the implementation and replay script. It excludes this report, trial receipts and the disposable measurement instrumentation.
