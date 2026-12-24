# Standalone S2 operator guide

These first slices work with the standalone [CLI](standalone.md). The [roadmap](roadmap.md) tracks the remaining acceptance gates. They require no changes to Hull.

## S2.1 · Atomic overlay edits

For example, with a configured endpoint and two selected files, start a session with

```sh
forge --batch-edits --include src/a.ts --include src/b.ts \
  --allow-write src/a.ts --allow-write src/b.ts \
  "Use edit_batch to replace the unique oldName in each file with newName."
```

The optional model tool takes an object with an edits array of 1–16 exact replacements in existing files. The serialized arguments for a provider tool call must also fit within 4,096 characters. Each item has path, revision, oldText and newText. Use the revision returned by read. Every oldText must occur exactly once in the original revision. Replacements on the same path must share that revision and cover disjoint spans. They publish one new revision per changed file. A missing grant, overlapping span, stale revision, ambiguous match, ineffective edit or size failure rejects the entire operation. Existing single-file tools remain available. Providers must support nested tool schemas to use this option.

Atomicity covers one in-memory operation. Other calls in the same turn are separate. Use /diff to inspect pending edits, /undo for the last editing turn and /approve to save approval. No checkout files change. Use --export for a reviewed Git patch.

## S2.2 · Manage a task across sessions

At the idle prompt, try the following commands.

```text
/plan Identify callers
/plan Update both definitions and callers
/constraint Keep the public API stable
/obligation Run the regression suite
/done 1
/blocked Waiting for independent verification
/progress
```

/plan shows numbered steps. /reopen 1 reverses a completion and /unblock clears the blocker. These are operator annotations. They neither stop inference nor resolve verification obligations. Use /resolve NUMBER separately for obligations. /task and /progress include the current overlay digest and pending turn count.

Plan and blocker text enter model context with other task notes. Keep secrets out of them. The task is checkpointed independently of conversation summaries. Use --resume with the same repository selection and provider to continue.

## S2.5 · Exchange local verification records

Use the idle prompt after reviewing and approving the overlay. An unchanged baseline can also be checked. Run /verify export forge-tests to issue a fresh request. Copy the request object from the display. A new export replaces the current exchange. The recipe is an operator label and is never executed by Forge.

Supply the baseline files and exported patch separately to a trusted verifier. The baseline identifies the selected files only. The overlay digest identifies Forge's structured change set. Neither identifies a complete Git tree. Independently validate the checked files and recipe before relying on any result.

Return the six request fields unchanged, with result, exit and diagnostic added. Replace the illustrative values with the actual request fields and observed result.

```text
/verify import {"version":1,"session":"SESSION","baseline":"BASELINE","overlay":"OVERLAY","operation":"OPERATION","recipe":"forge-tests","result":"failed","exit":1,"diagnostic":"Expected two callers, found one"}
/verify
```

Use passed with exit 0, failed with exit 1–255 or interrupted with exit null. Diagnostics must be a single line of at most 2,048 characters and the command payload must fit within 8,192 characters. One request accepts one report. A session switch, pending changes or a different approved digest prevents using a mismatched report.

For a failed check you can replace `"diagnostic":"…"` with `"output":"compiler warning\nexpected two callers\nfound one"`. Supply only one field. Remove secrets and terminal escape sequences before import. The same command limit applies, including JSON escaping. Forge flattens line breaks and tabs, rejects remaining control characters and stores a single diagnostic in the report. When normalized text exceeds 2,048 UTF-16 units, Forge refuses the import with `select_failure_diagnostic` and leaves the request open. Select the failing assertion and relevant context from the full log and resubmit using `diagnostic`.

The latest exchange stays in local session storage. --review exposes only its status. A matching report is an untrusted observation. It cannot grant permissions, clear obligations or establish acceptance. Inspect the diagnostic and use `/verify repair OPERATION` only if its contents may be sent to the session provider. Alternatively compose your own prompt with approved details. Review the new diff and export a fresh verification request. See the [handoff contract](standalone-hardening.md#h7--external-repair-control). No diagnostic is automatically forwarded.

Automated verifier authentication, independent grading of a real repair and host execution remain open. No VM isolation is implied.

## S2.3 · Inspect the context plan

Pass --plan-context on each invocation, including resume, to enable the experimental planner. Use /context at idle to see selected guidance, automatic files, omissions, symbol count and estimated project input before and after planning. Estimates divide serialized character counts by four. They exclude conversation, task state and tool schemas. Live token savings and engineering acceptance remain unmeasured.

The planner includes guidance found in the selected ancestor directories of writable files. Include those instruction files explicitly when selecting individual sources. Required instructions must fit the project budget. The planner can shorten an automatically selected file longer than 1,024 characters to an excerpt around the strongest prompt term match, up to five lines on either side. An excerpt includes its first line and revision. Use read for the complete surrounding code.

After edits, the planner drops stale source messages and withdraws the initial symbol map while changes are present. It keeps baseline instructions. --reuse-reads is a separate option. Excerpts cannot serve as full-file references for deduplication.

## S2.4 · Review a session

/status shows the next unfinished step, blocker, remaining turns, open obligation count, suspended state, external check status and pending file spans. Span lengths include intervening unchanged lines. /diff PATH previews a single pending file without granting approval. Review all changes with /diff before /approve. During a live turn, the terminal shows completed and failed or denied tool counts. Enter steers the turn, /follow TEXT queues a follow-up and Ctrl+C cancels.

## S2.6 · Find identifiers without inference

```sh
forge --locate projectContext --include lib/project/context.ts --include lib/project/prepare.ts --include CLAUDE.md
```

This command returns JSON before provider setup. Use /locate NAME at idle to search the current overlay. Both list up to 64 case-sensitive whole ASCII identifier occurrences with one-based lines and UTF-16 columns. These include comments and strings. The separate JS and TS declaration hints are lexical and limited to 16. C receives occurrence locations only.

Each hit lists guidance available in the selection from root to the file's directory. At each level the first match wins in this order — AGENTS.override.md, AGENTS.md, AGENTS.MD, CLAUDE.md, CLAUDE.MD, AGENT.md. Only files inside the selected snapshot can appear. A listed path does not establish that the model followed its instructions.

### Offline navigation checks

The native executable searched the following files from Git archives. All 12 reported line and column pairs matched independent whole-word searches of these ASCII samples. The guidance column records the winner for each hit.

| Revision | Selected files | Identifier | Hits | Guidance |
|---|---|---|---:|---|
| Forge eb7737f | lib/project/context.ts, lib/project/prepare.ts, AGENT.md, CLAUDE.md | projectContext | 3 | CLAUDE.md |
| Hull e102c1e85 | examples/todo/app.js, examples/todo/CLAUDE.md | requireSession | 8 | examples/todo/CLAUDE.md |
| Keel 10fad338 | src/allocator.c, AGENTS.md | kl_malloc | 1 | AGENTS.md |

These are scoped smoke checks. Hull's root AGENTS.md exceeded the per-file capture limit and was outside the example selection. Keel's AGENTS.md fits capture but exceeds the default project context budget. Neither large-file instruction delivery nor whole-repository coverage is qualified.
