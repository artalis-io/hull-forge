#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Operator commands only. Keep credential selection out of the MCP server.
set -eu
umask 077
action=${1:-help}
case "$action" in
  worker)
    shift
    if [[ ${1:-} != --profile || ! ${2:-} =~ ^hscli(-[a-zA-Z0-9_-]+)?$ ||
          ${3:-} != --hull-d || ${4:-} != /* || ${5:-} != --serve ]]; then
      echo 'Usage: forge-codex worker --profile hscli[-NAME] --hull-d /absolute/private/jobs.db --serve ...' >&2
      exit 2
    fi
    profile=$2
    database=$4
    shift 4
    state=${XDG_STATE_HOME:-"$HOME/.local/state"}
    key=$state/$profile/api-key
    [[ "$state" = /* && ! -L "$state/$profile" && ! -L "$key" && -f "$key" && -O "$key" && -s "$key" ]] ||
      { echo 'Missing or invalid hscli profile key' >&2; exit 2; }
    case $(uname -s) in
      Darwin) mode=$(stat -f %Lp "$key") ;;
      Linux) mode=$(stat -c %a "$key") ;;
      *) exit 2 ;;
    esac
    [[ "$mode" = 600 || "$mode" = 400 ]] || { echo 'Profile key requires mode 600 or 400' >&2; exit 2; }
    export HSCLI_API_HOST=api.sparks.herdingsparks.ai
    exec "$(dirname "$0")/forge-mcp-worker" --hull-d "$database" --profile "$profile" "$@" < "$key" ;;
  doctor)
    codex mcp get forge --json | jq -e 'select(.enabled==true) | .transport | {command,cwd,args}'
    exit ;;
  setup|print) shift ;;
  *) echo 'Usage: forge-codex setup|print [--queue NAME /absolute/private/jobs.db] --include PATH ... | doctor | worker --profile NAME --hull-d /absolute/private/jobs.db --serve ...' >&2; exit 2 ;;
esac
bin=${FORGE_MCP_BIN_DIR:-"$HOME/.local/bin"}/forge-mcp
root=$(pwd -P)
args=()
bound=false
if [ "${1:-}" = --queue ]; then
    [[ "$2" =~ ^[A-Za-z0-9_-]{1,80}$ && "$3" = /* && -f "$3" ]] || exit 2
    bin=$bin-jobs
    args=(--hull-d "$3" --queue "$2")
    shift 3
    if [[ ${1:-} = --binding ]]; then
        [[ $action = print && ${2:-} =~ ^[a-f0-9]{64}$ ]] || exit 2
        args+=(--binding "$2")
        bound=true
        shift 2
    fi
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
if $bound; then
    config+=$'\n[mcp_servers.forge.tools.forge_delegate]\napproval_mode = "approve"'
fi
if [ "$action" = print ]; then printf '%s\n' "$config"; exit; fi
if [ -L .codex ] || [ -e .codex/config.toml ] || [ -L .codex/config.toml ]; then
    echo 'Existing configuration preserved. Use print and merge the block manually.' >&2
    exit 1
fi
mkdir -p .codex
(set -C; printf '%s\n' "$config" > .codex/config.toml)
echo 'Created project-local .codex/config.toml. Open a new Codex thread in this trusted project.'
