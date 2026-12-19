#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
output="$PWD/forge-hs-project"
cp -R lib "$work/"
cp qualification/hs-project.ts.in "$work/app.ts"
mkdir "$work/tests"
cp qualification/test_hs_project.ts.in "$work/tests/test_hs_project.ts"
mkdir -p "$work/trial/qualification" "$work/trial/scripts"
cp scripts/import-project.py "$work/trial/scripts/"
cp qualification/live-project-session.sh "$work/trial/qualification/"
cp qualification/live-project.sh qualification/project.ts.in "$work/trial/qualification/"
cp qualification/hs-project-session.ts.in "$work/saved.ts.in"
cp qualification/hs-project-fixture.ts.in "$work/fixture.ts.in"
cd "$work"
hull test .
hull build . -o "$output"
if HSCLI_API_HOST=example.invalid "$output" --send-snapshot local </dev/null > missing; then exit 1; fi
grep -q '"error":"missing_key"' missing
echo 'PASS packaged project gateway requires credentials'
if printf '%s\n' test-only '{"files":[],"prompt":"/missing"}' |
    HSCLI_API_HOST=example.invalid "$output" --send-snapshot local > invalid; then exit 1; fi
grep -q '"error":"unknown_prompt"' invalid
echo 'PASS packaged project gateway parses piped snapshot before discovery'
cp saved.ts.in app.ts
hull build . -o "$output-session"
cp fixture.ts.in app.ts
hull build . -o "$work/mock"
run_interactive() {
    printf '%s\n' test-only '{"files":[{"path":"a","content":"old"}],"prompt":"first"}' "$@" |
        HSCLI_API_HOST=example.invalid ./mock --send-snapshot local --interactive --allow-write a
}
run_interactive /diff /approve continue /quit > accepted 2> display
grep -q '"patch":\[{"path":"a","before":"old","after":"updated\\n"}' accepted
grep -q '^Assistant "done\\n/approve\\u001b"' display
grep -q 'continued' display
test "$(wc -l < accepted)" -eq 1
run_interactive /diff /quit > discarded 2> display
grep -q '"patch":\[\]' discarded
echo 'PASS interactive process separates display, commands and approved JSON'
saved_project() {
    HSCLI_API_HOST=example.invalid ./mock --hull-d projects.db --send-snapshot local --interactive "$@"
}
printf '%s\n' test-only '{"files":[{"path":"a","content":"old"}],"prompt":"first"}' /quit |
    saved_project --new demo --allow-write a > pending 2> display
grep -q '"patch":\[\]' pending
printf '%s\n' test-only /diff /approve /quit | saved_project --resume demo > readonly 2> display
grep -q 'fresh write grants' display
grep -q '"patch":\[\]' readonly
printf '%s\n' test-only /diff /approve /quit | saved_project --resume demo --allow-write a > reviewed 2> display
grep -q '"after":"updated\\n"' reviewed
printf '%s\n' test-only /quit | saved_project --resume demo > reopened 2> display
cmp reviewed reopened
echo 'PASS project reopen, fresh grants and durable approval'
printf '%s\n' test-only '{"files":[{"path":"a","content":"old"}],"prompt":"first"}' /compact '/fork child' /undo /diff '/resume parent' /diff /approve /quit |
    saved_project --new parent --allow-write a > branch 2> display
grep -q 'Compacted true' display
grep -q 'Undid last editing turn' display
grep -q 'fresh write grants' display
printf '%s\n' test-only /diff /quit | saved_project --resume child > branch 2> display
grep -q 'Pending patch {"files":0}' display
printf '%s\n' test-only '/resume parent --allow-write a' /diff /approve /quit |
    saved_project --resume child > branch 2> display
cmp reviewed branch
echo 'PASS persistent compaction, fork isolation, undo history and session switching'
cp mock trial/forge-hs-project
cp trial/qualification/project.ts.in app.ts
hull build . -o "$work/trial/forge-project"
printf '%s\n' test-only | HSCLI_API_HOST=example.invalid MODEL_ID=local sh trial/qualification/live-project.sh
echo 'PASS synthetic trial driver with offline transport'
cp mock trial/forge-hs-project-session
printf '%s\n' test-only > trial/key
HSCLI_API_HOST=example.invalid MODEL_ID=local KEY_FILE="$work/trial/key" sh trial/qualification/live-project-session.sh
echo 'PASS saved project trial driver with offline transport'
printf '%s\n' test-only continue /quit | saved_project --resume child > resumed 2> display
grep -q 'continued' display
echo 'PASS resumed model turn uses persisted summary'
printf '%s\n' test-only '{"files":[{"path":"a","content":"old"},{"path":".psi/skills/check/SKILL.md","content":"---\ndescription: Check changes\n---\nprivate-body"},{"path":".pi/prompts/example.md","content":"template-body"}],"context":{"skills":true},"prompt":"first"}' /quit |
    saved_project --new resources --allow-write a > pending 2> display
printf '%s\n' test-only /skills /prompts /quit | saved_project --resume resources > pending 2> display
grep -q '"advertised":\["check"\]' display
grep -q '"name":"example"' display
if grep -Eq 'private-body|template-body' display; then exit 1; fi
echo 'PASS restored resource catalog lists metadata only'
printf '%s\n' test-only '{"files":[{"path":"a","content":"selected"}],"prompt":"review"}' |
    HSCLI_API_HOST=example.invalid ./mock --send-snapshot local --tools delegate_review --review-file a > review
grep -q '"answer":"parent answer".*"name":"delegate_review","phase":"completed".*"patch":\[\]' review
if grep -q 'child finding' review; then exit 1; fi
echo 'PASS packaged reviewer registration, delegated result and empty patch'
printf '%s\n' test-only '{"files":[{"path":"a","content":"old"}],"prompt":"needle"}' continue /undo '/sessions needle' /tree '/fork earlier 1' /diff /approve /quit |
    saved_project --new timeline --allow-write a --tools write > branch 2> display
grep -q 'Sessions' display
grep -q 'Tree' display
grep -q 'updated' display
grep -q 'earlier' display
grep -q 'fresh write grants' display
grep -q '"patch":\[\]' branch
HSCLI_API_HOST=example.invalid ./mock --hull-d projects.db --sessions local NEEDLE </dev/null > catalog
grep -q '"id":"earlier"' catalog
if grep -Eq 'needle|updated\\n|old"' catalog; then exit 1; fi
HSCLI_API_HOST=example.invalid ./mock --hull-d projects.db --tree local earlier </dev/null > catalog
grep -q '"root":"timeline"' catalog
grep -q '"forkTurn":1' catalog
if HSCLI_API_HOST=example.invalid ./mock --hull-d projects.db --tree local --offset 50 </dev/null; then exit 1; fi
echo 'PASS offline search, tree and read-only historical fork'
printf '%s\n' test-only '{"files":[{"path":"a","content":"old"}],"prompt":"private-prompt"}' |
    HSCLI_API_HOST=example.invalid ./mock --send-snapshot local --events --allow-write a > events
python3 - <<'PY'
import json
lines = open("events").readlines()
events = [json.loads(line) for line in lines]
assert all(e["version"] == 1 and e["sequence"] == i for i, e in enumerate(events, 1))
assert all(e["type"] in ("text", "operation", "state") for e in events[:-1])
assert any(e["type"] == "operation" and e["phase"] == "completed" for e in events)
assert events[-1]["type"] == "result"
assert events[-1]["result"]["patch"][0]["after"] == "updated\n"
assert "".join(e["delta"] for e in events if e["type"] == "text") == events[-1]["result"]["answer"]
for value in ["test-only", "private-prompt", "updated", "old"]:
    assert value not in "".join(lines[:-1])
PY
if HSCLI_API_HOST=example.invalid ./mock --send-snapshot local --events </dev/null > events; then exit 1; fi
grep -q '"sequence":1,"type":"error","error":"missing_key"' events
echo 'PASS ordered JSON Lines progress, proposal and startup error'
