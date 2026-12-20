# SPDX-License-Identifier: AGPL-3.0-or-later
"""Identify reviewed working tree contents, including new modules and excluding this report."""
from pathlib import Path
import hashlib
import subprocess

root = Path(__file__).resolve().parents[3]
paths = ["lib", "app.ts", "qualification", "tests", "README.md", "AGENT.md",
         "docs/disclosure.md", "docs/roadmap.md", ".github/workflows/ci.yml"]
names = subprocess.check_output(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", *paths],
    cwd=root).split(b"\0")
digest = hashlib.sha256()
count = 0
for name in sorted(set(names) - {b""}):
    path = root / name.decode()
    if path.is_file():
        digest.update(name + b"\0" + hashlib.sha256(path.read_bytes()).digest())
        count += 1
print(count, digest.hexdigest())
if digest.hexdigest() != "557c26c86c54b4989411753b6f667d96f1ce5fb05cc7c3299f8f45e3563b6af3":
    raise SystemExit("Current sources differ from the reviewed snapshot")
