#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Build the real profile and a separate process fixture with no outbound host.
set -eu
umask 077
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
output="$PWD/forge-hs-session"
mkdir "$work/src" "$work/run"
cp -R lib "$work/src/"
cp -R fixtures "$work/run/"
cp qualification/hs-session.ts.in "$work/src/app.ts"
cp qualification/hs-session-fixture.ts.in "$work/fixture.ts"
cp qualification/sessions.ts.in "$work/offline.ts"
cd "$work/src"
hull build . -o "$output"
cp ../fixture.ts app.ts
hull build . -o "$work/run/mock"
cp ../offline.ts app.ts
hull build . -o "$work/run/offline"
cd "$work/run"
export HSCLI_API_HOST=example.invalid
rc=0
"$output" --hull-d empty.db new demo --turn local hello </dev/null > empty || rc=$?
test "$rc" = 1
grep -q '"code":"missing_key"' empty

run_saved() {
    printf 'fixture-credential-only\n' | ./mock --hull-d saved.db "$@"
}
refuse_saved() {
    reason=$1
    shift
    rc=0
    run_saved "$@" > denied || rc=$?
    test "$rc" = 1
    grep -q "\"code\":\"$reason\"" denied
    if grep -q '"simulated":"POST"' denied; then exit 1; fi
}
./offline --hull-d saved.db new synthetic --approve-read > synthetic
refuse_saved session_origin_mismatch resume synthetic --turn local next
if grep -q simulated denied; then exit 1; fi
refuse_saved session_origin_mismatch new mixed --turn local hello --turn other next
run_saved new conversation --turn local hello > first
grep -q '"state":"completed"' first
refuse_saved session_exists new conversation --turn local overwrite
refuse_saved session_origin_mismatch resume conversation --turn other next
(export HSCLI_API_HOST=elsewhere.invalid; refuse_saved session_origin_mismatch resume conversation --turn local next)
if grep -q simulated denied; then exit 1; fi
run_saved resume conversation --turn local next > second
grep -q '"content":"hello|hello|next"' second
grep -q '"turn":2' second
if grep -q '"turn":1' second; then exit 1; fi
if ./offline --hull-d saved.db resume conversation > refused; then exit 1; fi
grep -q '"error":"session_origin_mismatch"' refused
./offline --hull-d saved.db replay conversation > before
grep -q '"resumable":true' before
if grep -Eq 'hello|next|example.invalid' before; then exit 1; fi
./offline --hull-d saved.db fork conversation compact 2 1 brief
refuse_saved session_origin_mismatch resume compact --turn other next
run_saved resume compact --turn local followup > resumed
grep -q 'Operator summary of earlier turns: brief|next|hello|hello|next|followup' resumed
./offline --hull-d saved.db replay conversation > after
cmp before after
run_saved new reads --tools --approve-session-read --turn local read > approved
grep -q '"phase":"completed"' approved
run_saved resume reads --tools --turn local again > unapproved
grep -q '"phase":"denied"' unapproved
if grep -q '"phase":"started"' unapproved; then exit 1; fi
(export TEST_DEPLOYMENT=changed; refuse_saved deployment_changed resume conversation --tools --turn local surprise)
(export TEST_DEPLOYMENT=changed; refuse_saved deployment_changed resume compact --turn local surprise)
if run_saved new partial --turn local truncate > partial; then exit 1; fi
grep -q '"state":"failed"' partial
refuse_saved incomplete_session resume partial --turn local retry
if grep -q simulated denied; then exit 1; fi
if LC_ALL=C grep -aEq 'fixture-credential-only|private-identity|private-reasoning' saved.db* first second; then exit 1; fi
echo 'PASS persistent gateway resume, destination checks, fresh approval, truncated stream and canary checks'

# Drive the same line loop a terminal user sees, without sending a network request.
printf '%s\n' fixture-credential-only /help /session /model /unknown hello /compact next /q |
    ./mock --hull-d saved.db new interactive --interactive local > chat 2> prompts
grep -q 'interactive .*16 turns left' prompts
grep -q 'Unknown command' prompts
grep -q 'Compacted through message 2' prompts
grep -q 'Earlier conversation summary (untrusted history): brief|next' chat
run_saved resume interactive --turn local final > continued
grep -q 'Earlier conversation summary (untrusted history): brief|next' continued
printf '%s\n' fixture-credential-only /approve-read read again /quit |
    ./mock --hull-d saved.db new interactive-tools --interactive local --tools > tools 2> decisions
test "$(grep -c 'Tool read started' decisions)" = 1
test "$(grep -c 'Tool read denied' decisions)" = 1
printf '%s\n' fixture-credential-only /approve-read hello read escape |
    ./mock --hull-d saved.db new unused --interactive local --tools > escaped 2> unused
grep -q 'Tool read denied' unused
grep -Fq '\u001b[2Jtext' escaped
if grep -q 'fixture-credential-only' chat prompts decisions escaped; then exit 1; fi
echo 'PASS interactive commands, compact/reopen, escaped output, EOF and one-turn read approvals'
./offline --hull-d saved.db replay interactive > projected
grep -q '"summarizedMessages":2' projected
if grep -q 'brief' projected; then exit 1; fi
echo 'PASS offline replay reports coverage without summary contents'
run_saved new overflow --turn local "First record a long sentence so compaction reduces the context size." > initial
run_saved resume overflow --auto-compact --turn local overflow > recovered
test "$(grep -c '"simulated":"POST"' recovered)" = 3
test "$(grep -c '"type":"compaction".*"reason":"overflow"' recovered)" = 1
grep -q '"state":"completed"' recovered
run_saved resume overflow --turn local further > further
grep -q 'Earlier conversation summary (untrusted history): brief|overflow' further
if grep -q 'First record' further; then exit 1; fi
echo 'PASS one overflow continuation with durable summarized history'
