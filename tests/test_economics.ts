// SPDX-License-Identifier: AGPL-3.0-or-later
import { compare } from "../lib/economics/compare.ts";
import { receipt } from "../lib/economics/receipt.ts";

test("paired totals charge rejected attempts and preserve zero-acceptance uncertainty", () => {
    const failed = receipt(false, 40, 100, 0);
    const passed = receipt(true, 20, 50, 0);
    const left = [{id: "a", measurement: failed}, {id: "b", measurement: passed}];
    const right = [{id: "b", measurement: failed}, {id: "a", measurement: passed}];
    const r = compare(left, right, 2, 1);
    test.eq(r.gains, 1);
    test.eq(r.losses, 1);
    test.eq(r.baseline.perAccepted?.units, 300);
    test.eq(r.baseline.perAccepted?.wallMs, 60);
    test.eq(compare(left, left.map(s => ({ ...s, measurement: failed })), 1, 1).candidate.perAccepted, null);
});

test("incomplete or stale worker evidence cannot establish costs", () => {
    const worker = { taskId: "a", status: "failed" as const, startedAt: 12, elapsedMs: 2,
        usage: { supervisor: null, worker: { requests: 1, input: 0, output: 0, total: 0, reserved: 200 } } };
    const m = receipt(false, 10, 0, 10, worker);
    test.eq(m.supervisor, null);
    const rows = [{ id: "a", measurement: m }];
    let rejected = 0;
    for (const fn of [() => compare(rows, rows, 1, 1), () => receipt(false, 10, 0, 13, worker),
        () => receipt(true, 10, 0, 10, worker), () => compare(rows, [], 1, 1)]) {
        try { fn(); } catch { rejected++; }
    }
    test.eq(rejected, 4);
});
