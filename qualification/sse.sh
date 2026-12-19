#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exercise Hull SSE separately so the P1 executable needs no HTTP feature.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/tests"
cp -R lib "$work/"
cp qualification/sse.ts.in "$work/tests/test_sse.ts"
cat > "$work/app.ts" <<'TS'
import { app } from "hull:app";
app.manifest({ modules: ["hull/sse-client@1"] });
app.main(() => 0);
TS
cd "$work"
hull test .
