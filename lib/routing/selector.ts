// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Candidate, Evidence, Policy, Profile, Requirements } from "./contracts.ts";

function matches(a: Profile, b: Profile) {
    return a.task === b.task && a.language === b.language && a.domain === b.domain &&
        a.reasoningSteps === b.reasoningSteps && a.risk === b.risk && a.verification === b.verification &&
        a.structured === b.structured && a.contextBand === b.contextBand &&
        a.tools.length === b.tools.length && a.tools.every(t => b.tools.includes(t));
}

function eligibility(r: Requirements, p: Policy, c: Candidate) {
    const allowed = p.allow.find(a => a.deployment === c.deployment);
    if (!allowed || allowed.host !== c.host || allowed.model !== c.model ||
        !allowed.disclosures.includes(r.disclosure) || c.route !== "local") return "destination";
    if (!c.usage || !r.profile.tools.every(t => c.tools.includes(t))) return "capability";
    // A tool turn reserves a probe, the first answer and a complete follow-up.
    const tools = r.profile.tools.length > 0;
    const first = r.input + r.output;
    const follow = tools ? first + r.toolReserve + r.output : 0;
    const probe = tools ? 1024 : 0;
    if (r.requests < (tools ? 3 : 1) || r.tokens < probe + first + follow ||
        (tools && !r.toolReserve) || Math.max(first, follow) > r.profile.contextBand ||
        c.effectiveContext < Math.max(r.profile.contextBand, probe) ||
        c.maxOutput < Math.max(r.output, tools ? 512 : 0) ||
        c.peakMiB > p.maxMemoryMiB || c.p95Ms > Math.min(r.timeoutMs, p.maxP95Ms)) return "resources";
    if (c.critical) return "critical_failure";
    if (!c.accepted || c.absoluteBps < p.floorBps) return "quality";
    if (c.deployment !== p.baseline && c.pairedBps <= -p.marginBps) return "inferiority_unresolved";
    return "eligible";
}

// Validated cohorts have unique IDs, <=512 tasks and <=3,000,000 units/task.
// Cross products including the basis point scale stay below 2^53.
function compare(a: Candidate, b: Candidate) {
    return a.total * b.accepted - b.total * a.accepted || a.p95Ms - b.p95Ms ||
        (a.deployment < b.deployment ? -1 : a.deployment > b.deployment ? 1 : 0);
}

export function select(r: Requirements, p: Policy, e: Evidence, now: number) {
    const refuse = (reason: string) => ({ kind: "refuse", reason });
    if (r.profile.task === "edit") return refuse("edit_disabled");
    if (e.revision !== p.evidenceRevision) return refuse("evidence_mismatch");
    if (!matches(r.profile, e.profile)) return refuse("profile_mismatch");
    if (now < e.measuredAt || now - e.measuredAt > p.maxAgeSeconds) return refuse("expired");
    if (e.tasks < p.minTasks) return refuse("sample_size");
    const deployments = e.candidates.map(c => c.deployment);
    if (new Set(deployments).size !== deployments.length) return refuse("duplicate_deployment");
    const rows = e.candidates.map(c => ({ c, reason: eligibility(r, p, c) }))
        .sort((a, b) => a.c.deployment < b.c.deployment ? -1 : 1);
    const baseline = rows.find(row => row.c.deployment === p.baseline);
    if (!baseline || baseline.reason !== "eligible") return refuse("baseline_" + (baseline?.reason ?? "missing"));
    const base = baseline.c;
    const qualified: Candidate[] = [];
    for (const row of rows) {
        const c = row.c;
        if (row.reason !== "eligible" || c === base) continue;
        if (base.total === 0 || c.total * base.accepted * 10000 >
            base.total * c.accepted * (10000 - p.savingsBps)) row.reason = "savings";
        else qualified.push(c);
    }
    const winner = qualified.sort(compare)[0] ?? base;
    return {
        kind: winner === base ? "baseline" : "recommend",
        destination: { host: winner.host, model: winner.model, deployment: winner.deployment },
        policy: p.revision, evidence: e.revision, objective: p.objective, tasks: e.tasks,
        assessments: rows.map(({ c, reason }) => ({
            deployment: c.deployment, reason, total: c.total, accepted: c.accepted,
            absoluteBps: c.absoluteBps, pairedBps: c.pairedBps
        }))
    };
}
