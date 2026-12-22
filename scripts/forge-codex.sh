#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Emit project-local config. Never edit user-wide Codex config or accept a key.
set -eu
umask 077
action=${1:-help}
case "$action" in
  doctor)
    codex mcp get forge --json | jq -e 'select(.enabled==true) | .transport | {command,cwd,args}'
    exit ;;
  setup|print) shift ;;
  *) echo 'Usage: forge-codex setup|print [--queue NAME /absolute/private/jobs.db] --include PATH ... | doctor' >&2; exit 2 ;;
esac
bin=${FORGE_MCP_BIN_DIR:-"$HOME/.local/bin"}/forge-mcp
root=$(pwd -P)
args=()
if [ "${1:-}" = --queue ]; then
    [[ "$2" =~ ^[A-Za-z0-9_-]{1,80}$ && "$3" = /* && -f "$3" ]] || exit 2
    bin=$bin-jobs
    args=(--hull-d "$3" --queue "$2")
    shift 3
fi
[[ "$bin" = /* && -x "$bin" && $# -gt 0 ]] || { echo "Need an installed server and explicit selection" >&2; exit 2; }
while [ $# -gt 0 ]; do
    [[ "$1" = --include && -n "$2" && "$2" != --* ]] || exit 2
    args+=(--include "$2")
    shift 2
done
# Confirm the exact command can load its operator-selected source.
"$bin" "${args[@]}" </dev/null
config=$(jq -nr --arg command "$bin" --arg cwd "$root" --args '
    "[mcp_servers.forge]\ncommand = \($command|tojson)\ncwd = \($cwd|tojson)\nargs = \($ARGS.positional|tojson)"' -- "${args[@]}")
if [ "$action" = print ]; then printf '%s\n' "$config"; exit; fi
if [ -L .codex ] || [ -e .codex/config.toml ] || [ -L .codex/config.toml ]; then
    echo 'Existing configuration preserved. Use print and merge the block manually.' >&2
    exit 1
fi
mkdir -p .codex
(set -C; printf '%s\n' "$config" > .codex/config.toml)
echo 'Created project-local .codex/config.toml. Open a new Codex thread in this trusted project.'
