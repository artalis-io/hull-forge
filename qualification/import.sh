#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
importer="$PWD/scripts/import-project.py"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
git init -q
mkdir src
printf 'ignored\n' > .gitignore
printf 'tracked\nextra\n' > .forgeignore
printf old > src/tracked
printf old > src/code.ts
git add src
printf 'current\r\n' > src/code.ts
for name in .env ignored extra; do printf skip > "src/$name"; done
printf '\000' > src/binary
printf outside > other
ln -s ../other src/link
printf new > 'src/new file'
python3 "$importer" --prompt inspect --auto 2 --skills src > snapshot
python3 - <<'PY'
import json
with open("snapshot") as stream:
    data = json.load(stream)
assert data["files"] == [{"path": "src/code.ts", "content": "current\r\n"},
                         {"path": "src/new file", "content": "new"}], data
assert data["context"] == {"auto": 2, "skills": True}
PY
echo 'PASS explicit import, working tree, ignored files, binary and symlink exclusion'
