# Reusing visible source in engineering reads

Offline replay on macOS ARM64, Hull 0.30.3. We replayed both [counted timer runs](counted-live.md) through the same request projection with only lib/project/reuse.ts changed between f5375e1 and the candidate. Both used the same five ranges. The ranges did not overlap one another. The first page repeated the entire header already present in the trusted project projection.

| Serialized tool-message arrays per job | Committed reuse | Candidate |
|---|---:|---:|
| Before reads | 2 B | 2 B |
| After first read | 11,379 B | 8,654 B |
| After second read | 18,486 B | 15,761 B |
| Total | 29,867 B | 24,417 B |

Each job saved 5,450 bytes (18.25%). The [replay](counted-replay.ts.in) measures the JSON array of tool messages from chatBody, including framing. It excludes other messages, the probe and tool definitions. The [results](counted-replay.jsonl) cover the three engineering requests for each effort. The replay verified source reconstruction, page metadata and unchanged input history. The only substituted span was include/keel/timer.h lines 1–83 in the first read result, projected twice. Every request retained the full header in project context.

The candidate uses the existing opt-in --reuse-reads projection. The reference requires a matching path, revision, line count and exact source span visible in the same request. The original source returns when that anchor disappears. This test measures representation size only. Token counts, live behavior, cache effects and engineering acceptance remain unknown.

## Reproduction with private checkpoints

Use only the two matching single-session databases. Keep the temporary directory private and outside the checkout. The following commands run from the Forge root with DEFAULT_DB and LOW_DB pointing to closed, checkpointed databases. They extract only the inputs needed for replay. Never publish those inputs.

```sh
set -eu
umask 077
r=$(mktemp -d)
cp -R lib "$r/"
cp docs/evidence/keel-timer-2026-12-25/counted-replay.ts.in "$r/app.ts"
for arm in src low; do
    db=$DEFAULT_DB
    if [ "$arm" = low ]; then db=$LOW_DB; fi
    sqlite3 -readonly "$db" 'SELECT payload FROM forge_project_v1' |
        jq -c '{input:{files:.input.files,prompt:.input.prompt,context:.input.context},events:[.events[]|select(.type=="request" or .type=="message")|{type,message}]}' >"$r/run-$arm.json"
done
git show f5375e1:lib/project/reuse.ts >"$r/lib/project/reuse.ts"
(cd "$r" && hull app.ts -d :memory:)
cp lib/project/reuse.ts "$r/lib/project/"
(cd "$r" && hull app.ts -d :memory:)
```
