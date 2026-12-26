#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Exercise real stdio admission and separate worker processes, without a network grant.
set -euo pipefail
jobs=${1:?absolute path to forge-mcp-jobs}
recover=$(dirname "$jobs")/forge-mcp-recover
tmp=$(mktemp -d)
pid=
cleanup() {
  if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
bash qualification/mcp-worker-fixture.sh "$tmp/worker" >"$tmp/build" 2>&1 || { tail "$tmp/build"; exit 1; }
cd "$tmp"
export HSCLI_API_HOST=example.invalid
printf oldA > a.ts
printf oldB > b.ts
db="$tmp/jobs.db"
serve=(--hull-d "$db" --profile fixture --serve demo local 1 patch --incremental)
grant=(--allow-read a.ts --allow-read b.ts --allow-write a.ts --allow-write b.ts --task-class edit
       --tools edit_batch --tokens 8192 --requests 3 --timeout-ms 20000)
call() {
  {
    echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"offline","version":"1"}}}'
    echo '{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}'
    jq -nc --arg name "$1" --argjson args "$2" '{jsonrpc:"2.0",id:2,method:"tools/call",params:{name:$name,arguments:$args}}'
  } | "$jobs" --hull-d "$db" --queue demo --include a.ts --include b.ts | tail -1 | jq -er '.result.content[0].text'
}
printf supporting > 'foo@2.ts'
# Reject an unexportable required change before credential input or registration.
if ./worker "${serve[@]}" "${grant[@]}" --allow-read 'foo@2.ts' --allow-write 'foo@2.ts' </dev/null >log 2>err; then exit 1; fi
grep -qx unsupported_patch_path err
test ! -s log
./worker "${serve[@]}" "${grant[@]}" <<< test-only >log 2>err &
pid=$!
wait_for() {
  for _ in {1..100}; do grep -q "$1" log && return 0; sleep .1; done
  cat log err; return 1
}
wait_for ready
request='{"requestId":"one","prompt":"Refactor both files"}'
call forge_delegate "$request" >/dev/null
wait_for suspended_budget
kill "$pid"
wait "$pid" || true
pid=
id=$(tail -1 log | jq -er .id)
digest=$(tail -1 log | jq -er .checkpoint)
call forge_delegate "$request" | jq -e '.status=="suspended_budget" and .usage.requests==3 and .continuationRequiresOperator and (has("checkpoint") or has("proposal") or has("summary") | not)'
"$recover" --hull-d "$db" "$id" a.ts b.ts >partial
jq -e '.reviewState=="blocked" and (.overlayFailures|index("missing_required_changes"))!=null' partial
test "$(call forge_patch "{\"requestId\":\"one\",\"digest\":\"$digest\"}")" = proposal_unavailable
resume() {
  ./worker "${serve[@]}" --continue "$id" "$1" "${grant[@]}" <<< test-only >next 2>trace
}
deny() {
  if resume "$1"; then exit 1; fi
  ! grep -q gateway trace || exit 1
  grep -qx "$2" trace || { cat trace; exit 1; }
}
deny "$(printf '%064d' 0)" not_suspended
printf changed > b.ts
deny "$digest" grant_mismatch
printf oldB > b.ts
HSCLI_API_HOST=other.invalid deny "$digest" grant_mismatch
sqlite3 "$db" "UPDATE forge_edit_state_v1 SET snapshot=replace(snapshot,'firstEdit','tampered')"
deny "$digest" checkpoint_mismatch
sqlite3 "$db" "UPDATE forge_edit_state_v1 SET snapshot=replace(snapshot,'tampered','firstEdit')"
# Fork offline copies of the suspended database for terminal-state controls.
for mode in cancel crash revoked; do
  sqlite3 "$db" ".backup $mode.db"
  (
    db="$tmp/$mode.db"
    serve[1]=$db
    if [[ $mode == revoked ]]; then
      ./worker --hull-d "$db" --revoke "$(head -1 log | jq -er .binding)" </dev/null | jq -e '.revoked'
      deny "$digest" grant_inactive
      test "$(sqlite3 "$db" 'SELECT count(*) FROM forge_attempts_v1')" = 0
      exit 0
    fi
    if [[ $mode == cancel ]]; then
      call forge_cancel '{"requestId":"one"}' | jq -e '.status=="cancelled"'
      deny "$digest" stale_continuation
    else
      sqlite3 "$db" "INSERT INTO forge_attempts_v1 VALUES ('$id','$id','interrupted')"
      call forge_delegate "$request" | jq -e '.status=="running_or_interrupted" and (has("proposal")|not)'
      deny "$digest" not_suspended
    fi
    if "$recover" --hull-d "$db" "$id" a.ts b.ts >recovered 2>reason; then exit 1; fi
    grep -Eq '^(recovery_unavailable|uncertain_attempt)$' reason
  )
done
resume "$digest" || { cat trace; exit 1; }
cat next
result=$(call forge_delegate "$request")
echo "$result" | jq -e '.status=="completed" and .proposal.files==2 and (.obligations|length)==3 and .verified==false' || { cat trace; echo "$result"; exit 1; }
patch=$(call forge_patch "$(echo "$result" | jq -c '{requestId,digest:.proposal.digest}')")
echo "$patch" | jq -e '(.text|contains("+firstEdit") and contains("+secondEdit")) and .verified==false'
deny "$digest" not_suspended
test "$(sqlite3 "$db" 'SELECT count(*) FROM forge_tasks_v1 WHERE report IS NOT NULL')" = 2
test "$(sqlite3 "$db" 'SELECT count(proposal) FROM forge_tasks_v1')" = 1
test "$(cat a.ts b.ts)" = oldAoldB
echo "PASS incremental delegation, suspension, restart, refusal, replay and combined patch"

# Different final responses must preserve the same private proposal.
for scenario in reject-completion malformed-completion; do
  expected='["missing_complete","empty_summary","unresolved_questions"]'
  if [[ $scenario == malformed-completion ]]; then expected='["invalid_completion_json"]'; fi
  db="$tmp/$scenario.db"
  serve[1]=$db
  ./worker "${serve[@]}" "${grant[@]}" <<< test-only >log 2>err &
  pid=$!
  wait_for ready
  call forge_delegate "$(jq -nc --arg tag "$scenario" '{requestId:"two",prompt:("Refactor both files "+$tag)}')" >/dev/null
  wait_for suspended_budget
  kill "$pid"
  wait "$pid" || true
  pid=
  id=$(tail -1 log | jq -er .id)
  digest=$(tail -1 log | jq -er .checkpoint)
  if "$recover" --hull-d "$db" "$id" --review "$digest" a.ts b.ts >wrong 2>reason; then exit 1; fi
  grep -qx review_unavailable reason
  resume "$digest"
  call forge_result '{"requestId":"two"}' >result.json
  jq -e --argjson expected "$expected" '.status=="failed" and .completionFailures==$expected and
    (has("proposal") or has("privateProposal") or has("checkpoint") or has("summary") | not)' result.json
  "$recover" --hull-d "$db" "$id" a.ts b.ts >recovered
  jq -e --argjson expected "$expected" '.files==2 and .delivery=="approval_required" and .acceptance=="verification_pending"
    and .completionFailures==$expected and .overlayFailures==[] and .reviewState=="private_review"
    and (has("patch") or has("changes")|not)' recovered
  "$recover" --hull-d "$db" "$id" --review "$(jq -er .digest recovered)" a.ts b.ts >review
  jq -e '.changes[0].added==["firstEdit"] and .changes[1].added==["secondEdit"] and (has("patch")|not)' review
  jq -c '{digest,changes}' review >"$scenario.changes"
  if "$recover" --hull-d "$db" "$id" --review "$digest" a.ts b.ts >wrong 2>reason; then exit 1; fi
  grep -qx review_unavailable reason
  test ! -s wrong
  test "$(call forge_patch "$(jq -c '{requestId:"two",digest}' recovered)")" = proposal_unavailable
  test "$(sqlite3 "$db" 'SELECT count(proposal) FROM forge_tasks_v1')" = 0
  sqlite3 "$db" 'SELECT report FROM forge_tasks_v1' >reports
  if grep -q private-response-not-json reports result.json recovered review; then exit 1; fi
  deny "$digest" not_suspended
done
cmp reject-completion.changes malformed-completion.changes
echo "PASS response diagnostics, identical private reviews and denied MCP release"

# A failed operation before any checkpoint must remain diagnosable even without a final answer.
db="$tmp/mismatch.db"
serve[1]=$db
./worker "${serve[@]}" "${grant[@]}" <<< test-only >log 2>err &
pid=$!
wait_for ready
call forge_delegate '{"requestId":"mismatch","prompt":"Refactor both files force-mismatch"}' >/dev/null
wait_for failed
kill "$pid"
wait "$pid" || true
pid=
call forge_result '{"requestId":"mismatch"}' >result.json
jq -e '.status=="failed" and (has("proposal") or has("checkpoint") or has("samples") | not)' result.json
sqlite3 "$db" 'SELECT samples FROM forge_worker_metrics_v1' >metrics
jq -e 'length==3 and .[1].failedOperations==1 and .[1].edits==0 and
    .[1].failures==[{"tool":"edit_batch","phase":"failed","reason":"no_match"}] and
    .[0].failures==[] and .[2].failures==[]' metrics
if grep -Eq 'private-unmatched|a\.ts|b\.ts' metrics || grep -Eq 'no_match|private-unmatched' result.json; then exit 1; fi
echo "PASS private batch failure attribution with no MCP disclosure"

# Exercise separate path receipts only when explicitly granted.
for mode in default private; do
  db="$tmp/reads-$mode.db"
  serve[1]=$db
  opts=()
  if [[ $mode == private ]]; then opts=(--record-read-paths); fi
  ./worker "${serve[@]}" ${opts[@]+"${opts[@]}"} --allow-read a.ts --allow-read b.ts --allow-write a.ts \
    --task-class edit --tools read,edit_batch --tokens 8192 --requests 3 --timeout-ms 20000 <<< test-only >log 2>err &
  pid=$!
  wait_for ready
  call forge_delegate '{"requestId":"scope","prompt":"scope-control"}' >/dev/null
  wait_for failed
  kill "$pid"
  wait "$pid" || true
  pid=
  call forge_result '{"requestId":"scope"}' >result.json
  sqlite3 "$db" 'SELECT samples FROM forge_worker_metrics_v1' >metrics
  jq -e '.[1].failures[0].reason=="outside_selection" and .[2].cachedInput==50' metrics
  if grep -q unselected.h result.json metrics; then exit 1; fi
  if [[ $mode == private ]]; then
    sqlite3 "$db" 'SELECT paths FROM forge_worker_read_paths_v1' |
      jq -e '.==[{"request":2,"path":"unselected.h","outcome":"outside_selection"}]'
  else
    test "$(sqlite3 "$db" "SELECT count(*) FROM sqlite_master WHERE name='forge_worker_read_paths_v1'")" = 0
  fi
done
echo "PASS closed snapshot denial and opt-in private read receipts"

# End the job at the successful batch, with no follow-up inference available.
for mode in final-batch partial-final-batch; do
  db="$tmp/$mode.db"
  serve[1]=$db
  ./worker "${serve[@]}" --allow-read a.ts --allow-read b.ts --allow-write a.ts --allow-write b.ts \
    --task-class edit --tools edit_batch --tokens 8192 --requests 2 --timeout-ms 20000 <<< test-only >log 2>err &
  pid=$!
  wait_for ready
  call forge_delegate "$(jq -nc --arg prompt "$mode" '{requestId:"final",prompt:$prompt}')" >/dev/null
  call forge_result '{"requestId":"final","waitMs":5000}' >result.json
  kill "$pid"
  wait "$pid" || true
  pid=
  jq -e '.usage.requests==2 and .verified==false and (.obligations|length)==3' result.json
  jq -e '.usage.total==150 and .usage.cache=={requests:2,cachedInput:50,uncachedInput:90}' result.json
  test "$(sqlite3 "$db" "SELECT count(*) FROM forge_mcp_releases WHERE kind='result'")" = 2
  if [[ $mode == final-batch ]]; then
    jq -e '.status=="completed" and .proposal.files==2 and .summary=="Review both changes"' result.json
    call forge_patch "$(jq -c '{requestId,digest:.proposal.digest}' result.json)" |
      jq -e '.verified==false and (.text|contains("+firstEdit") and contains("+secondEdit"))'
  else
    jq -e '.status=="failed" and .completionFailures==["missing_required_changes"] and (has("proposal")|not)' result.json
    test "$(sqlite3 "$db" "SELECT count(proposal) FROM forge_tasks_v1")" = 0
  fi
  test "$(cat a.ts)" = oldA && test "$(cat b.ts)" = oldB
done
echo "PASS terminal edit batch, incomplete change refusal and bounded result wait"
