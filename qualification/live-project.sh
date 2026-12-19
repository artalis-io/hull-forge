#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# One authorized synthetic gateway trial. Never read credentials into shell arguments.
set -eu
umask 077
cd "$(dirname "$0")/.."
: "${HSCLI_API_HOST:?set the approved gateway hostname}"
: "${MODEL_ID:?select an approved model}"
export HSCLI_API_HOST
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp forge-hs-project forge-project "$work/"
cd "$work"
git init -q
printf 'export const total = 6;\n' > total.ts
cat > request <<'JSON'
{"files":[{"path":"total.ts","content":"export const total = 6;\n"}],"prompt":"Use read on total.ts first. Wait for its result. Then call edit exactly once with the returned revision to change only the integer 6 to 7, preserving all other text. Finish with DONE."}
JSON
# Input is one protected, newline-terminated key line.
cat - request | ./forge-hs-project --send-snapshot "$MODEL_ID" --allow-write total.ts > result
# Accept only this predeclared synthetic edit. Never execute a generated program.
digest=$(python3 - <<'PY'
import json
with open("result") as stream:
    result = json.load(stream)
with open("request") as stream:
    request = json.load(stream)
expected = [{"path": "total.ts", "before": "export const total = 6;\n", "after": "export const total = 7;\n"}]
if result["patch"] != expected or [(op["name"], op["phase"]) for op in result["operations"]] != [
    ("read", "completed"), ("edit", "completed")]:
    raise SystemExit("Unexpected tool sequence or patch")
with open("approval", "w") as stream:
    json.dump(dict(files=request["files"], patch=expected), stream)
print(result["digest"])
PY
)
./forge-project --export-patch "$digest" --allow-write total.ts < approval > change.patch
git apply --check change.patch
git apply change.patch
printf 'export const total = 7;\n' > expected
cmp expected total.ts
printf 'PASS project read, edit, reviewed patch and exact file comparison · %s\n' "$digest"
