# Standalone hardening · H1–H8

## H1 · Architecture findings

| Finding | Change | Remaining limit |
|---|---|---|
| Capture and overlay storage independently enforced identical size constants. | Both consume snapshotLimits and fileLimit. Instruction recognition and precedence share guidanceNames. | The baseline still covers selected files only. |
| Repository navigation and instruction inspection need the same results at the CLI and inside sessions. | Both invoke pure snapshot queries. The CLI handles capture, the interactive session supplies the live overlay, and neither query path needs a provider. | Results cover selected paths. No compiler or package resolver runs. |
| Read limits could diverge from cache keys. | Normalize the requested limit in the tool plan, then check the requested revision before cache lookup. | A page can end early at the 4 KiB result limit. |
| The development job client has no general native backend. | Keep job submission separate from inspection, approval and external reports. | Build–test–repair remains blocked on Hull. |

## H2 · Large instructions

From a Hull checkout, inspect selected files locally before any inference.

```sh
forge --include AGENTS.md --include examples/todo/CLAUDE.md --include examples/todo/app.js \
  --instructions examples/todo/app.js

forge --include AGENTS.md --include examples/todo/CLAUDE.md --include examples/todo/app.js \
  --allow-write examples/todo/app.js --context 32768 --project-tokens 24000 --list
```

The first command reports the [selected guidance hierarchy](standalone-s2.md#s26--find-identifiers-without-inference), bytes, revisions and up to 128 ATX headings per guide. Fenced examples are skipped. The second previews the estimated system and instruction allocation, excluding tools, automatic sources, task and history. Neither contacts a provider. Use only a context window supported by the deployment for live tasks.

Recognized instruction names allow 64 KiB each, ordinary files 32 KiB. The total stays at 256 KiB. Include ancestor guides explicitly. A checkout can contain guides that are too large or outside the selected paths. Forge cannot enforce instructions it never received.

Set --project-tokens for a new session to reserve a larger maximum for project messages. It includes the root and selected ancestor guidance for writable files in full, even with temporarily read-only tools. The estimate must be at most 32,768 and fit within context minus output. The default remains the smaller of 2,048 and one quarter of the context window. Required guidance fails with instructions_too_large if it will not fit. No heading selection or summary silently replaces mandatory text. The project configuration is checkpointed. On resume repeat the selection and grants, omit --project-tokens and use /context to inspect included paths. The actual provider context limit still applies.

## H3 · Local queries

Use --definition NAME, --references NAME or --callers NAME alongside --include paths. For files, --dependencies FILE lists static import or include sites and --impact FILE lists direct reverse edges. Each has an idle-session equivalent such as /callers requireSession or /instructions src/a.ts. CLI queries read the captured baseline. Session queries follow the current overlay.

These are case-sensitive lexical hints for JavaScript, TypeScript and C. References exclude recognized definitions. Callers are call sites. Common strings and comments are masked. Complex declarations, aliases, macros, template expressions and multiline imports can produce missed or ambiguous results. Dependency queries recognize simple single-line imports, re-exports and C includes. Unresolved specifiers return null. Results stop at 64 hits with a total and truncation flag. Use --locate to include literal matches in comments and strings.

### Native checks on pinned samples

| Source | Symbol | Definition line | References | Calls | Selected guidance bytes |
|---|---|---:|---:|---:|---:|
| Forge 6d11276 | projectContext | 42 | 2 | 1 | 776 |
| Hull e102c1e85 | requireSession | 124 | 7 | 7 | 61,373 + 1,604 |
| Keel 10fad338 | kl_malloc | 18 | 3 | 2 | 14,055 |

Forge used AGENT.md, CLAUDE.md and lib/project/{context,prepare}.ts. Hull used the example selection above. Keel used AGENTS.md, include/keel/allocator.h and src/{allocator,datagram_slots}.c. Compared against the selected source lines, these queries found all three expected definitions and ten calls. Impact found prepare.ts importing context.ts at line 6 and allocator.c including keel/allocator.h at line 10. The full Hull and Keel guidance previews required an estimated 17,433 and 3,799 tokens respectively. These checks cover local inclusion and navigation. Model adherence remains untested.

## H4 · Read pages

--read-lines N caps the read tool at 1–100 lines for this invocation. Repeat it on resume. The default tool contract is unchanged. With this option the model can pass the previous revision with next_offset as the next offset. A stale revision is refused even when the new page is cached. Without a revision, the tool reads the current overlay. Lines are never silently split. An individual oversized line can still fail.

The [offline measurement](../qualification/read-pages.ts.in) compared default pages with a 12-line cap starting at each definition above. It checked the joined results against every source line from that offset to EOF. To reproduce, copy lib and the measurement entry as app.ts into a temporary directory, place the pinned context.ts, app.js and allocator.c files under samples/ there and run hull app.ts -d :memory: from that directory.

| Sample | First page bytes, default / capped | Full suffix bytes, default / capped | Calls, default / capped |
|---|---:|---:|---:|
| Forge | 3,664 / 1,334 | 3,664 / 3,870 | 1 / 6 |
| Hull | 3,966 / 420 | 12,814 / 13,822 | 4 / 28 |
| Keel | 438 / 438 | 438 / 438 | 1 / 1 |
| Total | 8,068 / 2,192 | 16,916 / 18,130 | 6 / 35 |

A smaller first page saved 72.8% of tool-result bytes. Reading all remaining lines cost 7.2% more bytes and 29 extra calls. The Hull sweep alone would exceed a standard turn. Keep the cap opt-in for targeted reads. This measures UTF-8 result content, excluding inference and transport overhead. No live optimization campaign ran.

## H5 · Terminal review

At idle, use `/sessions QUERY` followed by `/pick N` to open a numbered result read-only. Numbers refer to the displayed IDs and expire on session switch. Use `/resume ID --allow-write PATH` for fresh edit grants. `/next` and `/prev` cycle through pending files. Only a full `/diff` enables `/approve`. Reopening a pending proposal requires another full review.

`/status` displays the objective, remaining turns, open obligation count, pending spans and usage since entering this session in the current process. The live header shows reported input and output tokens. Unreported requests include outstanding requests until usage arrives. This is a segment meter. It cannot infer missing usage or the provider's account balance.

Scripted checks cover selection, review and recovery. The pseudo-terminal test covers steering, queued follow-up, cancellation and return to line mode. Daily usability with live models remains open.

## H6 · Continue an engineering task

After turn 16, approve or discard any pending changes. Use the same checkout, selection, endpoint, provider and model with a fresh prompt and any required write grants.

```sh
forge --carry SESSION --include src --allow-write src/a.ts "Continue the remaining checks"
```

The new ID links to the source ID. The original task, observations, approved overlay and deployment pin carry forward. Source selection and the symbol map start from approved content. Guidance and resources continue to come from the baseline. Earlier conversation, undo history, external exchanges and grants stay behind. The original session remains available. Use `--resume` for ordinary interrupted work. Carrying a task explicitly starts a new 16-turn allowance. It never occurs automatically.

The [continuity test](../qualification/test_continuity.ts.in) executed 100 scripted turns across seven SQLite sessions, reconstructing the agent and reopening the store on every turn. It checked the approved change, objective, constraint, evidence and unresolved obligation, with 25 manual compactions. Each serialized checkpoint stayed below 256 KiB for this small fixture. This bound excludes SQLite history and process memory. Separate SQLite tests cover legacy indexing, process reopen and a killed writer. The 100 turns ran in one process.

## H7 · External repair control

Follow the [exchange instructions](standalone-s2.md#s25--exchange-local-verification-records). Importing a failure leaves the diagnostic local. Review it for disclosure before sending `/verify repair OPERATION`. That command submits the diagnostic, exit code, recipe and overlay digest to the current session provider in a normal turn. The diagnostic can persist in conversation history. The operation must match a current failure with no pending edits, a remaining turn and a write grant. Forge saves consumption before requesting inference. A failed turn can consume the handoff. A new check requires a fresh export. Provider retries within a turn still follow ordinary transport rules.

The [offline historical replay](../qualification/repair-replay.ts.in) used the [frozen source](evidence/standalone-live-2026-12-20/pre-review.sha256) for compatible.ts and chat.ts. The external three-discovery regression saw two echo probes and failed (38/39). The scripted provider supplied the known correction. The driver reviewed and approved the overlay, exported a Git patch and requested a second check. An independent application of that patch to a temporary copy passed 39/39. A fresh process imported the result as reported_pass. No model solved the defect in this control. Reports remain unauthenticated operator observations.

| Record | SHA-256 |
|---|---|
| Selected baseline | `c720f0f002d0cefefbc9f80b89a4939d33c28ea911e3b51adb995487b6016383` |
| Approved change set | `fcf3388b90005c832423855fa83e1306466cb69970e6e4164cda3e4054bf9683` |
| Git patch | `e054f9d934113d233ca11a1bc47bb49f0abc79ac06843e099908c9d81b16ca0f` |

To reproduce, copy lib and the replay entry as app.ts into a temporary directory. Put the two original files under historical/lib/providers there. The chat file matches f469180. For compatible.ts replace the catalog method in f469180 with the single line `    protected async catalog() { return this.configured; }`. Verify both frozen hashes. Run each phase from this directory using the same fresh database. Use the first operation ID after observing the failure and the second only after applying and independently checking the patch in a separate copy of the historical test tree. The driver encodes the expected outcomes. It has no execution grant.

```sh
hull app.ts -d record.db -- start
hull app.ts -d record.db -- failure FIRST_OPERATION > repair.patch
hull app.ts -d record.db -- pass SECOND_OPERATION
```

## H8 · Native Linux checks

The [CI matrix](../.github/workflows/ci.yml) verifies the Hull 0.30.3 download checksum, stages the standalone source, runs the staged tests, builds the executable and records its SHA-256 on native Ubuntu ARM64 and x86-64 runners. It exercises repository selection, symbol lookup and refusal of a parent path in a separate directory. It publishes no binary. Linux terminal behavior and live inference need separate qualification.

Local Docker Desktop with LinuxKit 5.10.104 failed at Hull's TypeScript plugin on both architectures. The x86-64 attempt used emulation. The macOS cross-link attempt also failed. Neither attempt counts as a successful Linux run.
