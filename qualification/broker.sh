#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/lib/egress" "$work/lib/disclosure" "$work/lib/protocol"
cp -R broker "$work/"
cp -R lib/inference "$work/lib/"
cp lib/egress/transport.ts "$work/lib/egress/"
cp lib/disclosure/authority.ts lib/disclosure/kernel.ts lib/disclosure/policy.ts "$work/lib/disclosure/"
cp lib/protocol/types.ts lib/protocol/cancel.ts lib/protocol/fault.ts "$work/lib/protocol/"
cp qualification/broker/fixture.ts.in "$work/app.ts"
cp qualification/broker/check.py "$work/"
cd "$work"
hull build . -o "$work/fixture"
python3 check.py
