# SPDX-License-Identifier: AGPL-3.0-or-later
"""Review supplement. Change abstract predicates in memory only, retaining the original queries."""
from pathlib import Path
import subprocess
root = Path(__file__).resolve().parents[3]
source = (root / "qualification/disclosure.smt2").read_text()
if not __debug__:
    raise SystemExit("Run without Python optimization to enable test assertions.")

def solve(model):
    run = subprocess.run(['z3','-in'], input=model, text=True, capture_output=True, check=True, timeout=10)
    return run.stdout.splitlines()


expected = ['sat'] * 3 + ['unsat'] * 5
assert solve(source) == expected
controls = [
    ('non-vacuity', '(define-fun sent () Bool (= final 3))', '(define-fun sent () Bool false)', 0),
    ('authorization', '(and valid (= url allowedHost)', '(and true (= url allowedHost)', 3),
    ('classification', '(= purpose k) (= label 1)', '(= purpose k) (= label 0)', 4),
    ('payload', '(= sentBody body)', 'true', 5),
    ('destination URL', '(= sentUrl url)', 'true', 6),
    ('deployment', '(= sentDeployment deployment)', 'true', 6),
    ('freshness', '(= used 2) live attempted', '(= used 2) true attempted', 7),
    ('receipt', '(and issue reserved)', '(and issue true)', 7),
    ('identity', '(= saved 1) authenticUnused', '(= saved 1) true', 7),
    ('attempt', '(= used 2) live attempted', '(= used 2) live true', 7)
]
for name, old, new, idx in controls:
    assert source.count(old) == 1
    observed = solve(source.replace(old, new))
    assert len(observed) == 8 and observed[idx] == ('unsat' if idx == 0 else 'sat'), (name,observed)
    if idx == 0:
        assert observed[:3] == ['unsat'] * 3
    print(name, *observed)
