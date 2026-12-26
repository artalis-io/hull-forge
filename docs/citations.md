# Checking source references

Forge preserves the model answer and reports a separate check against the selected source and overlay at answer time. A verified line means that the span exists. It does not verify the surrounding assertion. A file missing from the selection contradicts a claim about this selection only. Forge makes no claim about the rest of the checkout.

| Form | Scope |
|---|---|
| A file path in backticks | Membership in the selection |
| `src/a.ts:22` or `src/a.ts:22-25` | One-based span, including the last line |
| `src/a.ts:22#def=render` | Lexically indexed definition |
| `src/a.ts:57#call=render` | Possible call expression in the index |
| `` src/a.ts:57#quote=`render(a)` `` | Literal substring in the cited span |

MCP `forge_search` hits and project `read` results with enough room include an `evidence` reference. Copy the full value verbatim. It includes a SHA-256 digest binding the path, revision, full content and span. Special path characters are percent encoded. A different file, edit or reassigned line invalidates the old reference. A digest is reproducible and does not prove who issued it.

Checks report `verified`, `contradicted` or `unverified`, plus a reason. The index covers selected JavaScript, TypeScript, C and header syntax. Ambiguous syntax, stale indexed reads and unsupported languages can remain unverified. No compiler-level call resolution or semantic verification is implied. The answer parser checks up to eight recognized references and flags truncation. It recognizes ordinary relative paths with extensions and simple line syntax. It does not parse arbitrary prose, infer a relationship from adjacent text or silently relocate a claim.

Caller checks require a simple assignment or return expression. Bare invocations can resemble interface members and remain unverified. Files containing a bare carriage return lack an unambiguous line convention across these tools, so Forge withholds span evidence for them. After a rollback, rejection or indexed source change, stale checks become unverified when queried. The prior answer stays intact.

The TUI shows source checks after a completed answer. Headless and editor clients receive an optional `citations` object. Delegated workers check the returned summary against their final overlay. Truncated summaries are excluded because clipping can change a line number or remove a binding. Only summary and patch grants expose those checks. A status-only grant withholds them. A result too large for MCP retains bounded metadata and reports truncation. No source excerpts are added by validation.
