# SPDX-License-Identifier: AGPL-3.0-or-later
"""Run only the three fixed review fixtures, with expected answers held outside the job."""
import json
import os
import subprocess
import sys
from routing_cases import cases

if len(sys.argv) != 3 or not os.environ.get("HSCLI_API_HOST"):
    sys.exit("Provide the approved host and staged trial executable")
key = sys.stdin.buffer.readline().strip()
for phase, name, prompt, expected in cases():
    if phase != "B3":
        continue
    question, snippet = prompt.rsplit("\n", 1)
    job = dict(taskId="job_" + name, idempotencyKey="delivery_" + name,
               prompt=question + ' Put the JSON array in the summary string. Return no other findings.',
               files=[dict(path="valid.ts", content=snippet)], supervisorUsage=dict(input=0, output=0))
    p = subprocess.run(sys.argv[1:], input=key + b"\n" + json.dumps(dict(job=job, expected=expected)).encode(),
                       capture_output=True, timeout=60)
    result = json.loads(p.stdout)
    print(json.dumps(dict(task=name, **result)), flush=True)
    if p.returncode and result.get("error") != "output_exhausted":
        sys.exit(1)
