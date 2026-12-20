#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Three fixed read-only reviews. No raw answers, keys or source in the published measurements."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from routing_cases import cases

binary = Path(__file__).resolve().parents[1] / "forge-supervise"
model = "qwen38-flash-fp4l-sm121-tp1"


def run(args, data=None, key=b""):
    body = json.dumps(data).encode() if data else b""
    p = subprocess.run([binary, "--hull-d", "reviews.db", *args], input=key + body,
                       timeout=70, capture_output=True)
    value = json.loads(p.stdout)
    if p.returncode and not (args[0] == "--delegate" and value.get("status") == "failed"):
        raise RuntimeError(value.get("error", "trial_failed"))
    return value


def trial(name, prompt, expected, key):
    step = dict(mode="delegated", id="review", worker=name, after=[], contextBytes=8192)
    run(["--create", name], dict(cohort="B3_typed", steps=[step]))
    run(["--claim", name, "review", "1"])
    question, snippet = prompt.rsplit("\n", 1)
    job = dict(taskId=name, idempotencyKey="trial_" + name, supervisorUsage=dict(input=0, output=0),
               prompt=question.replace("Return an empty array if correct.", "Use the findings array for these codes."),
               files=[dict(path="valid.ts", content=snippet)])
    run(["--delegate", name, "review", "2", model, "--task-class", "review", "--allow-read", "valid.ts",
         "--tools", "none", "--tokens", "3072", "--requests", "1", "--timeout-ms", "45000"], job, key)
    result = run(["--result", name, "review", "2"])
    report = result["evidence"]["value"]
    review = report["review"]
    grades = None
    if review["kind"] == "complete":
        codes = sorted(f["code"] for f in review["findings"])
        grades = dict(findings=len(codes), missing=len(set(expected) - set(codes)),
                      unexpected=len(set(codes) - set(expected)),
                      unrecognized=sum(c not in ("LOW", "HIGH") for c in codes))
    exact = grades is not None and codes == sorted(expected)
    final = run(["--accept" if exact else "--reject", name, "review", str(result["revision"]), "0"])
    records = run(["--receipts", name, "review"])["receipts"]
    assert len(records) == 1 and records[0]["model"] == model and records[0]["status"] == "200"
    print(json.dumps(dict(task=name, kind=review["kind"], grades=grades, accepted=exact, usage=report["usage"]["worker"],
                          evidenceBytes=final["steps"][0]["context"]["spent"], digest=records[0]["bodyDigest"])), flush=True)


if __name__ == "__main__":
    if not os.environ.get("HSCLI_API_HOST") or sys.argv[1:] != ["--synthetic"]:
        sys.exit("Provide an approved host and --synthetic")
    credential = sys.stdin.buffer.readline().strip()
    if not credential:
        sys.exit("Missing key")
    with tempfile.TemporaryDirectory() as work:
        os.chdir(work)
        for phase, name, prompt, expected in cases():
            if phase == "B3":
                trial(name, prompt, expected, credential + b"\n")
