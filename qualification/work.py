# SPDX-License-Identifier: AGPL-3.0-or-later
"""Each command runs in a fresh process against the same SQLite database."""
import json
import os
import subprocess
import sys

cli = [sys.argv[1], "--hull-d", "workflow.db"]


def run(args, data=None, error=None):
    p = subprocess.run(cli + args.split(), input=json.dumps(data) if data else "", capture_output=True,
                       text=True, timeout=10)
    assert p.returncode == (2 if error else 0), (args, p.stdout, p.stderr)
    result = json.loads(p.stdout)
    if error:
        assert result == {"error": error}, result
    return result


def create(name, steps, error=None):
    return run("--create " + name, dict(cohort="trial1", steps=steps), error)


a = dict(id="locate", mode="deterministic", after=[])
b = dict(id="edit", mode="supervisor", after=["locate"])
c = dict(id="check", mode="supervisor", after=["edit"])
create("bad", [b, a], "invalid_dependency")
create("bad", [a, a], "invalid_dependency")
create("bad", [dict(a, worker="unexpected")], "invalid_step")
assert create("cancel", [a, b, c])["ready"] == ["locate"]
create("cancel", [a], "workflow_exists")
run("--claim cancel edit 1", error="not_ready")
run("--claim cancel locate 1")
run("--claim cancel locate 1", error="stale_revision")
assert run("--status cancel")["steps"][0]["state"] == "running"
r = run("--cancel cancel locate 2")
assert r["done"] and [s["state"] for s in r["steps"]] == ["cancelled", "blocked", "blocked"]
run("--accept cancel locate 3 0", error="not_running")
create("race", [a])
procs = [subprocess.Popen(cli + ["--claim", "race", "locate", "1"], stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE) for _ in range(2)]
outputs = [proc.communicate(timeout=10) for proc in procs]
assert sorted(p.returncode for p in procs) == [0, 2], outputs
assert run("--status race")["revision"] == 2
print("PASS durable claims, stale delivery, dependency gates and cancellation")

for name, step in [("direct", b), ("split", dict(b, mode="delegated", worker="change"))]:
    create(name, [a, step])
    run("--claim " + name + " locate 1")
    assert run("--accept " + name + " locate 2 0")["ready"] == ["edit"]
    run("--claim " + name + " edit 3")
run("--accept direct edit 4 400")
run("--accept split edit 4 8", error="task_not_found")
cmd = ["./mock", "--hull-d", "workflow.db", "--send-snapshot", "local", "--allow-read", "a.ts",
       "--allow-write", "a.ts", "--tools", "write", "--tokens", "4096", "--requests", "3", "--timeout-ms", "20000"]
job = dict(taskId="change", idempotencyKey="delivery", prompt="fix a", supervisorUsage=dict(input=10, output=2),
           files=[dict(path="a.ts", content="old")])
p = subprocess.run(cmd, input="test-only\n" + json.dumps(job), capture_output=True, text=True, timeout=10,
                   env=dict(os.environ, HSCLI_API_HOST="example.invalid"))
assert p.returncode == 0, (p.stdout, p.stderr)
assert run("--accept split edit 4 8")["done"]
r = run("--compare direct split 10 1")
assert r["candidate"]["totals"]["worker"] == 225 and r["candidate"]["totals"]["supervisor"] == 20
assert r["candidate"]["perAccepted"]["units"] == 212.5 and r["baseline"]["perAccepted"]["units"] == 2000
run("--compare split direct 1 1", error="invalid_baseline")
create("unknown", [a, b])
run("--claim unknown locate 1")
run("--accept unknown locate 2 unknown")
run("--claim unknown edit 3")
run("--reject unknown edit 4 80")
run("--compare direct unknown 1 1", error="incomplete_measurement")
print("PASS paired costs, persisted worker receipts, review overhead and incomplete coverage")
