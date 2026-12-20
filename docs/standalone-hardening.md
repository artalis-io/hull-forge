# Standalone hardening · H1–H4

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
