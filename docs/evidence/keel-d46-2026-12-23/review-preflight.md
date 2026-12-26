# Corrective increment review handoff

The candidate includes the staged diagnostics and subsequent working tree changes against `28a411f8935a73ee6a8f1cdfa7605896e820ad8a`. All 34 candidate files were copied from the worktree and checked against a sorted SHA-256 manifest. Drafts, databases, binaries and this handoff were excluded. The manifest digest is `78f6f836cecd20bd60e6abf213d7560e3c4c4a507cddf2bc980ecf2ed7e47d70`.

These are author-side offline controls on macOS ARM64. Independent review, contributor sign-off and live requalification remain open.

## Admission blocker

`lib/delegation/queue.ts` checks the task identity, prompt digest and lifetime job count. The grant in `lib/services/jobs.ts` does not express an absolute admission deadline or durable grant revocation. The timeout in `lib/delegation/budget.ts` starts with execution. The disclosure receipt store separately checks host, model and policy revision at reservation and attempt.

In an in-memory database, register a one-task grant with a 100 ms execution timeout and an approved prompt. Confirm a changed prompt and a changed request ID both return `task_not_authorized`. Call `receipts(...).revoke(host, model, 1)` for that worker destination, wait more than 100 ms and submit the approved pair twice. Reopen the queue and call `take()` from both handles. Both submissions returned queued, and exactly one claim succeeded. The control stopped before worker execution. No inference or external request was attempted.

This demonstrates the distinction between queue admission and the later disclosure restriction. It does not show that an expired grant was reused, since no queue expiry exists. Do not treat cancellation of an existing task as revocation of future work.

Before qualification, define the expiry and revocation boundary for a registered grant. Require durable refusal at new admission, claim of pending work and continuation, including reopening a database. Preserve authorized inspection of prior results and the existing per-request disclosure checks. Verify that a duplicated ticket cannot produce a second claim. Document what happens to an already-started job.

## Additional controls and reviewer checklist

- Exercise Codex tool approval separately from worker authorization. Check default denial, changed prompt, changed request ID, incorrect grant binding, restart, duplicate submission and unchanged release policy.
- Rebuild from the frozen source and run `recover.sh` against private copies of both Keel records. For each, use the exact recovered digest with request ID `refactor` on queue `real`. Both calls returned `proposal_unavailable` and the patch release count stayed zero. Both private reconstructions matched their previously recorded file hashes. Verify outstanding engineering obligations and refusal on altered source, interrupted claim or incomplete file coverage.
- Prepare an overlay in which only the implementation changes and a header is read-only. Check the digest, revision and lexical hint update. The preflight saw the new symbol, refused a header edit, returned `outside_selection` for an unavailable read and retained the synthetic path only in the opt-in path receipt. Independently inspect result projection and confirm that the optional diagnostic table is never used as a model input or MCP result source.
- Keep the existing MCP6 accounting intact. Retain the accepted A result and the failed B and C attempts. Future successful runs and cumulative qualification totals require separate reporting. Do not start live trials during review.
