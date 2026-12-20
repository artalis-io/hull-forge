// SPDX-License-Identifier: AGPL-3.0-or-later
import { lower, bounds } from "../lib/evaluation/statistics.ts";
import { select } from "../lib/routing/selector.ts";
import type { Candidate, Policy, Requirements } from "../lib/routing/contracts.ts";

test("binomial inversion matches endpoint and interior cases", () => {
    test.eq(lower(0, 100, 0.05), 0);
    test.ok(Math.abs(lower(512, 512, 0.05) - Math.pow(0.05, 1 / 512)) < 1e-12);
    test.ok(Math.abs(lower(1, 200, 0.05) - (1 - Math.pow(0.95, 1 / 200))) < 1e-12);
    test.ok(Math.abs(lower(50, 100, 0.025) - 0.3983211295033) < 1e-10);
    test.ok(bounds(100, 98, 0, 0, 2).absoluteBps < 9500);
});

const req: Requirements = {
    profile: { task: "review", language: "ts", domain: "hull", reasoningSteps: 2, risk: "low",
        verification: "seed", structured: true, tools: [], contextBand: 2048 },
    disclosure: "synthetic", input: 512, output: 256, toolReserve: 0, tokens: 768, requests: 1, timeoutMs: 200
};
const base: Candidate = {
    deployment: "a", model: "stable", host: "hs.invalid", route: "local", usage: true, tools: [],
    effectiveContext: 2048, maxOutput: 256, accepted: 500, critical: 0, absoluteBps: 9500, pairedBps: 0,
    total: 10000, peakMiB: 200, p95Ms: 200
};
const other = { ...base, deployment: "b", total: 9000 };
const policy: Policy = { revision: "p", baseline: "a", evidenceRevision: "e", minTasks: 500,
    objective: "wallMs", floorBps: 9500, marginBps: 200, savingsBps: 1000, maxAgeSeconds: 100,
    maxP95Ms: 200, maxMemoryMiB: 200, allow: [base, other].map(c => ({ ...c, disclosures: ["synthetic"] })) };

function decide(candidates: Candidate[]) {
    return select(req, policy, { revision: "e", measuredAt: 1, profile: req.profile, tasks: 500, candidates }, 101);
}

test("all combinations of destination, capacity, quality, paired evidence and savings", () => {
    for (let mask = 0; mask < 128; mask++) {
        const c = { ...other, route: mask & 1 ? "cloud" : "local", peakMiB: mask & 2 ? 201 : 200,
            absoluteBps: mask & 4 ? 9499 : 9500, pairedBps: mask & 8 ? -200 : -199,
            critical: mask & 16 ? 1 : 0, total: mask & 32 ? 9001 : 9000 };
        const a = { ...base, usage: !(mask & 64) };
        const d = decide([a, c]);
        test.eq(d.kind, mask & 64 ? "refuse" : mask ? "baseline" : "recommend");
        test.eq(JSON.stringify(d), JSON.stringify(decide([c, a])));
    }
    test.eq(decide([]).kind, "refuse");
    test.eq(decide([base, base]).kind, "refuse");
    test.eq(decide([base, { ...other, accepted: 499 }]).kind, "baseline");
    test.eq(decide([{ ...base, total: 0 }, { ...other, total: 0 }]).kind, "baseline");
});
