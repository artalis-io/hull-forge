#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Read trusted, consistent backups. Run only the two previously reviewed candidates.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
bin=${1:?absolute path to forge-mcp-recover}
keel=${2:?absolute Keel checkout path}
saved=${3:?absolute directory containing both operator backups}
[[ "$bin" = /* && "$keel" = /* && "$saved" = /* ]]
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
id=7e25d5adc4b0d46e1081f2e548c11d57e16438b6d0a86ffa35eafd6484a9b4c1
files=(include/keel/keel.h src/version.c tests/test_version.c)
recover() {
  "$bin" --hull-d "$PWD/control.db" "$id" "$@" "${files[@]}"
}
for attempt in initial resumed; do
  mkdir "$work/$attempt"
  cd "$work/$attempt"
  git -C "$keel" archive 10fad338355998829987d9dd51244799fd4ef087 "${files[@]}" | tar -xf - -C .
  if [[ $attempt = initial ]]; then
    cp "$saved/jobs.db" control.db
    digest=91660b52e3125a8dcd68788616d45b96dd1644a80a499709ac6afaa2372005f3
    hashes=(2d7fafad40abff2ba3b51fb4f78dab67c6eebcfe4dc768be8e9d10900de8ff67 c458f1895b2c76d03d454fedd2950336edc960a4b266279f7cccc31b4d9e3c0e 94214633d7681b60d3230beddd8f956e2daacecd9dd1e25e51cddd79130526c7)
  else
    cp "$saved/resumed/jobs.db" control.db
    digest=bcbed4709aa6083232f8f9704d0b2df72caf9baba7e85996e3a73d92e5bb248b
    hashes=(c9e2195c16836c5f8cd55f0f68931b2842ded5158a7850532742d333649f5d3d 8dab9ce0cfd79ac9fd403f06969bd289b22d46cf5c8bc7a56d22895de04e5f40 9f76db9dcde43edca8aa75c2b6f0e408bfc670fb0b4e6160d2fcda2faadf0b6b)
  fi
  chmod 600 control.db
  recover >first
  jq -e --arg d "$digest" '.digest==$d and .reviewState=="suspended_review" and .files==3 and
      .completion=="unfinished" and .releaseAuthorized==false and .overlayFailures==[] and
      .delivery=="approval_required" and .acceptance=="verification_pending" and
      (has("changes") or has("patch") | not)' first
  if recover --review "$(printf '%064d' 0)" >wrong 2>error; then exit 1; fi
  test ! -s wrong && grep -qx review_unavailable error || exit 1
  recover --review "$digest" >inspection
  recover --review "$digest" >replay
  cmp inspection replay
  cp src/version.c original
  echo changed >>src/version.c
  if recover --review "$digest" >wrong 2>error; then exit 1; fi
  test ! -s wrong && grep -qx stale_baseline error || exit 1
  mv original src/version.c
  test "$(sqlite3 control.db 'SELECT count(proposal) FROM forge_tasks_v1')" = 0
  test "$(sqlite3 control.db "SELECT count(*) FROM forge_mcp_releases WHERE kind='patch'")" = 0
  for path in "${files[@]}"; do
    jq -ej --rawfile old "$path" --arg path "$path" '
      .changes[] | select(.path==$path) | . as $c |
      ($old | split("\n") | if .[-1]=="" then .[:-1] else . end) as $lines |
      ($c.firstChangedLine-1) as $start | ($start + $c.removedLines) as $stop |
      select($lines[$start:$stop]==$c.removed) |
      (($lines[:$start] + $c.added + $lines[$stop:]) | join("\n")) +
      (if $c.afterFinalNewline then "\n" else "" end)' inspection > candidate
    mv candidate "$path"
  done
  for i in 0 1 2; do
    printf '%s  %s\n' "${hashes[$i]}" "${files[$i]}"
  done | shasum -a 256 -c -
  bash "$here/verify.sh" "$keel" "$PWD"
  echo "PASS $attempt private review without release"
done
