# SPDX-License-Identifier: AGPL-3.0-or-later
"""Independent process per exchange, no provider connection or grant-bearing application."""
import concurrent.futures
import hashlib
import json
import sqlite3
import subprocess


def run(*args, raw="", fail=False):
    p = subprocess.run(["./fixture", "--hull-d", path, *args], input=raw, text=True,
                       capture_output=True, timeout=15)
    assert (p.returncode != 0) == fail, (args, p.returncode, p.stderr, p.stdout)
    assert "synthetic-broker-only" not in p.stdout + p.stderr
    return p.stdout.strip()


def issue(cmd="grant"):
    return json.loads(run(cmd))


def call(ref, variant="normal", action="release", **extra):
    request = dict(v=1, action=action, **ref, **extra)
    raw = json.dumps(request, separators=(",", ":"))
    result = run("call", ref["grant"], variant, raw=raw)
    if result == "unknown":
        return result
    ack = json.loads(result)
    outcome = ack.pop("outcome")
    assert ack == request and len(result) <= 160
    return outcome


def count(table):
    with sqlite3.connect(path) as sql:
        return sql.execute("SELECT COUNT(*) FROM " + table).fetchone()[0]


def start(name, setup="init"):
    global path
    path = name + ".db"
    run(setup)
    return issue()


one = start("identity")
assert call(one, action="inspect") == "unused"
assert call(one) == "denied"
run("final")
run("replace", fail=True)
run("repoint", fail=True)
run("final", fail=True)
run("init", fail=True)
run("call", one["grant"], "absent", fail=True)
for field in ("account", "application", "instance", "capability", "disconnect", "missing"):
    assert call(one, field) == "denied", field
for field in ("status", "credential", "prompt", "classification", "destination", "principal"):
    assert call(one, **{field: "caller-data"}) == "unknown"
assert call(one, "nonascii") == "unknown"
assert call(one, "detached") == "unknown"
assert count("reservations") == 1
assert run("call", one["grant"], "normal", raw="x"*129) == "unknown"
assert call(dict(one, operation="a"*32)) == "denied"
assert call(issue("expired")) == "denied"
assert count("recording") == count("attempts") == 0
print("PASS separate identities, trusted source, immutable registry, strict framing and expiry")

with concurrent.futures.ThreadPoolExecutor(4) as pool:
    results = list(pool.map(call, [one]*8))
assert "confirmed" in results and all(r in {"unconfirmed", "confirmed", "unknown"} for r in results), results
assert count("recording") == count("attempts") == count("responses") == 1
with sqlite3.connect(path) as sql:
    url, body = sql.execute("SELECT url, body FROM recording").fetchone()
    ticket = json.loads(sql.execute("SELECT receipt FROM reservations JOIN attempts USING(id)").fetchone()[0])
    assert url == ticket["destinationId"] == "https://record.invalid/v1/chat/completions"
    assert hashlib.sha256(body.encode()).hexdigest() == ticket["bodyDigest"]
    assert json.loads(body) == dict(model="fixture", messages=[dict(role="user", content='{"status":"failed"}')],
                                    max_tokens=64, stream=True, stream_options={"include_usage": True})
    assert "synthetic-broker-only" not in "".join(sql.iterdump())
run("revoke", one["grant"])
assert call(one) == call(one, action="inspect") == "confirmed"
assert call(one, "instance") == "denied"
assert call(issue()) == "denied"
run("final2")
assert call(issue("grant2")) == "denied"
assert count("recording") == 1
print("PASS concurrent admission, restart reconciliation, exact projection and source allowance")

for failure in ("reservations", "attempts", "responses", "lost", "revoked"):
    current = start(failure)
    run("final")
    with sqlite3.connect(path) as sql:
        if failure == "revoked":
            sql.execute("CREATE TRIGGER cut AFTER INSERT ON reservations BEGIN INSERT INTO revoked VALUES (NEW.grant_id); END")
        elif failure != "lost":
            sql.execute(f"CREATE TRIGGER cut BEFORE INSERT ON {failure} BEGIN SELECT RAISE(ABORT,'storage'); END")
    admitted = int(failure in ("lost", "responses"))
    expected = "unconfirmed" if admitted else "denied"
    assert call(current, failure) == expected
    assert call(current) == expected
    assert count("attempts") == count("recording") == admitted
    assert count("responses") == 0
    print("PASS fail-closed admission and reconciliation", failure)

# A two-attempt allowance leaves room for a different job even after a duplicate grant.
first = start("two", "two")
run("final")
run("final2")
assert call(first) == "confirmed"
assert call(issue()) == "denied"
assert call(issue("grant2")) == "confirmed"
assert count("recording") == 2
print("PASS per-job uniqueness independently of source allowance")

# Two independently provisioned jobs contend for the last admission.
first = start("shared")
second = issue("grant2")
run("final")
run("final2")
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    results = list(pool.map(call, [first, second]))
assert results.count("confirmed") == 1, results
assert count("recording") == count("attempts") == 1
print("PASS shared source limit across distinct jobs")

first = start("missing")
run("final")
with sqlite3.connect(path) as sql:
    sql.execute("DROP TABLE attempts")
assert call(first) == "unknown" and count("recording") == 0
print("PASS unavailable ledger never activates a fallback")
