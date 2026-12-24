#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Only run trusted, reviewed candidates. Compilation and execution use the host.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd -P)
keel=${1:?Keel checkout required}
candidate=${2:?reviewed candidate directory required}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pin=10fad338355998829987d9dd51244799fd4ef087
git -C "$keel" archive "$pin" include vendor/utest.h src/version.c tests/test_version.c | tar -xf - -C "$work"
for file in include/keel/keel.h src/version.c tests/test_version.c; do
    test -f "$candidate/$file" && test ! -L "$candidate/$file" || exit 1
    cmp -s "$work/$file" "$candidate/$file" && { echo "unchanged $file" >&2; exit 1; }
    cp "$candidate/$file" "$work/$file"
done
bash "$here/check" "$work"
