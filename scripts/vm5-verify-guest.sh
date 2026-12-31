#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Execute isolated Hull-VM verification (hull test . or hull build .) on a private staged closure
# using the durable SQLite VM5 ledger and d70b959 production runner. Never executes candidate code on host.
set -eu
umask 077

if [ "$#" -lt 3 ] || [ "$#" -gt 4 ]; then
    echo "usage: $0 <test|build> <staged-closure-dir> <ledger-db-path> [overlay-sha256]" >&2
    exit 2
fi

cmd="$1"
staged_dir="$2"
ledger_db="$3"
overlay_sha="${4:-e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855}"

case "$(uname -sm)" in
  'Darwin arm64')
    platform=mac
    socket=/private/var/lib/hull-vm/run/runner.sock
    runner=/Library/Hull-VM/hull-vm-runner
    pin=1089b8e2107e3dc781d146a3ebce554b205a748d0ed372c425a53893e386fcdb
    nonce=$(uuidgen | tr -d '-' | tr 'A-F' 'a-f')
    ;;
  'Linux x86_64')
    platform=linux-x86_64
    socket=/run/hull-vm/runner.sock
    runner=/usr/local/lib/hull-vm/hull-vm-runner
    pin=f8f122a46f708862c0a9b5f16c53025d2dbc43a5136b635afd8af0709420b9d0
    nonce=$(tr -d '-' </proc/sys/kernel/random/uuid)
    ;;
  'Linux aarch64')
    platform=linux-aarch64
    socket=/run/hull-vm/runner.sock
    runner=/usr/local/lib/hull-vm/hull-vm-runner
    pin=bce01f3c2c4321bbaca3832880066836851d6495423745c90ef397bb5d96e8c7
    nonce=$(tr -d '-' </proc/sys/kernel/random/uuid)
    ;;
  *) echo "unsupported platform" >&2; exit 2 ;;
esac

test -S "$socket" && test -w "$socket"
test "$(shasum -a 256 "$runner" | cut -d' ' -f1)" = "$pin"

# Compute exact Hull-VM canonical tree SHA-256 over the private staged closure
tree_sha=$(python3 - "$staged_dir" <<'PY'
import hashlib, json, os, stat, sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
files = {}
for dirpath, dirnames, filenames in os.walk(root):
    dirnames.sort()
    filenames.sort()
    for name in filenames:
        full = Path(dirpath) / name
        st = os.lstat(full)
        if stat.S_ISLNK(st.st_mode) or not stat.S_ISREG(st.st_mode):
            raise SystemExit(f"refused non-regular file: {full}")
        rel = full.relative_to(root).as_posix()
        data = full.read_bytes()
        files[rel] = {
            "exec": bool(st.st_mode & 0o111),
            "sha256": hashlib.sha256(data).hexdigest(),
            "size": len(data),
        }
doc = json.dumps({"files": {k: files[k] for k in sorted(files)}}, separators=(",", ":"), sort_keys=True)
print(hashlib.sha256(doc.encode("utf-8")).hexdigest())
PY
)

repo_root=$(git rev-parse --show-toplevel)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/src/vm" "$stage/src/lib/protocol" "$stage/src/lib/verification"
cp -R "$repo_root/lib/hullvm" "$stage/src/lib/"
cp "$repo_root/lib/protocol/cancel.ts" "$repo_root/lib/protocol/fault.ts" "$repo_root/lib/protocol/types.ts" "$stage/src/lib/protocol/"
cp "$repo_root/lib/verification/backend.ts" "$repo_root/lib/verification/development.ts" "$repo_root/lib/verification/records.ts" "$stage/src/lib/verification/"
cp "$repo_root/vm/transport.ts" "$stage/src/vm/"
sed 's|"../lib/|"./lib/|g;s|"./transport.ts"|"./vm/transport.ts"|' "$repo_root/vm/verify.ts" >"$stage/src/app.ts"

cd "$stage/src"
hull app.ts -d "$ledger_db" -- "$cmd" "$staged_dir" "$tree_sha" "$overlay_sha" "$nonce" "$platform"
