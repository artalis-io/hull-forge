#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exercise the packaged CLI with only its external data fixture present.
set -eu
cd "$(dirname "$0")/.."
expected="$PWD/qualification/approved.jsonl"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
hull app.ts -- --approve-read > "$work/source"
hull build . -o "$work/forge"
cp -R fixtures "$work/"
cd "$work"
./forge --approve-read > approved
./forge > denied
for output in source approved; do
    sed -E 's/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/session/g; s/"(at|expiresAt)":[0-9]+/"\1":0/g' "$output" > normalized
    diff -u "$expected" normalized
    test "$(grep -c '"phase":"started"'  "$output")" = 1
    test "$(grep -c '"state":"completed"' "$output")" = 2
    grep -q '"phase":"completed","bytes":35' "$output"
    grep -q 'Observed: Hull Forge fixture: copper lantern' "$output"
done
grep -q '"phase":"denied"' denied
if grep -Eq 'copper lantern|"phase":"started"' denied; then exit 1; fi
printf 'changed fixture\n' > fixtures/read.txt
./forge --approve-read > changed
grep -q 'Observed: changed fixture' changed
./forge --approve-read --slow > interrupted &
child=$!
for i in 1 2 3 4 5 6 7 8 9 10; do
    if grep -q '"type":"text"' interrupted; then break; fi
    sleep 0.1
done
grep -q '"type":"text"' interrupted
kill -TERM "$child"
status=0
wait "$child" || status=$?
test "$status" = 130
grep -q '"state":"cancelled"' interrupted
if grep -q '"phase":"started"' interrupted; then exit 1; fi
echo 'PASS source, relocated executable, explicit read, denial, changed fixture and interruption'
