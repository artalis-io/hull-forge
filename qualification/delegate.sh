#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
output="$PWD/forge-delegate"
mkdir "$work/tests"
cp -R lib "$work/"
cp qualification/delegate.ts.in "$work/app.ts"
cp qualification/delegate-fixture.ts.in "$work/fixture.in"
cp qualification/test_delegate.ts.in "$work/tests/test_delegate.ts"
cd "$work"
hull test .
hull build . -o "$output"
cp fixture.in app.ts
hull build . -o "$work/mock"
export HSCLI_API_HOST=example.invalid
run_worker() {
    ./mock --hull-d tasks.db --send-snapshot local --allow-read a.ts --allow-write a.ts --tools write \
        --tokens 4096 --requests "$1" --timeout-ms 20000
}
cat > input <<'JSON'
test-only
{"taskId":"change","idempotencyKey":"job1","prompt":"fix a","supervisorUsage":{"input":10,"output":2},"files":[{"path":"a.ts","content":"old"},{"path":"secret.js","content":"private-body"}]}
JSON
run_worker 3 < input > first 2> calls || { cat first calls; exit 1; }
test "$(wc -l < calls)" -eq 5
run_worker 3 < input > second 2> calls
cmp first second
test ! -s calls
if run_worker 4 < input > conflict 2> calls; then exit 1; fi
grep -q 'task_conflict' conflict
test ! -s calls
sed 's/"change"/"other"/' input > reused
if run_worker 3 < reused > conflict 2> calls; then exit 1; fi
grep -q 'task_conflict' conflict
test ! -s calls
digest=$(python3 - <<'PY'
import json
r = json.load(open("first"))
assert r["summary"] == "Changed a.ts" and r["questions"] == ["Which tests?"]
assert r["proposal"]["files"] == 1 and "updated" not in str(r)
assert r["usage"]["worker"] == dict(input=210, output=15, total=225, requests=3, reserved=0)
assert r["usage"]["supervisor"] == dict(input=10, output=2)
print(r["proposal"]["digest"])
PY
)
env -u HSCLI_API_HOST "$output" --hull-d tasks.db --status change </dev/null > status
cmp first status
env -u HSCLI_API_HOST "$output" --hull-d tasks.db --proposal change "$digest" </dev/null > patch
grep -q '"path":"a.ts","before":"old","after":"updated"' patch
if grep -Eq 'test-only|private-body|secret.js' first patch; then exit 1; fi
echo 'PASS scoped edit, separate usage, durable replay, identity conflicts and local proposal retrieval'
sed 's/"change"/"short"/;s/job1/job2/' input > short
if run_worker 2 < short > failed 2> calls; then exit 1; fi
grep -q request_budget_exhausted failed
test "$(wc -l < calls)" -eq 4
if run_worker 2 < short > again 2> calls; then exit 1; fi
cmp failed again
test ! -s calls
if "$output" --hull-d tasks.db --proposal short "$digest" > missing; then exit 1; fi
grep -q proposal_not_found missing
echo 'PASS probe counts against budget, failed tasks cannot publish edits or restart'
