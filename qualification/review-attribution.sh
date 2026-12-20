#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
case "$*" in --synthetic|--extended) ;; *) exit 2 ;; esac
root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R lib "$work/"
cp qualification/review-attribution.ts.in "$work/app.ts"
cd "$work"
hull build . -o "$work/trial" </dev/null >&2
python3 "$root/qualification/review-attribution.py" "$work/trial" "$1"
