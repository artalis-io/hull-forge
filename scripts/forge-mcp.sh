#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Install beside the executable and the operator-approved capture.
set -eu
CDPATH='' cd -P "$(dirname "$0")"
exec ./forge-mcp
