#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pin=0652a66dbd7db95e4b5c7091b42951127b8ce4f5
git archive "$pin" > "$work/base.tar"
tar -xf "$work/base.tar" -C "$work"
cp qualification/d4-batch.ts.in "$work/control.ts"
cd "$work"
hull control.ts -d :memory: > control.patch
git apply --check control.patch
git apply control.patch
hull test .
