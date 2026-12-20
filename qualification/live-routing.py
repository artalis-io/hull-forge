#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Fixed synthetic smoke trial. Requires an approved HSCLI_API_HOST and key on stdin."""
import json
import os
import subprocess
import sys
import time

from routing_cases import cases

BASE = "qwen38-flash-fp4l-sm121-tp1"
OTHER = "mistral5-nano-e32-sm121-tp1"


def trial(key, model, phase, name, prompt, expected):
    prompt += "\nReply only with a JSON array of unique answer strings. No prose or Markdown."
    start = time.monotonic()
    proc = subprocess.run(["./forge-hs", "--hs", "--max-output", "1024", "--timeout-ms", "45000",
                           "--turn", model, prompt], input=key, capture_output=True, timeout=60)
    elapsed = round(1000 * (time.monotonic() - start))
    events = [json.loads(line) for line in proc.stdout.splitlines()]
    data = [e["data"] for e in events if e["event"] == "agent"]
    metadata = [d["data"] for d in data if d["type"] == "metadata"]
    usage = [d["usage"] for d in data if d["type"] == "usage"]
    attempts = sum(e["event"] == "inference_start" for e in events)
    states = [d for d in data if d["type"] == "state"]
    row = dict(phase=phase, task=name, model=model, wallMs=elapsed, attempts=attempts,
               status=states[-1].get("code", states[-1]["state"]) if states else "unavailable")
    if attempts:
        for field in ("route", "model", "node"):
            row["served_" + field] = sorted({m[field] for m in metadata if m.get(field)})
        if len(usage) == attempts:
            for field in ("prompt_tokens", "completion_tokens"):
                if all(type(u.get(field)) is int for u in usage):
                    row[field] = sum(u[field] for u in usage)
    if (proc.returncode == 0 and row.get("served_model") == [model]
            and row.get("served_route") == ["local"]):
        messages = [d["message"]["content"] for d in data if d["type"] == "message"
                    and d["message"]["role"] == "assistant"]
        try:
            answers = json.loads(messages[-1])
        except (IndexError, ValueError):
            answers = None
        row["structured"] = isinstance(answers, list) and all(type(a) is str for a in answers) and len(set(answers)) == len(answers)
        row["accepted"] = row["structured"] and sorted(answers) == sorted(expected)
    return row


if __name__ == "__main__":
    if not os.environ.get("HSCLI_API_HOST") or sys.argv[1:] != ["--synthetic"]:
        sys.exit("Set the approved fleet host and pass --synthetic")
    key = sys.stdin.buffer.readline()
    blocked = set()
    for i, case in enumerate(cases()):
        for model in ((OTHER, BASE) if i % 2 == 0 else (BASE, OTHER)):
            if model in blocked:
                continue
            result = trial(key, model, *case)
            print(json.dumps(result), flush=True)
            if not result["attempts"] or result.get("served_model") != [model] or result.get("served_route") != ["local"]:
                blocked.add(model)
