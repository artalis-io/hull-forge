#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Matched synthetic smoke test. Never save prompts, answer text, credentials or the task database."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

from routing_cases import cases, locations

root = Path(__file__).resolve().parents[1]
live = runpy.run_path(str(root / "qualification/live-routing.py"))
model = live["BASE"]


def run(cmd, data=None, key=None):
    raw = json.dumps(data).encode() if data else b""
    p = subprocess.run([root / "forge-supervise", "--hull-d", "trial.db", *cmd.split()],
                       input=(key or b"") + raw, capture_output=True, timeout=70)
    value = json.loads(p.stdout)
    if p.returncode and not (cmd.startswith("--delegate ") and value.get("status") == "failed"):
        raise RuntimeError((cmd.split()[0], value.get("error", "trial_failed")))
    return value


def supervisor(key, case):
    result = live["trial"](key, model, *case)
    if (result.get("served_model") != [model] or result.get("served_route") != ["local"]
            or result["attempts"] != 1 or "prompt_tokens" not in result or "completion_tokens" not in result):
        raise RuntimeError("unverified supervisor outcome")
    failure = None if result["status"] == "completed" else result["status"]
    return result.get("accepted", False), result["prompt_tokens"] + result["completion_tokens"], failure


def benchmark(key):
    tasks = list(cases())
    modes = {"B1": "deterministic", "B2": "supervisor", "B3": "delegated"}
    def step(arm, phase, name):
        mode = modes[phase] if arm == "assisted" else "supervisor"
        item = dict(id=name, after=[], mode=mode, contextBytes=2048)
        if mode == "delegated":
            item["worker"] = "job_" + name
        return item

    for arm in ("direct", "assisted"):
        run("--create " + arm, dict(cohort="synthetic_v1", steps=[step(arm, p, n) for p, n, _, _ in tasks]))
    sources = {n: [dict(path="a.ts", content=s), dict(path="b.ts", content=u)] for n, s, u, _ in locations()}
    for i, case in enumerate(tasks):
        phase, name, prompt, expected = case
        for arm in (("direct", "assisted") if i % 2 == 0 else ("assisted", "direct")):
            rev = run("--status " + arm)["revision"]
            claim = run(f"--claim {arm} {name} {rev}")
            handle = f"{arm} {name} " + str(claim["revision"])
            tokens = 0
            failure = None
            if arm == "direct" or phase == "B2":
                accepted, tokens, failure = supervisor(key, case)
            elif phase == "B1":
                capture = dict(version=1, files=sources[name], hull={}, captured="2026-12-20T01:00:00Z")
                response = run("--allocate " + handle, dict(capture=capture, kind="spans", target=name))
                spans = response["evidence"]["value"]["items"][0]["spans"]
                accepted = sorted(spans) == sorted(expected)
            else:
                question, snippet = prompt.rsplit("\n", 1)
                job = dict(taskId="job_" + name, idempotencyKey="delivery_" + name,
                           prompt=question + ' Put the JSON array in the summary string. Return no other findings.',
                           files=[dict(path="valid.ts", content=snippet)], supervisorUsage=dict(input=0, output=0))
                run(f"--delegate {handle} {model} --allow-read valid.ts --tools none "
                    "--max-output 1024 --tokens 2048 --requests 1 --timeout-ms 45000", job, key)
                summary = run("--result " + handle)["evidence"]["value"]
                failure = summary.get("error")
                try:
                    answers = json.loads(summary["summary"])
                    accepted = (summary["status"] == "completed" and isinstance(answers, list) and all(isinstance(a, str) for a in answers)
                                and sorted(answers) == sorted(expected) and not summary["truncated"])
                except (KeyError, ValueError, TypeError):
                    failure = failure or "invalid_summary"
                    accepted = False
                if summary.get("truncated"):
                    failure = failure or "truncated_summary"
            verdict = "--accept" if accepted else "--reject"
            rev = run("--status " + arm)["revision"]
            state = run(f"{verdict} {arm} {name} {rev} {tokens}")
            row = state["steps"][i]
            print(json.dumps(dict(arm=arm, phase=phase, task=name, failure=failure, evidenceBytes=row["context"]["spent"],
                                  **row["measurement"])), flush=True)
    print(json.dumps(run("--compare direct assisted 1 1")), flush=True)


def verify():
    path = root / "docs/evidence/supervisor-2026-12-20.jsonl"
    *rows, results = [json.loads(line) for line in path.read_text().splitlines()]
    expected = {(phase, name) for phase, name, _, _ in cases()}
    assert len(rows) == 2 * len(expected) and results["tasks"] == len(expected)
    accepted = {}
    for arm, field in [("direct", "baseline"), ("assisted", "candidate")]:
        group = [r for r in rows if r["arm"] == arm]
        assert {(r["phase"], r["task"]) for r in group} == expected
        assert all(r["reserved"] == 0 and 0 <= r["evidenceBytes"] <= 2048 for r in group)
        accepted[arm] = {r["task"] for r in group if r["accepted"]}
        count = len(accepted[arm])
        assert count == results[field]["accepted"]
        totals = {k: sum(r[k] for r in group) for k in ("supervisor", "worker", "wallMs")}
        totals["units"] = totals["tokens"] = totals["supervisor"] + totals["worker"]
        assert totals == results[field]["totals"]
        assert results[field]["perAccepted"] == {k: v / count for k, v in totals.items()}
    assert len(accepted["direct"] - accepted["assisted"]) == results["losses"]
    assert len(accepted["assisted"] - accepted["direct"]) == results["gains"]
    print("PASS recorded supervisor trial pairs, verdicts, budgets and aggregate costs")


if __name__ == "__main__":
    if sys.argv[1:] == ["--verify"]:
        verify()
        sys.exit(0)
    if not os.environ.get("HSCLI_API_HOST") or sys.argv[1:] != ["--synthetic"]:
        sys.exit("Set the approved fleet host and pass --synthetic")
    credential = sys.stdin.buffer.readline().strip()
    if not credential:
        sys.exit("Missing key")
    with tempfile.TemporaryDirectory() as work:
        os.chdir(work)
        Path("forge-hs").symlink_to(root / "forge-hs")
        benchmark(credential + b"\n")
