#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build the real entries with the native stream replaced by a local SQLite recorder and no host grant."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
host = "example.invalid"
qwen = "qwen38-flash-fp4l-sm121-tp1"
marker = "confidential-fixture"
snapshot = dict(files=[dict(path="a.ts", content=marker)], prompt=marker)
task = dict(snapshot, taskId="worker", idempotencyKey="delivery")
limits = "--allow-read a.ts --tools none --tokens 4096 --requests 1 --timeout-ms 20000"
profiles = {
    "herding": ("--hs --turn local " + marker, None),
    "hs-session": ("new saved --turn local " + marker, None),
    "hs-project": ("--send-snapshot local --tools none", snapshot),
    "hs-project-session": ("--send-snapshot local --interactive --new saved --tools none", snapshot),
    "delegate": ("--send-snapshot local " + limits, task),
    "supervise": ("--delegate plan work 2 local " + limits, task),
    "review-attribution": ("", dict(job=dict(task, files=[dict(path="valid.ts", content=marker)]), expected=[])),
}
# Only synthetic data may enter this recorder.
fake = '''
import { db } from "hull:db";
import type { HttpStream } from "hull:http-client";
const recordStream: Open = async (method, url, options) => {
    let data = "", status = 200;
    if (url.endsWith("/models")) data = JSON.stringify({data: [{id:"local",context_length:8192}, {id:"qwen38-flash-fp4l-sm121-tp1",context_length:8192}]});
    else if (url.endsWith("/hs/key")) data = '{"limits":{"max_tokens":4096}}';
    else {
        const sql = db.default();
        sql.exec("INSERT INTO recordings VALUES (?,?)", [url, String(options.body)]);
        const content = JSON.stringify({summary:"[]", questions:[]});
        data = "data: " + JSON.stringify({choices:[{index:0,delta:{content},finish_reason:"stop"}]}) +
            "\\n\\ndata: " + JSON.stringify({choices:[],usage:{prompt_tokens:40,completion_tokens:10}}) +
            "\\n\\ndata: [DONE]\\n\\n";
    }
    if (method === "POST" && String(options.body).includes("retry-case")) {
        const sql = db.default();
        if (sql.query<{n:number}>("SELECT count(*) AS n FROM recordings")[0].n === 1) {
            if (String(options.body).includes("revoke-now"))
                sql.exec("INSERT INTO forge_disclosure_revocations_v1 VALUES ('example.invalid','local',1)");
            status = 429;
            data = JSON.stringify({error:{code:"queue_full",message:"private-provider-error"}});
        }
    }
    return {status, headers:{"content-type":"text/event-stream"},
        async readText(){const s=data;data="";return s || null;}, close(){}} as unknown as HttpStream;
};
'''


def exercise(name, args, data, denied):
    path = name + str(denied) + ".db"
    model = qwen if name == "review-attribution" else "local"
    with sqlite3.connect(path) as sql:
        sql.execute("CREATE TABLE recordings(url TEXT,body TEXT)")
        if denied:
            sql.execute("CREATE TABLE forge_disclosure_revocations_v1(host TEXT,model TEXT,revision INTEGER,PRIMARY KEY(host,model,revision))")
            sql.execute("INSERT INTO forge_disclosure_revocations_v1 VALUES (?,?,1)", (host, model))

    def invoke(cmd, payload="", rc=0):
        proc = subprocess.run(["./mock", "--hull-d", path, *cmd.split()], input=payload, text=True, timeout=15,
                              env=dict(os.environ, HSCLI_API_HOST=host), capture_output=True)
        assert proc.returncode == rc, (name, denied, proc.stdout[-400:], proc.stderr[-250:])

    if name == "supervise":
        invoke("--create plan", json.dumps(dict(cohort="trial", steps=[dict(id="work", worker="worker", mode="delegated", after=[])])))
        invoke("--claim plan work 1")
    payload = "test-only\n" + (json.dumps(data) if data else "")
    if name == "hs-project-session":
        payload += "\n/quit\n"
    invoke(args, payload, int(denied))
    with sqlite3.connect(path) as sql:
        bodies = sql.execute("SELECT * FROM recordings").fetchall()
        receipts = sql.execute("SELECT receipt FROM forge_disclosures_v1").fetchall()
        assert len(bodies) == len(receipts) == int(not denied), (name, denied, len(bodies), len(receipts))
        if not denied:
            url, body = bodies[0]
            r = json.loads(receipts[0][0])
            assert marker in body and marker not in receipts[0][0]
            assert r["destinationId"] == url and r["deploymentId"] == model
            assert r["bodyDigest"] == hashlib.sha256(body.encode()).hexdigest()
            assert r["classification"] == "project-only"
            assert sql.execute("SELECT status FROM forge_disclosure_responses_v1").fetchall() == [("200",)]


def retry(revoke):
    path = "retry" + str(revoke) + ".db"
    with sqlite3.connect(path) as sql:
        sql.execute("CREATE TABLE recordings(url TEXT,body TEXT)")
    proc = subprocess.run(["./mock", "--hull-d", path, "--hs", "--turn", "local",
                           "retry-case " + ("revoke-now" if revoke else "continue")],
                          input="test-only\n", text=True, timeout=15,
                          env=dict(os.environ, HSCLI_API_HOST=host), capture_output=True)
    assert proc.returncode == int(revoke), proc.stdout
    with sqlite3.connect(path) as sql:
        bodies = sql.execute("SELECT body FROM recordings").fetchall()
        tickets = [json.loads(row[0]) for row in sql.execute("SELECT receipt FROM forge_disclosures_v1")]
        count = 1 if revoke else 2
        assert len(bodies) == len(tickets) == len({t["authorizationId"] for t in tickets}) == count
        assert len(set(bodies)) == 1 and "private-provider-error" not in str(bodies)
        assert all(t["bodyDigest"] == hashlib.sha256(bodies[0][0].encode()).hexdigest() for t in tickets)


with tempfile.TemporaryDirectory() as work:
    os.chdir(work)
    shutil.copytree(root / "lib", "lib")
    transport = Path("lib/egress/transport.ts")
    text = transport.read_text().replace('import { httpClient } from "hull:http-client";', fake)
    text = text.replace("httpClient.async.stream", "recordStream")
    assert "httpClient" not in text
    transport.write_text(text)
    for name, (args, data) in profiles.items():
        source = (root / "qualification" / (name + ".ts.in")).read_text()
        source = source.replace('hosts: ["$HSCLI_API_HOST"]', 'hosts: []')
        assert 'hosts: []' in source
        Path("app.ts").write_text(source)
        subprocess.run(["hull", "build", ".", "-o", str(Path.cwd() / "mock")], check=True, stdout=subprocess.DEVNULL)
        for denied in (False, True):
            exercise(name, args, data, denied)
        if name == "herding":
            retry(False)
            retry(True)
            print("PASS retry reauthorization and revocation after admission error", flush=True)
        print("PASS exact receipt and revocation", name, flush=True)
