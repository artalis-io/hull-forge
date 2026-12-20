#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Operator-only capture from a trusted Hull checkout. No commands from JSON."""
import argparse
import datetime
import json
from pathlib import Path
import re
import subprocess
import sys


def load(path):
    with open(path, "rb") as stream:
        raw = stream.read(2097153)
    if len(raw) > 2097152:
        raise ValueError("input too large")
    return json.loads(raw)


def agent(*args):
    run = subprocess.run(["hull", "agent", *args], stdin=subprocess.DEVNULL,
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=15)
    if len(run.stdout) > 262144:
        raise ValueError("Hull output too large")
    data = json.loads(run.stdout)
    if args[0] == "validate" and isinstance(data, dict):
        error = data.get("error", "")
        if ("unsupported file extension" in error or "needs the JavaScript frontend" in error
                or "could not load module" in error):
            return {"ok": None, "findings": [], "error": error}
    if not isinstance(data, dict) or (run.returncode and not (args[0] == "validate" and data.get("ok") is False)):
        raise ValueError("Hull capture failed for " + args[0])
    return data


def collect(args, files):
    facts = {}
    if args.manifest:
        m = agent("manifest", ".")
        facts["manifest"] = [{"runtime": m["runtime"], "mode": m["mode"],
                              "modules": sorted(m["modules"]), "declared": m["declared"]}]
    if args.routes:
        facts["routes"] = [{"method": row["method"], "pattern": row["pattern"]}
                           for row in agent("routes", ".")["routes"]]
    if args.errors:
        report = agent("errors", ".")
        rows = facts["errors"] = []
        if "error" in report:
            rows.append({"message": report["error"][:512]})
        elif not isinstance(report.get("errors"), list) or report["errors"]:
            raise ValueError("unknown error format")
        if "ignored" in report or "types_ignored" in report:
            rows.append({"message": "Hull ignored unverified diagnostics"})
        if "types" in report:
            types = report["types"]
            rows.append({"message": f'Type diagnostics: {types["status"]}, errors: {types["errors"]}'})
            rows.extend({"message": d["message"][:512]} for d in types["diagnostics"])
    if args.context:
        facts["context"] = []
        for task in dict.fromkeys(args.context):
            if not re.fullmatch(r"[a-z0-9_-]{1,48}", task):
                raise ValueError("invalid task")
            doc = agent("context", "--task=" + task, "--level=minimal")
            if doc["task"] != task or doc["level"] != "minimal":
                raise ValueError("unexpected context")
            text = doc["content"]
            facts["context"].append({"task": task, "text": text[:768], "truncated": len(text) > 768})
    if args.validate:
        facts["validation"] = []
        by_path = {f["path"]: f["content"] for f in files}
        for path in dict.fromkeys(args.validate):
            file = Path(path)
            if (path not in by_path or file.suffix not in (".js", ".lua", ".ts", ".mts") or file.is_absolute()
                    or ".." in file.parts or file.resolve() != Path.cwd() / file or not file.is_file()
                    or file.stat().st_size > 32768 or file.read_bytes() != by_path[path].encode()):
                raise ValueError("validation requires a matching imported JS, TS, MTS or Lua file")
            result = agent("validate", "./" + path)
            facts["validation"].append({"path": path, "ok": result["ok"],
                                        "findings": len(result["findings"]), "error": result.get("error", "")[:512]})
    return facts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", help="Forge import JSON")
    parser.add_argument("--proposal", help="Forge proposal JSON for the same snapshot")
    for key in ("manifest", "routes", "errors"):
        parser.add_argument("--" + key, action="store_true")
    for key in ("validate", "context"):
        parser.add_argument("--" + key, action="append", default=[])
    args = parser.parse_args()
    if args.proposal and not args.snapshot:
        parser.error("--proposal needs --snapshot")
    files = [{"path": f["path"], "content": f["content"]} for f in load(args.snapshot)["files"]] if args.snapshot else []
    facts = collect(args, files)
    if not facts and not files:
        parser.error("select specific Hull facts or provide a snapshot")
    capture = dict(version=1, captured=datetime.datetime.now(datetime.timezone.utc).isoformat(), files=files, hull=facts)
    if args.proposal:
        proposal = load(args.proposal)
        capture["proposal"] = {key: proposal[key] for key in ("patch", "digest")}
    payload = json.dumps(capture, ensure_ascii=False, separators=(",", ":"))
    if len(payload.encode()) > 2097152:
        raise ValueError("capture exceeds 2 MiB")
    print(payload, end="")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.SubprocessError) as error:
        sys.exit(f"Capture failed: {error}")
