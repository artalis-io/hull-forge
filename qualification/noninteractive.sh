#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
set -euo pipefail
umask 077
bin=${1:?absolute directory with built MCP executables}
tmp=$(mktemp -d)
mkdir "$tmp/mock"
cp qualification/codex-responses.ts.in "$tmp/mock/app.ts"
bash qualification/mcp-worker-fixture.sh "$tmp/mockworker" >"$tmp/build" 2>&1 || { tail "$tmp/build"; exit 1; }
export CODEX_HOME=$tmp/home
mkdir "$CODEX_HOME" "$tmp/src"
unset OPENAI_API_KEY CODEX_API_KEY
cd "$tmp/src"
printf old >a.ts
port=$((30000+RANDOM))
hull "$tmp/mock/app.ts" -d :memory: -b 127.0.0.1 -p "$port" >"$tmp/server" 2>&1 &
server=$!
trap 'kill "$server" "${worker:-}" 2>/dev/null || true; rm -rf "$tmp"' EXIT
digest=$(printf 'Update a.ts' | shasum -a 256|cut -d' ' -f1)
HSCLI_API_HOST=example.invalid "$tmp/mockworker" --hull-d "$tmp/jobs.db" --serve fixture local 1 patch --preauthorize approved "$digest" --expires-at "$(( $(date +%s) + 180 ))000" --allow-read a.ts --allow-write a.ts --task-class edit --tools write --tokens 4096 --requests 3 --timeout-ms 20000 <<< test-only >"$tmp/log" 2>"$tmp/err" &
worker=$!
for i in {1..50}; do grep -q ready "$tmp/log" && break; sleep .1; done
binding=$(jq -er .binding "$tmp/log")
test -n "$binding"
print_config() {
  FORGE_MCP_BIN_DIR="$bin" bash "$bin/forge-codex" print --queue fixture "$tmp/jobs.db" --binding "$1" --include a.ts
}
if print_config "$(printf '%064d' 0)" >invalid; then exit 1; fi
test ! -s invalid
print_config "$binding" >"$tmp/bound"
# The simulated model submits exactly the same call in each fresh thread.
trial() {
  cat >"$CODEX_HOME/config.toml" <<EOF
[model_providers.fixture]
name="Fixture"
base_url="http://127.0.0.1:$port/v1"
wire_api="responses"
EOF
  if [[ $1 = default ]]; then
    sed '/^\[mcp_servers.forge.tools/,$d' "$tmp/bound" >>"$CODEX_HOME/config.toml"
  else
    cat "$tmp/bound" >>"$CODEX_HOME/config.toml"
  fi
  kill -0 "$server"
  codex exec --ephemeral --no-subagents --skip-git-repo-check -s read-only --json -m fixture \
    -c 'model_provider="fixture"' "Submit the approved fixture" >"$tmp/$1.events" 2>"$tmp/$1.err"
  jq -se '[.[]|select(.type=="turn.completed")]|length==1 and .[0].usage.input_tokens==0' "$tmp/$1.events"
}
trial default
jq -se 'any(.[]; .item.tool=="forge_delegate" and .item.status=="failed" and
    (.item.error.message | contains("approval")))' "$tmp/default.events"
test "$(sqlite3 "$tmp/jobs.db" 'SELECT count(*) FROM forge_mcp_jobs')" = 0
test ! -s "$tmp/err"
# A client with tool approval still cannot change the approved request.
for pair in '{"requestId":"other","prompt":"Update a.ts"}' '{"requestId":"approved","prompt":"Change the task"}'; do
  {
    echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"offline","version":"1"}}}'
    echo '{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}'
    jq -nc --argjson args "$pair" '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"forge_delegate",arguments:$args}}'
  } | "$bin/forge-mcp-jobs" --hull-d "$tmp/jobs.db" --queue fixture --binding "$binding" --include a.ts |
    tail -1 | jq -e '.result.isError==true'
done
test "$(sqlite3 "$tmp/jobs.db" 'SELECT count(*) FROM forge_mcp_jobs')" = 0
test ! -s "$tmp/err"
trial bound
jq -se 'any(.[]; .item.tool=="forge_delegate" and .item.status=="completed")' "$tmp/bound.events"
for i in {1..100}; do grep -q completed "$tmp/log" && break; sleep .1; done
grep -q completed "$tmp/log"
HSCLI_API_HOST=example.invalid "$bin/forge-mcp-worker" --hull-d "$tmp/jobs.db" --revoke "$binding" </dev/null | jq -e '.revoked'
trial replay
jq -se 'any(.[]; .item.tool=="forge_delegate" and .item.status=="completed" and
    (.item.result.content[0].text | fromjson | .status=="completed" and .verified==false))' "$tmp/replay.events"
test "$(sqlite3 "$tmp/jobs.db" 'SELECT count(*) FROM forge_mcp_jobs')" = 1
test "$(sqlite3 "$tmp/jobs.db" 'SELECT count(proposal) FROM forge_tasks_v1')" = 1
test "$(grep -c gateway "$tmp/err")" = 5
test "$(cat a.ts)" = old
echo 'PASS offline Codex exec default denial, bound approval, revocation and historical replay'
