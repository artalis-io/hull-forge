#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Synthetic saved project qualification. KEY_FILE is a path, never a key value.
set -eu
umask 077
cd "$(dirname "$0")/.."
: "${HSCLI_API_HOST:?set the approved gateway hostname}"
: "${MODEL_ID:?select an approved model}"
: "${KEY_FILE:?supply an absolute path to the protected key file}"
export HSCLI_API_HOST
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp forge-hs-project-session forge-project scripts/import-project.py "$work/"
cd "$work"
git init -q
printf 'export const total = 6;\n' > total.ts
python3 import-project.py --prompt 'Read total.ts with read. Wait for its result. Then call edit exactly once with the returned revision to change only the integer 6 to 7, preserving all other text. Finish with DONE.' total.ts > request
key_line() { awk 'NR==1 {print; exit}' < "$KEY_FILE"; }
session() {
    ./forge-hs-project-session --hull-d trial.db --send-snapshot "$MODEL_ID" --interactive "$@"
}
{ key_line; cat request; printf '%s\n' /diff /quit; } |
    session --new original --allow-write total.ts > pending 2> first
grep -q '"patch":\[\]' pending
# Verify the exact pending change before allowing it in a fork.
python3 - <<'PY'
import json
with open("first") as f:
    lines = f.read().splitlines()
if [line for line in lines if line.startswith("Tool ")] != [
    'Tool {"name":"read","phase":"completed"}', 'Tool {"name":"edit","phase":"completed"}']:
    raise SystemExit("Unexpected tool sequence")
if [line for line in lines if line.startswith(("- ", "+ "))] != [
    '- "export const total = 6;"', '+ "export const total = 7;"']:
    raise SystemExit("Unexpected line changes")
changes = [json.loads(line.split("Modify ", 1)[1]) for line in lines if "Modify " in line and not line.startswith("Assistant ")]
if len(changes) != 1 or changes[0]["path"] != "total.ts" or not changes[0]["afterFinalNewline"]:
    raise SystemExit("Unexpected file change")
PY
{ key_line; printf '%s\n' '/fork approved' /diff /approve /quit; } |
    session --resume original --allow-write total.ts > reviewed 2> second
{ key_line; printf '%s\n' /undo /quit; } |
    session --resume original > original 2> third
grep -q 'Undid last editing turn' third
cmp pending original
{ key_line; printf '%s\n' /quit; } | session --resume approved > reopened 2> fourth
cmp reviewed reopened
digest=$(python3 - <<'PY'
import json
with open("reviewed") as f:
    patch = json.load(f)
with open("request") as f:
    data = json.load(f)
if patch["patch"] != [dict(path="total.ts", before="export const total = 6;\n", after="export const total = 7;\n")]:
    raise SystemExit("Unexpected approved patch")
with open("approval", "w") as f:
    json.dump(dict(files=data["files"], patch=patch["patch"]), f)
print(patch["digest"])
PY
)
./forge-project --export-patch "$digest" --allow-write total.ts < approval > change.patch
git apply --check change.patch
git apply change.patch
printf 'export const total = 7;\n' > expected
cmp expected total.ts
printf 'PASS imported snapshot, saved edits, fork approval, parent undo, reopen and Git export · %s\n' "$digest"
