#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Offline validation of the Forge benchmark corpus and VM5 worktree/provenance script.
set -eu

python3 - <<'PY'
import json
from pathlib import Path

root = Path.cwd()
data = json.loads((root / "benchmarks/forge-v1/corpus.json").read_text())
tasks = data["tasks"]
required = {
    "bug_fix", "small_feature", "refactoring", "test_creation",
    "build_diagnosis", "multi_file", "failed_attempt_recovery"
}
seen_ids = set()
seen_cats = set()
for t in tasks:
    tid = t["id"]
    assert tid not in seen_ids, f"duplicate task id {tid}"
    seen_ids.add(tid)
    seen_cats.add(t["category"])
    for rel in list(t["readFiles"]) + list(t["writableFiles"]):
        p = root / rel
        assert p.is_file(), f"task {tid} references missing file {rel}"
    if t["category"] == "failed_attempt_recovery":
        assert t.get("seededFailure"), f"task {tid} missing seededFailure"
missing = required - seen_cats
assert not missing, f"missing benchmark categories: {sorted(missing)}"
print(f"PASS benchmark corpus check ({len(tasks)} tasks across {len(seen_cats)} categories)")

corpus_files = {rel for t in tasks for rel in list(t["readFiles"]) + list(t["writableFiles"])}
heldout = json.loads((root / "benchmarks/forge-v1/heldout.json").read_text())
ho_tasks = heldout["tasks"]
ho_ids = set()
ho_cats = set()
for t in ho_tasks:
    tid = t["id"]
    assert tid not in ho_ids and tid not in seen_ids, f"duplicate held-out task id {tid}"
    ho_ids.add(tid)
    ho_cats.add(t["category"])
    assert t.get("oracle"), f"held-out task {tid} missing immutable oracle"
    for rel in list(t["readFiles"]) + list(t["writableFiles"]):
        p = root / rel
        assert p.is_file(), f"held-out task {tid} references missing file {rel}"
        assert rel not in corpus_files, f"held-out task {tid} overlaps corpus file {rel}"
    if "seedMutation" in t:
        mut = t["seedMutation"]
        assert mut["old"] in (root / mut["path"]).read_text(), f"held-out seedMutation mismatch in {tid}"
    if t["category"] == "failed_attempt_recovery":
        assert t.get("seededFailure"), f"held-out task {tid} missing seededFailure"
assert not (required - ho_cats), f"held-out missing categories: {sorted(required - ho_cats)}"
print(f"PASS frozen held-out corpus check ({len(ho_tasks)} disjoint tasks across {len(ho_cats)} categories)")
PY

tmp=$(mktemp -d)
trap 'FORGE_VM5_ROOT="$tmp" sh scripts/vm5-worktree.sh cleanup qual-check-01 --delete-branch >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

# 1. Init isolated worktree, branch, and private index without touching primary checkout
info=$(FORGE_VM5_ROOT="$tmp" sh scripts/vm5-worktree.sh init qual-check-01 HEAD README.md)
wt=$(printf '%s\n' "$info" | awk -F= '$1=="worktree"{print $2}')
idx=$(printf '%s\n' "$info" | awk -F= '$1=="index_file"{print $2}')
test -d "$wt" && test -f "$idx"

# 2. Authorized edit + signed-off commit passes verify
printf '<!-- vm5 qual check 1 -->\n' >>"$wt/README.md"
GIT_INDEX_FILE="$idx" git -C "$wt" add README.md
GIT_INDEX_FILE="$idx" git -C "$wt" -c commit.gpgsign=false -c user.name="Forge Qual" -c user.email="qual@artalis.io" \
    commit -q -s -m "Authorized signed edit"
FORGE_VM5_ROOT="$tmp" sh scripts/vm5-worktree.sh verify qual-check-01

# 3. Unsigned commit fails provenance check
printf '<!-- vm5 qual check 2 -->\n' >>"$wt/README.md"
GIT_INDEX_FILE="$idx" git -C "$wt" add README.md
GIT_INDEX_FILE="$idx" git -C "$wt" -c commit.gpgsign=false -c user.name="Forge Qual" -c user.email="qual@artalis.io" \
    commit -q -m "Unsigned edit"
if FORGE_VM5_ROOT="$tmp" sh scripts/vm5-worktree.sh verify qual-check-01 >/dev/null 2>&1; then
    echo "FAIL unsigned commit was not rejected" >&2
    exit 1
fi
git -C "$wt" reset -q --hard HEAD~1

# 4. Out-of-scope file edit fails boundary check
printf '<!-- out of scope -->\n' >>"$wt/AGENTS.md"
if FORGE_VM5_ROOT="$tmp" sh scripts/vm5-worktree.sh verify qual-check-01 >/dev/null 2>&1; then
    echo "FAIL out-of-scope edit was not rejected" >&2
    exit 1
fi
git -C "$wt" checkout -q -- AGENTS.md

# 5. Cleanup removes worktree and branch cleanly
FORGE_VM5_ROOT="$tmp" sh scripts/vm5-worktree.sh cleanup qual-check-01 --delete-branch
test ! -d "$wt"
echo "PASS vm5-worktree boundary and provenance controls"
