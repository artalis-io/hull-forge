# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import os
import subprocess
import sys


def run(cmd, data=None, error=None, live=False, calls=0):
    raw = json.dumps(data) if data else ""
    proc = subprocess.run(["./mock" if live else sys.argv[1], "--hull-d", "state.db", *cmd.split()],
                          input=("test-only\n" if live else "") + raw, capture_output=True, text=True,
                          timeout=15, env=dict(os.environ, HSCLI_API_HOST="example.invalid" if live else ""))
    assert proc.returncode == (2 if error else 0), (cmd, proc.stdout, proc.stderr)
    assert proc.stderr.count("gateway") == calls, (cmd, proc.stderr)
    assert "private-body" not in proc.stdout and "test-only" not in proc.stdout
    result = json.loads(proc.stdout)
    if error:
        assert result == {"error": error}, result
    return result


files = [dict(path="a.ts", content="function cost() {} // private-body"), dict(path="b.ts", content="cost();")]
capture = dict(version=1, files=files, hull={}, captured="2026-12-20T01:00:00Z")
request = dict(capture=capture, kind="references", target="cost")
plan = dict(cohort="trial", steps=[
    dict(id="find", mode="deterministic", after=[], contextBytes=1200),
    dict(id="change", mode="delegated", worker="job1", after=["find"]),
    dict(id="small", mode="supervisor", after=[], contextBytes=128)])
run("--create flow", plan)
run("--claim flow find 1")
first = run("--allocate flow find 2", request)["evidence"]
assert first["label"] == "project-only" and first["origin"] == "capture"
assert first["value"]["items"][0]["possibleCallers"] == [["b.ts", 1]]
run("--allocate flow find 2", request, "stale_revision")
assert run("--allocate flow find 3", dict(request, known=first["ref"]))["evidence"]["unchanged"]
delta = run("--delta flow find 4", dict(capture=capture, previous={}))["evidence"]
assert delta["total"] == 2
history = run("--history flow find")["references"]
assert [r["revision"] for r in history] == [3, 4, 5]
assert history[0]["ref"] == history[1]["ref"] == first["ref"]
assert all(r["label"] == "project-only" and r["origin"] == "capture" for r in history)
assert "cost" not in json.dumps(history)
run("--accept flow find 5 0")
run("--claim flow change 6")
job = dict(taskId="job1", idempotencyKey="delivery", prompt="fix a", supervisorUsage=dict(input=3, output=1),
           files=[dict(path="a.ts", content="old")])
cmd = "--delegate flow change 7 local --allow-read a.ts --allow-write a.ts --tools write --tokens 4096 --requests 3 --timeout-ms 20000"
run(cmd, dict(job, taskId="wrong"), "worker_mismatch", live=True)
run(cmd + " --task-class review", job, "read_only_task", live=True)
run(cmd + " --task-class unknown", job, "invalid_task_class", live=True)
assert run("--receipts flow change")["receipts"] == []
result = run(cmd, job, live=True, calls=5)
assert result == {"status": "completed", "taskId": "job1"}
assert run(cmd + " --max-output 512", job, live=True) == result
run(cmd + " --max-output 1024", job, "task_conflict", live=True)
run(cmd + " --max-output 0", job, "invalid_max_output", live=True)
run(cmd, dict(job, prompt="different"), "task_conflict", live=True)
summary = run("--result flow change 7")["evidence"]
assert summary["label"] == "project-only" and summary["origin"] == "worker"
audit = run("--receipts flow change")["receipts"]
assert len(audit) == 3 and all(r["status"] == "200" and len(r["bodyDigest"]) == 64 for r in audit)
assert len({r["bodyDigest"] for r in audit}) == 3
assert all(r["version"] == 3 and r["policyRevision"] == 1 and r["origin"] == "worker-session"
           and r["classification"] == "project-only" and r["purpose"] == "worker-inference" for r in audit)
assert "Changed a.ts" not in json.dumps(audit) and "fix a" not in json.dumps(audit)
assert summary["value"]["summary"] == "Changed a.ts" and "patch" not in summary["value"]
assert run("--result flow change 8 " + summary["ref"])["evidence"]["unchanged"]
run("--accept flow change 9 2")
run("--claim flow small 10")
run("--allocate flow small 11", request, "context_exhausted")
current = run("--status flow")
assert run("--history flow small")["references"] == []
assert current["revision"] == 11 and current["steps"][2]["context"]["spent"] == 0
assert current["steps"][1]["measurement"]["worker"] == 225
run("--create other", dict(cohort="trial", steps=[
    dict(id="reuse", mode="delegated", worker="job1", after=[])]))
run("--claim other reuse 1")
run("--result other reuse 2", error="worker_unavailable")
run("--accept other reuse 2 0", error="worker_unavailable")
run(cmd.replace("flow change 7", "other reuse 2"), job, "worker_conflict", live=True)
run("--cancel other reuse 2")
run(cmd.replace("flow change 7", "other reuse 3"), job, "not_running", live=True)
print("PASS supervisor allocation, persistent evidence budget, bound delegation, replay and compact results")

for _ in range(2):
    assert run("--revoke example.invalid local") == dict(revoked=True, host="example.invalid", model="local", revision=1)
assert run("--receipts flow change")["receipts"] == audit
print("PASS idempotent destination revocation preserves historical receipts")
