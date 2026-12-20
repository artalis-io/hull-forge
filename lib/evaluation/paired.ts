// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Destination, Objective, Profile } from "../routing/contracts.ts";
import { bounds } from "./statistics.ts";

export type Fixture = {
    id: string, expected: string[], critical: string[],
    symbol?: string, files?: { path: string, content: string }[]
}
export type Observation = Record<Objective, number> & {
    id: string, answers: string[], completed: boolean, structuredOk: boolean, toolsOk: boolean,
    peakMiB: number, inputTokens: number, outputTokens: number, retries: number
}
export type Worker = Destination & {
    route: string, usage: boolean, tools: string[], effectiveContext: number,
    maxOutput: number, observations: Observation[]
}

export function score(f: Fixture, answers: string[]) {
    const missed = f.expected.filter(a => !answers.includes(a));
    const extra = answers.filter(a => !f.expected.includes(a));
    return { misses: missed.length, falsePositives: extra.length,
        critical: missed.some(a => f.critical.includes(a)), exact: !missed.length && !extra.length };
}

// The input boundary aligns every observation by fixture ID before scoring.
function outcomes(fixtures: Fixture[], worker: Worker, profile: Profile) {
    return worker.observations.map((o, i) => {
        const s = score(fixtures[i], o.answers);
        const valid = o.completed && (!profile.structured || o.structuredOk) && (!profile.tools.length || o.toolsOk);
        return { ...s, accepted: valid && s.exact, critical: s.critical || (!valid && !!fixtures[i].critical.length) };
    });
}

export function evaluate(fixtures: Fixture[], workers: Worker[], profile: Profile, baseline: string, objective: Objective) {
    const reference = outcomes(fixtures, workers.find(w => w.deployment === baseline)!, profile);
    const n = fixtures.length;
    return workers.map(worker => {
        const { observations, ...identity } = worker;
        const results = outcomes(fixtures, worker, profile);
        const accepted = results.filter(r => r.accepted).length;
        const gains = results.filter((r, i) => r.accepted && !reference[i].accepted).length;
        const losses = results.filter((r, i) => !r.accepted && reference[i].accepted).length;
        const sum = (key: Objective | "inputTokens" | "outputTokens" | "retries") =>
            observations.reduce((total, o) => total + o[key], 0);
        const totals = {
            acceleratorMs: sum("acceleratorMs"), energyMj: sum("energyMj"), wallMs: sum("wallMs"),
            supervisorTokens: sum("supervisorTokens"), externalMicros: sum("externalMicros"),
            inputTokens: sum("inputTokens"), outputTokens: sum("outputTokens"), retries: sum("retries")
        };
        const interval = bounds(n, accepted, gains, losses, workers.length);
        const sorted = observations.map(o => o.wallMs).sort((a, b) => a - b);
        return {
            ...identity, accepted, gains, losses, ...interval, pairedBps: identity.deployment === baseline ? 0 : interval.pairedBps,
            critical: results.filter(r => r.critical).length,
            misses: results.reduce((s, r) => s + r.misses, 0),
            falsePositives: results.reduce((s, r) => s + r.falsePositives, 0),
            structuredFailures: observations.filter(o => !o.structuredOk).length,
            toolFailures: observations.filter(o => !o.toolsOk).length,
            peakMiB: Math.max(...observations.map(o => o.peakMiB)), p95Ms: sorted[Math.ceil(n * 0.95) - 1],
            total: totals[objective], totals, perAccepted: accepted ?
                Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, v / accepted])) : null
        };
    });
}
