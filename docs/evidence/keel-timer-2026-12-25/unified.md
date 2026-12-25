# Unified read qualification

The [working tree manifest](unified.sha256) identifies the implementation over `66429c4`. Five files differ from [the earlier review](reviewed.sha256). The new read contract has local test evidence only. The previous independent review does not cover these changes.

The model sees one `read` tool. All project read profiles accept a revision with a path and return the existing page format. Headless engineering mode also offers a `reads` array for up to four compact ranges. Mixed shapes fail validation. C function navigation remains a range option. The old experimental `read_batch` name is absent from new schemas. Stored history is unchanged.

## Offline controls

On macOS ARM64 with Hull 0.30.3, the native suite passed 168/168 and staging passed 73/73. The compiled loopback tests, TypeScript and architecture checks passed. The new regression exercises ordinary and engineering profiles with and without explicit paging, including stale revisions, unknown fields and mixed arguments.

The [scripted replay](unified-offline.jsonl) used the same pin and prompt. The previous three path and revision arguments returned header lines 1–83, implementation 1–95 and tests 1–100 in the first round, leaving tools enabled on the next request. The four original range strategies retained their line coverage. This is a source and request-shape check with no generated edits. Input counts are estimates.

The earlier [replay source](replay.ts.in) describes the previous tool schema. To reproduce the new results from Forge on macOS, adapt a disposable copy as follows.

```sh
set -eu
d="$PWD/docs/evidence/keel-timer-2026-12-25"
r=$(mktemp -d)
cp -R lib "$r/"
cp "$d/replay.ts.in" "$r/app.ts"
cp "$d"/{oracle.c,prompt,frozen.sha256} "$r/"
mkdir "$r/work"
git -C ../keel archive 10fad338355998829987d9dd51244799fd4ef087 include/keel/timer.h src/timer.c tests/test_timer.c |tar -xf - -C "$r/work"
cd "$r"
sed -i '' 's/name:"read_batch"/name:"read"/; /const first = batch/i\
    const ordinary: Frame[] = [{kind:"delta",calls:paths.map((path,index)=>({id:"flat"+index,index,name:"read",args:JSON.stringify({path,revision:1})}))},{kind:"finish",reason:"tool_calls"},{kind:"done"}];
s/{originalOffsets:/{ordinary:[ordinary],originalOffsets:/
s/for (const page of JSON.parse(message.content)) {/const body = JSON.parse(message.content); for (const page of Array.isArray(body) ? body : [{path:paths[ranges.length], offset:1,source:body.lines.join("\\n")}]) {/
' app.ts
shasum -a 256 -c frozen.sha256
hull app.ts -d :memory: >results
cat results
jq -sce 'length==5 and all(.[];.state=="completed" and .maxInput<=12288)' results >/dev/null
jq -se 'map(.uniqueLines)==[278,392,509,319,177] and .[0].toolsAvailable==[true,true]' results
cmp results "$d/unified-offline.jsonl"
```

## Live result on 2026-12-25

**No proposal, no assignment acceptance.** One authorized Mistral 5 Nano attempt used the original prompt, three frozen paths and unchanged allowances on the evaluation profile at api.sparks.herdingsparks.ai. Same measurement and cumulative budget instrumentation, with retries disabled. The input hashes matched before and after the job. No frontier inference, deployment changes or live operator intervention occurred. The [receipt](unified-live.jsonl) records 33.447 seconds, 13,640 input and 1,609 output tokens including 1,118 reported reasoning tokens. All four requests settled with matching requested and served labels. Physical placement is unknown.

After the probe, the first tool-enabled response read implementation lines 1–95 and tests 1–100. The second read implementation lines 96–177, tests 101–200 and header lines 1–83. All five ordinary calls supplied revision 1 and succeeded. Coverage through tools was 460 of 601 lines. Multi-range and C navigation were not used. Three calls remained available under the tool-call cap, but the fourth request was reserved for text. The model gave a C function in prose, accurately reported incomplete work and attempted no edits.

### Separate diagnostic check

Outside Forge, the evaluator appended the model's exact fenced function to src/timer.c in a disposable archive at the frozen pin. The extracted function with final newline had SHA-256 `a4bda9a613d250f89d942b85b333474d4247defd2ae095fd06813b9c1649a6a2`. The unmodified timer tests passed 15/15. The evaluator supplied the missing declaration with C linkage via a forced include for the withheld C11 and C++17 consumers. Both passed. This checks the function under those conditions. The model delivered no header, documentation, tests or overlay. No checkout was modified. Do not count this as an engineering success.
