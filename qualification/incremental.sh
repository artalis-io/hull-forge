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
# Fork two offline copies of the suspended database for terminal-state controls.
for mode in cancel crash; do
  sqlite3 "$db" ".backup $mode.db"
  (
    db="$tmp/$mode.db"
    serve[1]=$db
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
