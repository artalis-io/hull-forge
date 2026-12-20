// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Measurement } from "./measurement.ts";

type Sample = { id: string, measurement?: Measurement }

function summarize(rows: Sample[], supervisorRate: number, workerRate: number) {
    let accepted = 0, supervisor = 0, worker = 0, wallMs = 0;
    for (const { measurement: m } of rows) {
        check(m && m.supervisor !== null && m.worker !== null && !m.reserved, "incomplete_measurement");
        accepted += Number(m.accepted);
        supervisor += m.supervisor;
        worker += m.worker;
        wallMs += m.wallMs;
    }
    const units = supervisor * supervisorRate + worker * workerRate;
    check([supervisor + worker, wallMs, units].every(Number.isSafeInteger), "measurement_overflow");
    const totals = { supervisor, worker, tokens: supervisor + worker, wallMs, units };
    return { accepted, totals, perAccepted: accepted ?
        Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, v / accepted])) : null };
}

export function compare(direct: Sample[], alternative: Sample[], supervisorRate: number, workerRate: number) {
    check([supervisorRate, workerRate].every(n => Number.isSafeInteger(n) && n >= 0)
        && (supervisorRate || workerRate), "invalid_rates");
    const matched = new Map(alternative.map(s => [s.id, s]));
    check(direct.length && direct.length === matched.size && direct.length === alternative.length &&
        new Set(direct.map(s => s.id)).size === direct.length && direct.every(s => matched.has(s.id)), "unmatched_tasks");
    const baseline = summarize(direct, supervisorRate, workerRate);
    const candidate = summarize(alternative, supervisorRate, workerRate);
    let gains = 0, losses = 0;
    for (const s of direct) {
        const accepted = matched.get(s.id)!.measurement!.accepted;
        if (accepted && !s.measurement!.accepted) gains++;
        if (!accepted && s.measurement!.accepted) losses++;
    }
    return { tasks: direct.length, supervisorRate, workerRate, gains, losses, baseline, candidate };
}
