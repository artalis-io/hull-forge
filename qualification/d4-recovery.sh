#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# The operator supplies a consistent, private SQLite backup. Never publish it.
set -euo pipefail
umask 077
bin=${1:?absolute path to forge-mcp-recover}
source_db=${2:?absolute path to private D4 database backup}
[[ "$bin" = /* && "$source_db" = /* && -f "$source_db" ]]
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pin=0652a66dbd7db95e4b5c7091b42951127b8ce4f5
git archive "$pin" | tar -xf - -C "$work"
cd "$work"
cp "$source_db" replay.db
# Hull optimizes SQLite on shutdown. Only the disposable copy needs write access.
chmod 600 replay.db
root=b4888997a3f4157be6acf03eeb9a9d9eac3313994f4218b403c6f24a3939cca4
recover() {
  "$bin" --hull-d "$work/replay.db" "$root" "$@" lib/project/activity.ts tests/test_activity.ts
}
recover > first
digest=$(jq -er .digest first)
case "$digest" in
  d3400c400e32d40ea761fac9d734c413f9862a7b622889099cd3bb6cbe24f1b9)
    fingerprint=6cbcad49a9ccc35b393d095132dca83af352fdc97a4d124547884b1419f99f32
    impl=60b8fb33500c9a2161d06668d7df5096d66a01fbc56e3cb4f0f3f1a4ea50c2ca
    spec=4dcc822255a55d4355ab4b4845198c894c660dd4714c50a88305f987118f6854
    jq -e '.completionFailures==null and .terminalError=="incomplete_change_set"' first ;;
  5d9dc557542f9709be27a02087f255406293bda74a5e2a9ebe5fb07a5afa3345)
    fingerprint=15930e58891d6fd2e4bb402b051faf51e75d96d07e44ac6b5765fc8e9767824a
    impl=80e2e122e069b2384f00c7a9961618461d017015a9ef495b53e7715303f784b6
    spec=feff91b309103d7a37560c1551a9cd543769709f6b60812c7c234c3a5fd5a15a
    jq -e '.completionFailures==["invalid_completion_response"]' first ;;
  *) echo "Unexpected D4 fixture" >&2; exit 1 ;;
esac
jq -e --arg fp "$fingerprint" '.status=="recovered_private" and .files==2 and .overlayFailures==[]
  and .reviewState=="legacy_inspection" and .patchFingerprint==$fp
  and .delivery=="approval_required" and .acceptance=="verification_pending"
  and (has("patch") or has("changes")|not)' first
if recover --review "$fingerprint" > wrong 2> reason; then exit 1; fi
grep -qx review_unavailable reason
test ! -s wrong
recover --review "$digest" > inspection
recover --review "$digest" > repeated
cmp inspection repeated
jq -e '(.changes|length)==2 and .delivery=="approval_required" and .acceptance=="verification_pending"
  and (has("patch")|not)' inspection
# Lose a partial response. A fresh process must reproduce the whole result.
head -c 18 first > partial
recover > second
cmp first second
cp lib/project/activity.ts original
echo changed >> lib/project/activity.ts
if recover --review "$digest" > stale 2> reason; then exit 1; fi
grep -qx stale_baseline reason
test ! -s stale
mv original lib/project/activity.ts
recover > third
cmp first third
test "$(sqlite3 replay.db 'SELECT COUNT(proposal) FROM forge_tasks_v1')" = 0
test "$(sqlite3 replay.db 'SELECT COUNT(*) FROM forge_mcp_releases WHERE kind="patch"')" = 0
# Independently replay the two local review spans in the temporary pinned
# archive. Never take a destination path or command from the saved job.
for path in lib/project/activity.ts tests/test_activity.ts; do
  jq -ej --rawfile old "$path" --arg path "$path" '
    .changes[] | select(.path==$path) | . as $c |
    ($old | split("\n") | if .[-1]=="" then .[:-1] else . end) as $lines |
    ($c.firstChangedLine-1) as $start | ($start + $c.removedLines) as $stop |
    select($lines[$start:$stop]==$c.removed) |
    (($lines[:$start] + $c.added + $lines[$stop:]) | join("\n")) +
    (if $c.afterFinalNewline then "\n" else "" end)' inspection > candidate
  mv candidate "$path"
done
printf '%s  lib/project/activity.ts\n%s  tests/test_activity.ts\n' "$impl" "$spec" | shasum -a 256 -c -
hull test . > regression.log 2>&1 || { tail -12 regression.log; exit 1; }
grep -F '141/141 tests passed' regression.log
echo "PASS D4 $digest exact review spans, repeatability, stale baseline and withheld delivery"
