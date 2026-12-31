#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Run only from a reviewed, trusted Forge installation. Never source project files.
set -eu
umask 077
case "$(uname -sm)" in
  'Darwin arm64')
    platform=mac
    temp=/private/tmp
    permit=--authorize-synthetic-vz
    socket=/private/var/lib/hull-vm/run/runner.sock
    runner=/Library/Hull-VM/hull-vm-runner
    pin=1089b8e2107e3dc781d146a3ebce554b205a748d0ed372c425a53893e386fcdb
    runtime=a328507404bdc978db539fa270a0f09587460daf7869f1339abd8baf060773b2
    ;;
  'Linux x86_64')
    platform=linux-x86_64
    temp="$HOME/.cache"
    permit=--authorize-synthetic-kvm
    socket=/run/hull-vm/runner.sock
    runner=/usr/local/lib/hull-vm/hull-vm-runner
    pin=f8f122a46f708862c0a9b5f16c53025d2dbc43a5136b635afd8af0709420b9d0
    runtime=49c1c56296e7394df96a4b9ce86d9107941be26ed491061b0dc400d4cc2fa30b
    ;;
  'Linux aarch64')
    platform=linux-aarch64
    temp="$HOME/.cache"
    permit=--authorize-synthetic-kvm
    socket=/run/hull-vm/runner.sock
    runner=/usr/local/lib/hull-vm/hull-vm-runner
    pin=bce01f3c2c4321bbaca3832880066836851d6495423745c90ef397bb5d96e8c7
    runtime=f17c17ce0caa322d374a55aac1f54e87a39cdf9573600449c55efd4809dd0510
    ;;
  *) echo 'No qualified platform pin' >&2; exit 2 ;;
esac
test "$#" = 1
case "$1" in --prepare|"$permit") ;; *) echo "Use --prepare or $permit" >&2; exit 2 ;; esac
mkdir -p "$temp"
v=$(mktemp -d "$temp/forge-vm.XXXXXXXX")
echo "Private qualification directory $v"
mkdir -p "$v/src/vm" "$v/src/lib/protocol" "$v/src/lib/verification" "$v/pass/tests" "$v/fail/tests"
cp -R lib/hullvm "$v/src/lib/"
cp lib/protocol/cancel.ts lib/protocol/fault.ts lib/protocol/types.ts "$v/src/lib/protocol/"
cp lib/verification/development.ts "$v/src/lib/verification/"
mkdir "$v/src/tests"
cp tests/test_hullvm.ts "$v/src/tests/"
cp vm/transport.ts "$v/src/vm/"
sed 's|"../lib/|"./lib/|g;s|"./transport.ts"|"./vm/transport.ts"|' vm/pilot.ts >"$v/src/app.ts"
for d in pass fail; do
    cat vm/fixture/app.ts.in >"$v/$d/app.ts"
done
cat vm/fixture/tests/test_sum.ts.in >"$v/pass/tests/test_sum.ts"
sed 's/\.sum, 5/\.sum, 6/' vm/fixture/tests/test_sum.ts.in >"$v/fail/tests/test_sum.ts"
cd "$v"
shasum -a 256 -c <<'HASHES'
a304636e2e33ba979cb8b07a834ebecf5264ffe19e525fc9b43b213224029c0e  pass/app.ts
a304636e2e33ba979cb8b07a834ebecf5264ffe19e525fc9b43b213224029c0e  fail/app.ts
600373d7a2c8284dc43a2f77f528f9331ba8df4c93ae48aaeec1444052f9fea1  pass/tests/test_sum.ts
74c34dd6cc0045794f5405722b268688cbfe7c7fd59ae5627ad7589063d34ad9  fail/tests/test_sum.ts
HASHES
[ "$1" = "$permit" ] || exit 0
test "$(id -u)" != 0
test "$(shasum -a 256 "$(command -v hull)" | cut -d' ' -f1)" = "$runtime"
cd src
hull check .
for mode in deny pass build repro cancel fail truncate interrupt; do
    test -S "$socket" && test -w "$socket" || exit 1
    test "$(shasum -a 256 "$runner" | cut -d' ' -f1)" = "$pin"
    if [ "$platform" != mac ]; then
        nonce=$(tr -d '-' </proc/sys/kernel/random/uuid)
    else
        nonce=$(uuidgen | tr -d '-' | tr 'A-F' 'a-f')
    fi
    echo "$nonce" >"$v/$mode.nonce"
    echo "$mode $nonce"
    set --
    case "$mode" in
      build|cancel|interrupt) set -- "$(cat "$v/pass.nonce")" ;;
      repro)
        built_sha=$(sed -n 's/.*"file":{"bytes":[0-9]*,"sha256":"\([a-f0-9]\{64\}\)"}.*/\1/p' "$v/build.log")
        test -n "$built_sha"
        set -- "$(cat "$v/pass.nonce")" "$built_sha"
        ;;
    esac
    hull app.ts -d :memory: -- "$mode" "$v" "$nonce" "$platform" "$@" >"$v/$mode.log" 2>&1 || {
        echo "Stopped. Inspect $v/$mode.log and reconcile before any further work." >&2
        exit 1
    }
    cat "$v/$mode.log"
done
