#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
output="$PWD/forge-session"
mkdir "$work/tests" "$work/run"
cp -R lib "$work/"
cp qualification/sessions.ts.in "$work/app.ts"
cp qualification/test_sessions.ts.in "$work/tests/test_sessions.ts"
cp -R fixtures "$work/run/"
cd "$work"
hull test .
hull build . -o "$output"
cp "$output" run/forge-session
cd run
./forge-session --hull-d sessions.db new original --approve-read > first
grep -q '"read":true' first
./forge-session --hull-d sessions.db resume original > second
grep -q '"turn":2.*"inputMessages":5.*"read":false' second
./forge-session --hull-d sessions.db replay original > before
grep -q '"resumable":true' before
if grep -Eq 'copper lantern|fixtures/read.txt|Read the fixture' before; then exit 1; fi
./forge-session --hull-d sessions.db fork original child 1 1 "Read once"
./forge-session --hull-d sessions.db resume child > third
grep -q '"turn":2.*"inputMessages":2.*"read":false' third
./forge-session --hull-d sessions.db replay original > after
cmp before after
./forge-session --hull-d sessions.db new stopped --slow > running &
pid=$!
for i in 1 2 3 4 5 6 7 8 9 10; do
    if grep -q '"waiting":true' running; then break; fi
    sleep 0.1
done
grep -q '"waiting":true' running
kill -KILL "$pid"
wait "$pid" 2>/dev/null || true
./forge-session --hull-d sessions.db replay stopped > crash
grep -q '"resumable":false' crash
if ./forge-session --hull-d sessions.db resume stopped --approve-read > refused; then exit 1; fi
grep -q '"error":"incomplete_session"' refused
./forge-session --hull-d sessions.db replay stopped > again
cmp crash again
echo 'PASS process reopen, fresh approval, compact fork, inert replay and killed writer'
