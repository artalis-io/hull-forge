#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
results=$(z3 "$(dirname "$0")/disclosure.smt2")
test "$results" = "$(printf 'sat\nsat\nsat\nunsat\nunsat\nunsat\nunsat\nunsat\n')"
echo 'PASS three reachable release scopes and five disclosure model invariants'
