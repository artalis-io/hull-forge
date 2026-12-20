# Fixed-history replay of the S2 comparison

**Keep both options experimental.** Replaying the same 49 task requests with planning and reuse reduced serialized input by 13.45%. In the [live trial](s2-matched.md), the planned arm generated longer histories and used more reported tokens. This offline analysis holds the observed actions fixed. It cannot determine which feature, model variability or other conditions caused those extra requests.

## Measurement

[Per-session byte counts](s2-replay.json) · [Offline Hull entry](../../../qualification/s2-replay.ts.in) · S2 commit `6d11276d161b075cf8697825fbf32928acd57437`

Each row holds the task prompt, observed assistant and tool messages, tool schema, output cap and overlay state fixed at each historical request boundary. Columns show UTF-8 bytes for the complete serialized chat request body. They exclude transport headers, responses and the eight invariant echo probes (3,184 bytes). Each session appears in every column, including suspended sessions. Longer histories contribute more bytes.

| Origin of histories | Requests | Neither | Duplicate reads only | Reuse only | Planner only | Both |
|---|---:|---:|---:|---:|---:|---:|
| Control | 20 | 283,848 | 283,848 | 270,412 | 245,922 | 244,962 |
| Planned with reuse | 29 | 575,739 | 575,739 | 497,181 | 503,798 | 498,998 |
| Total | 49 | 859,587 | 859,587 | 767,593 | 749,720 | 743,960 |
| Reduction from neither | | | 0% | 10.70% | 12.78% | 13.45% |

- **Duplicate reads only** replaces repeated successful results for identical read arguments with an earlier call reference in the same request. No representation was shortened by this rule.
- **Reuse only** also allows exact matching spans in full project source at the recorded revision. Those references account for all 91,994 bytes saved in this column. The original journal remains intact.
- **Planner only** selects excerpts from automatic sources and removes stale source and symbol map entries. Explicitly selected guidance was identical under both configurations. This mechanism can remove information.
- **Both** saved 115,627 bytes. Reuse added only 5,760 bytes of savings on top of planning, all on the two rename histories. Some full source anchors disappear when planning selects excerpts or removes stale entries. The separate savings cannot be added.

The planned explanation history alone was smaller with reuse only (236,861 bytes) than with both features (241,017 bytes). No token, cache, latency, noninterference or engineering equivalence claim follows from byte counts.

## Integrity checks

The replay matched each original arm against its stored disclosure receipt, including SHA-256 and exact body length for 49 task requests and eight probes. It replayed the successful exact edits in memory and verified all eight final overlay snapshots. No recorded command or model was executed. There were no compactions in these sessions. The entry rejects unsupported histories. A changed task receipt digest and a changed final file revision independently caused refusal before results were emitted. A clean repeat produced byte-identical measurements.

## Local reproduction

The private, closed campaign database is required. Keep its contents and the temporary files local. Use the reviewed S2 source, this qualification entry and the original run labels. The following commands assume a trusted checkout, a consistent standalone database copy at $CAMPAIGN_DB and an installed Hull runtime. The export contains source and session history. Only the aggregate JSON belongs in the evidence directory.

```sh
set -eu
umask 077
stage=$(mktemp -d)
cp -R lib "$stage/"
cp qualification/s2-replay.ts.in "$stage/app.ts"
cp docs/evidence/standalone-live-2026-12-20/s2-matched.jsonl "$stage/runs.jsonl"
sqlite3 -readonly -json "$CAMPAIGN_DB" "
  SELECT json_extract(r.receipt,'$.runId') AS run, p.payload,
    (SELECT json_group_array(receipt) FROM
      (SELECT receipt FROM forge_disclosures_v1
       WHERE flow='@standalone' AND step=p.id ORDER BY seq)) AS receipts
  FROM forge_project_v1 p JOIN forge_runs_v1 r ON r.id=p.id ORDER BY r.rowid
" > "$stage/events.json"
(cd "$stage" && hull app.ts -d :memory:) > "$stage/replay.json"
cmp "$stage/replay.json" docs/evidence/standalone-live-2026-12-20/s2-replay.json
```

## Next gate

Freeze Forge feature expansion and defer further live optimization. The next dependency is Hull's opt-in development execution capability. Keep its hardened execution profile unchanged. Once available and separately authorized, repeat the historical repair with the same direct Qwen deployment, pre-review files, task, initial B1 envelope and independent three-discovery regression. Keep planning and reuse off in the primary control. Record verification failures, repair attempts, independent acceptance and all inference and execution costs separately.
