#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Synthetic mechanics only. No deployment measurements."""
import copy
import itertools
import json
import subprocess
import sys

from routing_cases import locations


def cohort(n=400, task="review", names=("base", "small")):
    profile = dict(task=task, language="ts", domain="hull", reasoningSteps=2, risk="low",
                   verification="oracle-v1", structured=True, tools=["read"], contextBand=4096)
    fixtures = []
    for i in range(n):
        f = dict(id=f"task{i}", expected=[f"finding{i}"], critical=[])
        if task == "locate":
            f.update(symbol="run", files=[dict(path="a.ts", content="export function run() {}"),
                                         dict(path="b.ts", content="run(); // private-marker")],
                     expected=["def:a.ts:1:17:20", "call:b.ts:1:1:4"])
        if task == "explain":
            f.update(expected=[f"assertion{i}"])
        fixtures.append(f)
    workers, allow = [], []
    for name in names:
        identity = dict(host="hs.invalid", model=name, deployment=name + "-v1")
        allow.append(dict(**identity, disclosures=["synthetic"]))
        observations = [dict(id=f["id"], answers=f["expected"].copy(), completed=True, toolsOk=True,
                             structuredOk=True, peakMiB=2048, acceleratorMs=100 if name == "base" else 60,
                             energyMj=400, wallMs=500, supervisorTokens=10, externalMicros=0,
                             inputTokens=300, outputTokens=50, retries=0) for f in fixtures]
        workers.append(dict(**identity, observations=observations, route="local", usage=True, tools=["read"],
                            effectiveContext=8192, maxOutput=512))
    return dict(version=1, now=200, requirements=dict(profile=profile.copy(), disclosure="synthetic", input=500,
                output=256, toolReserve=512, tokens=4096, requests=3, timeoutMs=1000),
                policy=dict(revision="policy1", evidenceRevision="test1", baseline="base-v1", allow=allow, objective="acceleratorMs",
                            minTasks=n, floorBps=9500, marginBps=200, savingsBps=4000, maxAgeSeconds=120,
                            maxP95Ms=800, maxMemoryMiB=4096),
                cohort=dict(revision="test1", measuredAt=100, supervisor="fixed1", corpus="synthetic1",
                            oracle="known1", toolset="read1", profile=profile, fixtures=fixtures, workers=workers))


def run(data, mode="--preview", invalid=False):
    p = subprocess.run(["./forge-route", mode], input=json.dumps(data), text=True, capture_output=True, timeout=10)
    assert "private-marker" not in p.stdout + p.stderr
    if invalid:
        assert p.returncode == 2 and not p.stdout, p
        return
    assert p.returncode == 0, (p.returncode, p.stderr)
    return json.loads(p.stdout)


def tests():
    sample = cohort(1, "locate")
    r = run(sample, "--evaluate")
    assert r["symbols"] == dict(accepted=1, tasks=1) and r["decision"]["reason"] == "baseline_quality", r
    # Exercise the live B1 fixtures against the index in a synthetic replay.
    examples = list(locations())
    replay = cohort(len(examples), "locate")
    for f, (symbol, source, use, expected) in zip(replay["cohort"]["fixtures"], examples):
        f.update(symbol=symbol, expected=expected,
                 files=[dict(path="a.ts", content=source), dict(path="b.ts", content=use)])
    assert run(replay, "--evaluate")["symbols"] == dict(accepted=3, tasks=3)
    data = cohort(100, "explain")
    for w, missed in zip(data["cohort"]["workers"], [2, 4]):
        for o in w["observations"][:missed]:
            o.update(answers=[])
    r = run(data, "--evaluate")
    assert r["decision"]["reason"] == "baseline_quality"
    low, high = r["candidates"][1]["wilson95"]
    assert abs(low - .90163) < .00001 and abs(high - .98434) < .00001
    data = cohort(names=("base", "small", "tiny"))
    decision = run(data)
    assert decision["destination"]["deployment"] == "small-v1", decision
    for order in itertools.permutations(data["cohort"]["workers"]):
        data["cohort"]["workers"] = order
        assert run(data) == decision
    data = cohort()
    base, small = data["cohort"]["workers"]
    for worker in (base, small):
        for row in worker["observations"][:5]:
            row.update(answers=[])
    assert run(data)["kind"] == "recommend"
    for row in small["observations"][:5]:
        row["answers"] = ["finding" + row["id"][4:]]
    for row in small["observations"][5:10]:
        row.update(answers=[], retries=1)
    small["observations"].reverse()
    r = run(data, "--evaluate")
    c = r["candidates"][1]
    assert c["gains"] == c["losses"] == 5 and c["perAccepted"]["acceleratorMs"] == 24000 / 395
    assert r["decision"]["assessments"][1]["reason"] == "inferiority_unresolved", r["decision"]
    data["cohort"]["fixtures"][6]["critical"] = ["finding6"]
    small["observations"][0]["answers"].append("extra")
    r = run(data, "--evaluate")
    assert r["candidates"][1]["falsePositives"] == 1
    assert r["decision"]["assessments"][1]["reason"] == "critical_failure"
    data = cohort()
    multi = copy.deepcopy(data)
    second = multi["policy"]["allow"][1]
    challenger = multi["cohort"]["workers"][1]
    second["host"] = challenger["host"] = "second.invalid"
    assert run(multi)["destination"] == {k: second[k] for k in ("host", "model", "deployment")}
    second["disclosures"] = ["other"]
    assert run(multi)["kind"] == "baseline"
    second["disclosures"] = ["synthetic"]
    challenger["host"] = "hs.invalid"
    assert run(multi)["assessments"][1]["reason"] == "destination"
    multi["cohort"]["workers"][0]["host"] = "second.invalid"
    assert run(multi)["reason"] == "baseline_destination"
    for change, reason in [
        ({"host": "else.invalid"}, "destination"), ({"route": "auto"}, "destination"),
        ({"model": "other"}, "destination"), ({"usage": False}, "capability"),
        ({"tools": []}, "capability"), ({"effectiveContext": 4095}, "resources"),
        ({"maxOutput": 511}, "resources")]:
        d = copy.deepcopy(data)
        d["cohort"]["workers"][1].update(change)
        r = run(d)
        assert r["kind"] == "baseline" and r["assessments"][1]["reason"] == reason
    for key, value, reason in [
        ("tokens", 3047, "baseline_resources"), ("requests", 2, "baseline_resources"),
        ("timeoutMs", 499, "baseline_resources"), ("disclosure", "private", "baseline_destination"),
        ("profile", dict(data["requirements"]["profile"], domain="keel"), "profile_mismatch"),
        ("profile", dict(data["requirements"]["profile"], task="edit"), "edit_disabled")]:
        d = copy.deepcopy(data)
        d["requirements"][key] = value
        assert run(d)["reason"] == reason
    assert run(dict(data, now=221))["reason"] == "expired"
    assert run(dict(data, now=99))["reason"] == "expired"
    assert run(dict(data, policy=dict(data["policy"], evidenceRevision="other")))["reason"] == "evidence_mismatch"
    assert run(dict(data, policy=dict(data["policy"], minTasks=401)))["reason"] == "sample_size"
    data["policy"]["savingsBps"] += 1
    assert run(data)["assessments"][1]["reason"] == "savings"
    small = data["cohort"]["workers"][1]
    small["observations"][0].update(structuredOk=False, toolsOk=False)
    assert run(data, "--evaluate")["candidates"][1]["accepted"] == 399
    for mutate in [lambda w: w.update(deployment="base-v1"), lambda w: w.pop("route"),
                   lambda w: w["observations"].pop(), lambda w: w["observations"][1].update(id="task0"),
                   lambda w: w["observations"][0].pop("energyMj"), lambda w: w.update(secret="private-marker")]:
        d = copy.deepcopy(data)
        mutate(d["cohort"]["workers"][1])
        run(d, invalid=True)
    run(data, "--execute", invalid=True)
    print("PASS offline routing, paired outcomes, resource limits and preview")


if __name__ == "__main__":
    if sys.argv[1:] == ["--example"]:
        print(json.dumps(cohort(1, "locate"), indent=2))
    else:
        tests()
