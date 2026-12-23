#!/bin/bash
set -eu
# SPDX-License-Identifier: AGPL-3.0-or-later
umask 077
root=$PWD
bin=${1:?absolute path to forge-mcp}
tmp=$(mktemp -d)
export CODEX_HOME=$tmp/home
mkdir -p "$CODEX_HOME"
mkfifo "$tmp/to" "$tmp/from"
worker=
cleanup() {
  if [ -n "${pid:-}" ]; then kill "$pid" 2>/dev/null || true; fi
  if [ -n "$worker" ]; then kill -CONT "$worker" 2>/dev/null || true; kill "$worker" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
if [ "${2:-}" = --jobs ]; then
  bash qualification/mcp-worker-fixture.sh "$tmp/forge-mcp-worker" > "$tmp/build.log" 2>&1 || { tail "$tmp/build.log"; exit 1; }
  setup="$root/scripts/forge-codex.sh"
  cp "$setup" "$tmp/forge-codex"
  cd "$tmp"
  root=$PWD
  printf old > a.ts
  mkdir -p profiles/hscli profiles/hscli-test
  : > profiles/hscli/api-key
  printf 'invalid key\n' > profiles/hscli-test/api-key
  if XDG_STATE_HOME="$tmp/profiles" bash ./forge-codex worker --profile hscli-test \
    --hull-d "$tmp/invalid.db" --serve fixture local 2 patch \
    --allow-read a.ts --allow-write a.ts --task-class edit --tools write --tokens 4096 --requests 3 --timeout-ms 20000 \
    >invalid.log 2>invalid.err; then exit 1; fi
  grep -q '^missing_key$' invalid.err && test ! -s invalid.log || exit 1
  printf 'test-only\n' > profiles/hscli-test/api-key
  XDG_STATE_HOME="$tmp/profiles" bash ./forge-codex worker --profile hscli-test \
    --hull-d "$tmp/jobs.db" --serve fixture local 2 patch \
    --allow-read a.ts --allow-write a.ts --task-class edit --tools write --tokens 4096 --requests 3 --timeout-ms 20000 \
    >worker.log 2>worker.err &
  worker=$!
  for _ in {1..60}; do grep -q '"ready":true' worker.log && break; sleep .1; done
  grep -q '"ready":true' worker.log || { cat worker.err; exit 1; }
  grep -q '"profile":"hscli-test"' worker.log
  FORGE_MCP_BIN_DIR=$(dirname "$bin") bash "$setup" setup --queue fixture "$tmp/jobs.db" --include a.ts
  jq -nr --arg cwd "$root" '"[projects.\($cwd|tojson)]\ntrust_level = \"trusted\""' > "$CODEX_HOME/config.toml"
  bash "$setup" doctor | jq -e --arg command "$bin" '.command==$command'
  if FORGE_MCP_BIN_DIR=$(dirname "$bin") bash "$setup" setup --include a.ts; then exit 1; fi
elif [ "${2:-}" = --project ]; then
  jq -nr --arg cwd "$root" '"[projects.\($cwd|tojson)]\ntrust_level = \"trusted\""' > "$CODEX_HOME/config.toml"
else
  codex mcp add forge -- "$bin" --include lib/project/activity.ts --include tests/test_activity.ts
fi
codex app-server --listen stdio:// < "$tmp/to" > "$tmp/from" 2>"$tmp/log" &
pid=$!

exec 3>"$tmp/to" 4<"$tmp/from"
rpc() {
  printf '%s\n' "$2" >&3
  while IFS= read -r -t 25 line <&4; do
    if printf '%s\n' "$line" | jq -e --argjson id "$1" '.id==$id' >/dev/null; then
      printf '%s\n' "$line" > "$tmp/$1"
      if jq -e 'select(.error) | .error' "$tmp/$1"; then exit 1; fi
      return 0
    fi
  done
  echo "Codex request $1 timed out" >&2
  tail -4 "$tmp/log" >&2
  exit 1
}
rpc 1 '{"id":1,"method":"initialize","params":{"clientInfo":{"name":"forge_test","version":"1"},"capabilities":{"experimentalApi":true}}}'
echo '{"method":"initialized"}' >&3
rpc 2 "$(jq -nc --arg cwd "$root" '{id:2,method:"thread/start",params:{cwd:$cwd,ephemeral:true,sandbox:"read-only",approvalPolicy:"never"}}')"
thread=$(jq -er .result.thread.id "$tmp/2")
call() {
  rpc "$1" "$(jq -nc --argjson id "$1" --arg thread "$thread" --arg tool "$2" --argjson args "$3" '{id:$id,method:"mcpServer/tool/call",params:{threadId:$thread,server:"forge",tool:$tool,arguments:$args}}')"
  jq -c '.result' "$tmp/$1" |cut -c1-550
}
call 4 forge_status '{}'
rpc 3 "$(jq -nc --arg thread "$thread" '{id:3,method:"mcpServerStatus/list",params:{threadId:$thread,serverName:"forge"}}')"
jq -e '.result.data[]|select(.name=="forge")|.tools|keys|index("forge_status")!=null' "$tmp/3"
value() { jq -e ".result.content[0].text | fromjson | $2" "$tmp/$1"; }
if [ -n "$worker" ]; then
  call 5 forge_policy '{}'
  value 5 '.release=="patch" and .limit==2'
  # Hold our own synthetic worker so the cancellation deterministically precedes claim.
  kill -STOP "$worker"
  call 12 forge_delegate '{"requestId":"cancel1","prompt":"This work must never run"}'
  value 12 '.status=="queued"'
  call 13 forge_cancel '{"requestId":"cancel1"}'
  value 13 '.status=="cancelled"'
  kill -CONT "$worker"
  call 6 forge_delegate '{"requestId":"edit1","prompt":"Update a.ts"}'
  for _ in {1..10}; do
    sleep .25
    call 7 forge_result '{"requestId":"edit1"}'
    if value 7 '.status=="completed"' >/dev/null; then break; fi
  done
  value 7 '.status=="completed" and .usage.requests==3 and .verified==false' || { cat worker.err; exit 1; }
  value 7 '.citations.items[0].status=="verified" and .citations.items[0].revision==2 and .citations.items[1].status=="contradicted"'
  digest=$(jq -r '.result.content[0].text|fromjson|.proposal.digest' "$tmp/7")
  call 8 forge_patch "$(jq -nc --arg digest "$digest" '{requestId:"edit1",digest:$digest}')"
  value 8 '.text|contains("+updated")'
  jq -r '.result.content[0].text|fromjson|.text' "$tmp/8" | git apply --check -
  call 9 forge_delegate '{"requestId":"edit1","prompt":"Update a.ts"}'
  value 9 '.status=="completed"'
  call 10 forge_delegate '{"requestId":"edit1","prompt":"Different task"}'
  jq -e '.result.isError' "$tmp/10"
  call 11 forge_patch '{"requestId":"edit1","digest":"0000000000000000000000000000000000000000000000000000000000000000"}'
  jq -e '.result.isError' "$tmp/11"
  call 14 forge_result '{"requestId":"cancel1"}'
  value 14 '.status=="cancelled"'
  call 15 forge_delegate '{"requestId":"extra","prompt":"Exceed the lifetime cap"}'
  jq -e '.result.isError and .result.content[0].text=="queue_limit"' "$tmp/15"
  test "$(cat a.ts)" = old
  test "$(grep -c gateway worker.err)" = 5
  # Private diagnostic counts must cover the probe, edit and response but never reach MCP.
  sqlite3 -readonly "$tmp/jobs.db" 'SELECT samples FROM forge_worker_metrics_v1' | jq -se '
      length==1 and (.[0]|length)==3 and .[0][1].edits==1 and .[0][1].argumentUnits>0 and
      .[0][2].finish=="stop" and .[0][2].textUnits>0 and .[0][2].reasoningTokens==null
      and (tostring|contains("updated")|not)'
  value 7 'has("samples")|not'
  echo "PASS Codex delegation, cancellation, cap, replay and unapplied proposal"
  exit 0
fi
call 5 forge_search '{"kind":"definition","name":"activityRows"}'
call 6 forge_search '{"kind":"callers","name":"activityRows"}'
call 7 forge_search '{"kind":"callers","name":"activityRows","path":"."}'

jq -e '.result.data[]|select(.name=="forge")|.tools|keys==["forge_allocate","forge_context","forge_plan","forge_search","forge_status"]' "$tmp/3"
value 4 '.files==2 and .readOnly'
value 5 '.items[0].path=="lib/project/activity.ts" and .items[0].line==22'
value 5 '.items[0].evidence | startswith("lib/project/activity.ts:22@")'
value 6 '.total==2 and .items[0].path=="tests/test_activity.ts"'
jq -e '.result.isError and .result.content[0].text=="unknown_argument"' "$tmp/7"
echo "Selected source bytes $(cat lib/project/activity.ts tests/test_activity.ts | wc -c), two lookup payload bytes $(jq -jr '.result.content[0].text' "$tmp/5" "$tmp/6" | wc -c)"
echo "PASS Codex project queries and scope rejection"
