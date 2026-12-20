# SPDX-License-Identifier: AGPL-3.0-or-later
"""Black-box stdio client and operator-capture checks. Uses only synthetic files."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

capture = Path(sys.argv[1])
server = Path("forge-mcp").resolve()
data = Path("forge-supervision.json")
setup = {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "check", "version": "1"}}


def message(method, params=None, seq=None):
    line = dict(jsonrpc="2.0", method=method, params=params or {})
    if seq is not None:
        line["id"] = seq
    return json.dumps(line)


def run(lines, success=True):
    proc = subprocess.run(["sh", server.with_suffix(".sh")], input="\n".join(lines) + "\n", text=True, timeout=10,
                          capture_output=True, cwd=server.parent.parent)
    if not success:
        assert proc.returncode == 2 and not proc.stdout, proc
        return []
    assert proc.returncode == 0, proc.stderr
    return [json.loads(line) for line in proc.stdout.splitlines()]


def call(name, args=None):
    return message("tools/call", {"name": name, "arguments": args or {}}, name)


def payload(response):
    result = response["result"]
    assert not result.get("isError"), result
    text = result["content"][0]["text"]
    assert len(text) <= 4096
    return json.loads(text)


start = [message("initialize", setup, 0), message("notifications/initialized"), message("tools/list", {}, 1)]
limited = run(start + [call("forge_status"), call("forge_review")])
assert [t["name"] for t in limited[1]["result"]["tools"]] == ["forge_status", "forge_hull", "forge_allocate", "forge_context"]
assert payload(limited[2])["topics"] == ["context"]
assert limited[3]["error"]["code"] == -32602

source = 'function add(n) { return n + 1; } // private-body\n'
files = [{"path": "math.js", "content": source}, {"path": "use.ts", "content": "add(4);"}]
for name, text in [("typed.ts", 'import { app } from "hull:app"; const n: number = 1;'),
                   ("bad.mts", "enum Example { One }"), ("imports.js", 'import { app } from "hull:app";')]:
    Path(name).write_text(text)
    files.append({"path": name, "content": text})
Path("math.js").write_text(source)
Path("app.lua").write_text('app.manifest({modules={"hull/http-server@1"}})\napp.get("/total", function(req, res) res:text("ok") end)\n')
Path("request").write_text(json.dumps({"prompt": "private-prompt", "files": files}))
patch = [{"path": "math.js", "before": source, "after": "function add(n) { return n + 2; } // private-edit\n"}]
digest = hashlib.sha256(json.dumps(["forge-patch-v1", patch], separators=(",", ":")).encode()).hexdigest()
Path("proposal").write_text(json.dumps(dict(answer="private-answer", patch=patch, digest=digest)))
operator = [sys.executable, capture, "--snapshot", "request", "--proposal", "proposal"]
bad = subprocess.run(operator + ["--validate", "use.ts"], capture_output=True)
assert bad.returncode and not bad.stdout
bundle = subprocess.check_output(operator + ["--manifest", "--routes", "--errors", "--context", "build",
                                             "--validate", "math.js", "--validate", "typed.ts",
                                             "--validate", "bad.mts", "--validate", "imports.js"])
assert b"private-prompt" not in bundle and b"private-answer" not in bundle
data.write_bytes(bundle)
responses = run(["{", message("tools/list", {}, 9)] + start + [
    message("ping", {}, 2), call("forge_status"), call("forge_hull", {"topic": "routes"}),
    call("forge_hull", {"topic": "validation"}), call("forge_plan", {"task": "add"}),
    call("forge_review"), call("forge_hull", {"topic": "eval"}),
    call("forge_status", {"path": "../app.ts"}), call("forge_plan", {"task": "add", "offset": -1}),
    message("notifications/cancelled", {"requestId": "done"}), message("unknown", {}, 8)])
assert len(responses) == 14, responses
assert [r["error"]["code"] for r in responses[:2]] == [-32700, -32002]
assert responses[2]["result"]["protocolVersion"] == setup["protocolVersion"]
assert len(responses[3]["result"]["tools"]) == 6
assert responses[4]["result"] == {}
assert payload(responses[5])["changes"] == 1
assert payload(responses[6])["items"] == [{"method": "GET", "pattern": "/total"}]
plain, typed, enum, imports = payload(responses[7])["items"]
assert plain["ok"] is True
assert typed["ok"] is (True if typed["supported"] else None)
assert imports["ok"] is (True if imports["supported"] else None)
if enum["supported"]:
    assert enum["ok"] is False and "ts.unsupported" in enum["error"]
else:
    assert enum["ok"] is None
print("PASS Hull validation support for TS and JS imports", typed["supported"], imports["supported"])
assert payload(responses[8])["symbols"]["items"][0]["possibleCallers"] == [["use.ts", 1]]
assert payload(responses[9])["digest"] == digest and payload(responses[9])["items"][0]["removedLines"] == 1
assert all(r["result"]["isError"] for r in responses[10:13])
assert responses[13]["error"]["code"] == -32601
assert "private-" not in json.dumps(responses)
assert data.read_bytes() == bundle and Path("math.js").read_text() == source
print("PASS Hull capture, stdio lifecycle, compact planning and review, invalid arguments and field filtering")

lookup = {"kind": "references", "target": "add"}
result = run(start + [call("forge_allocate", lookup), call("forge_context", {"previous": {}})])
answer = payload(result[-2])
assert answer["mode"] == "deterministic" and answer["value"]["items"][0]["possibleCallers"] == [["use.ts", 1]]
previous = {row["path"]: row["ref"] for row in payload(result[-1])["items"]}
result = run(start + [call("forge_allocate", dict(lookup, known=answer["ref"])),
                      call("forge_context", {"previous": previous})])
assert payload(result[-2])["unchanged"] and payload(result[-1])["total"] == 0
print("PASS allocation and incremental context across MCP restarts")

large = json.loads(bundle)
large["hull"]["routes"] = [{"method": "GET", "pattern": "/" + str(i)} for i in range(25)]
data.write_text(json.dumps(large))
pages = run(start + [call("forge_hull", {"topic": "routes", "offset": n}) for n in (0, 12, 24)])[2:]
assert [payload(page)["next"] for page in pages] == [12, 24, None]
for key in ("before", "after"):
    stale = json.loads(bundle)
    stale["proposal"]["patch"][0][key] = "different"
    data.write_text(json.dumps(stale))
    run(start, False)
data.unlink()
run(start, False)
print("PASS paging and rejection of missing captures, stale bases and altered proposals")
