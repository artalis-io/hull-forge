#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Run only preselected upstream test bodies in an independent pinned checkout.
set -eu
cd "${1:?pass the path to the built psi checkout}"
test "$(git rev-parse HEAD)" = 6ff49a026dac702227338a3983e4b0e8b4971fd6
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME="$work"
for name in agent/control_queues_default_one_at_a_time providers/provider_loop_concurrent_tool_results providers/provider_loop_does_not_retry_partial_transport providers/provider_loop_queued_steering_continues providers/provider_loop_retries_empty_transport tool/read tools/set_active_filters agent/model_output_limit \
    compaction/runtime_preflight compaction/runtime_overflow_retry compaction/model_thresholds_and_overflow \
    compaction/plan_preserves_tool_results compaction/snaps_past_orphan_tool_result \
    session/compaction_preserves_sibling_branches; do
    for file in tests/lua/$name.lua; do
        git diff --exit-code HEAD -- "$file"
        expected=$(sed -n 's/^expect = "\(.*\)"$/\1/p' "$file")
        actual=$(build/psi --no-extensions --no-trust --eval "local TMP='$work'; $(cat "$file")")
        printf '%s  %s\n' "$file" "$actual"
        test "$actual" = "$expected"
    done
done
