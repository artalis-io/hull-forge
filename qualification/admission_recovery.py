#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Finite reference model for the proposed native protocol. No network, runtime or SQLite."""
from collections import deque
from typing import NamedTuple

# States between durable admission and durable headers all recover as uncertain.
BEFORE = ("idle", "queued", "reserved")
PENDING = ("admitted", "sent", "headers")
CUTS = ("revoke", "expire", "terminate", "policy-change")


class Slot(NamedTuple):
    phase: str = "idle"
    invalid: bool = False
    # Ghost counter for transport handoffs. Recovery cannot read it to decide replay.
    sends: int = 0


def charged(s):
    return s.phase not in BEFORE


def recover(s):
    phase = "idle" if s.phase in BEFORE else "uncertain" if s.phase in PENDING else s.phase
    return s._replace(phase=phase)


def step(s, event, capacity, job_available):
    if event in CUTS:
        return s._replace(invalid=True)
    if event == "inspect" or event == "duplicate":
        return s
    if event == "release" and s.phase == "idle" and not s.invalid:
        return s._replace(phase="queued")
    if event == "prepare" and s.phase == "queued" and not s.invalid:
        return s._replace(phase="reserved")
    if event == "commit" and s.phase == "reserved" and not s.invalid and capacity and job_available:
        return s._replace(phase="admitted")
    if event == "handoff" and s.phase == "admitted" and not s.invalid:
        return s._replace(phase="sent", sends=s.sends + 1)
    if event == "receive" and s.phase == "sent":
        return s._replace(phase="headers")
    if event == "confirm" and s.phase == "headers":
        return s._replace(phase="confirmed")
    if event == "interrupt":
        return recover(s)
    return s


def explore(limit, same_job):
    start = (Slot(), Slot())
    todo, seen = deque([start]), {start}
    events = CUTS + ("release", "prepare", "commit", "handoff", "receive", "confirm",
                     "interrupt", "inspect", "duplicate")
    edges = 0
    while todo:
        pair = todo.popleft()
        spent = sum(map(charged, pair))
        assert spent <= limit and (not same_job or spent <= 1)
        restarted = tuple(map(recover, pair))
        assert tuple(map(recover, restarted)) == restarted
        assert sum(map(charged, restarted)) == spent
        assert all(a.sends == b.sends and b.phase not in PENDING for a, b in zip(pair, restarted))
        if restarted not in seen:
            seen.add(restarted)
            todo.append(restarted)
        for i, current in enumerate(pair):
            assert current.sends <= int(charged(current))
            if current.phase == "confirmed":
                assert current.sends == 1
            for event in events:
                after = step(current, event, spent < limit, not same_job or not charged(pair[1-i]))
                edges += 1
                if charged(current):
                    assert charged(after)
                if current.invalid:
                    assert after.invalid and after.sends == current.sends and charged(after) == charged(current)
                if event in ("inspect", "duplicate"):
                    assert after == current
                if after.sends != current.sends:
                    assert current.phase == "admitted" and event == "handoff" and not current.invalid
                nxt = pair[:i] + (after,) + pair[i+1:]
                if nxt not in seen:
                    seen.add(nxt)
                    todo.append(nxt)
    # Positive witnesses include both crash windows with the same durable outcome.
    for i in range(2):
        assert any(p[i].phase == "confirmed" for p in seen)
        for n in (0, 1):
            assert any(p[i].phase == "uncertain" and p[i].sends == n for p in seen)
    assert any(all(s.phase == "confirmed" for s in p) for p in seen) == (limit == 2 and not same_job)
    print(f"PASS capacity={limit} same_job={same_job} states={len(seen)} local transitions={edges}")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Assertions required")
    for budget in (1, 2):
        for shared in (False, True):
            explore(budget, shared)
