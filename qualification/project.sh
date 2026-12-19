#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
output="$PWD/forge-project"
cp -R examples/project-resources "$work/example"
cp scripts/import-project.py "$work/import-project.py"
cp -R lib "$work/"
cp qualification/project.ts.in "$work/app.ts"
cd "$work"
hull build . -o "$output"
cat > input <<'JSON'
{"files":[{"path":"AGENTS.md","content":"Keep it small."},{"path":"a","content":"old"}],"prompt":"Update a","calls":[{"name":"edit","arguments":{"path":"a","revision":1,"oldText":"old","newText":"new"}},{"name":"read","arguments":{"path":"a"}}]}
JSON
if "$output" < input > denied; then exit 1; fi
grep -q '"error":"unavailable".*"changes":\[\]' denied
"$output" --allow-write a < input > approved
grep -q 'Keep it small.*"firstChangedLine":1.*"lines":\["new"\].*"changes":\[{"path":"a","content":"new","revision":2}' approved
echo 'PASS offline snapshot'
digest=$(sed -n 's/.*"digest":"\([0-9a-f]*\)".*/\1/p' approved)
test "${#digest}" = 64
cat > review <<'JSON'
{"files":[{"path":"a","content":"old"}],"patch":[{"path":"a","before":"old","after":"new"}]}
JSON
"$output" --approve-patch "$digest" --allow-write a < review > result
grep -q '"approved":\[{"path":"a","content":"new"' result
if "$output" --approve-patch "$digest" < review > rejected; then exit 1; fi
grep -q unapproved_path rejected
sed 's/"new"/"changed"/' review > changed
if "$output" --approve-patch "$digest" --allow-write a < changed > rejected; then exit 1; fi
grep -q patch_mismatch rejected
sed 's/"content":"old"/"content":"later"/' review > stale
if "$output" --approve-patch "$digest" --allow-write a < stale > rejected; then exit 1; fi
grep -q stale_patch rejected
echo 'PASS reviewed patch, path grants, digest and stale base'
mkdir checkout
cd checkout
git init -q
printf old > a
"$output" --export-patch "$digest" --allow-write a < ../review > ../change.patch
git apply --check ../change.patch
git apply ../change.patch
test "$(cat a)" = new
echo 'PASS reviewed Git export applies to the expected working tree'
cat > ../create <<'JSON'
{"files":[],"prompt":"create","calls":[{"name":"write","arguments":{"path":"src/new file","revision":0,"content":"one\r\ntwo"}},{"name":"write","arguments":{"path":"empty","revision":0,"content":""}}]}
JSON
"$output" --allow-write 'src/new file' --allow-write empty < ../create > ../created
digest=$(sed -n 's/.*"digest":"\([0-9a-f]*\)".*/\1/p' ../created)
sed 's/^{/{"files":[],/' ../created > ../export
"$output" --export-patch "$digest" --allow-write 'src/new file' --allow-write empty < ../export > ../new.patch
git apply --check ../new.patch
git apply ../new.patch
printf 'one\r\ntwo' > ../expected
cmp ../expected 'src/new file'
test -f empty && test ! -s empty
echo 'PASS Git export preserves creation, empty files, spaces and mixed endings'
cd "$work/example"
git init -q
python3 ../import-project.py --skills --prompt '/skill:review-change total.ts' .psi .pi total.ts |
    python3 -c 'import json,sys; print(json.dumps(dict(json.load(sys.stdin), calls=[])))' |
    "$output" > preview
grep -q '"advertised":\["review-change"\]' preview
grep -q 'Read references/checklist.md' preview
grep -q '".pi/prompts/explain.md"' preview
echo 'PASS example skill, reference and reusable prompt import'
printf '%s\n' '{"files":[{"path":".psi/skills/sample/SKILL.md","content":"---\ndescription: Check\n---\nBody"}],"prompt":"test","context":{"skills":true},"calls":[]}' |
    "$output" --tools grep > filtered
grep -q '"advertised":\[\]' filtered
grep -q '"tools":\["grep"\]' filtered
echo 'PASS filtered preview excludes skills without a reader'
printf '%s\n' '{"files":[{"path":"price.ts","content":"export function price() { return 100; }"},{"path":"ui.js","content":"price()"}],"context":{"mapTokens":96},"prompt":"price","calls":[]}' |
    "$output" > mapped
python3 - <<'PY'
import json
context = json.load(open("mapped"))["context"]
assert context["mapped"] == 1
entry = json.loads(context["messages"][-1]["content"])["symbolMap"][0]
assert entry["name"] == "price" and entry["possibleCallers"] == [["ui.js", 1]]
PY
echo 'PASS packaged symbol map with cross-file call site'
