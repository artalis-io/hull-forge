// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import type { Policy, Profile, Requirements } from "../routing/contracts.ts";
import type { Fixture, Observation, Worker } from "../evaluation/paired.ts";

function valid(value: unknown): asserts value { check(value, "invalid_cohort"); }

function fields(value: unknown, names: string) {
    const keys = names.split(" ");
    valid(record(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)));
    return value;
}

function integer(v: unknown, min = 1, max = 3000000) {
    valid(typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max);
    return v;
}

function flag(v: unknown) {
    valid(typeof v === "boolean");
    return v;
}

function id(v: unknown) {
    valid(typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(v));
    return v;
}

function list(v: unknown, max = 16, min = 0): unknown[] {
    valid(Array.isArray(v) && v.length >= min && v.length <= max);
    return v;
}

function unique(values: string[]) {
    valid(new Set(values).size === values.length);
    return values;
}

function ids(value: unknown) { return unique(list(value, 32).map(id)).sort(); }

function profile(value: unknown): Profile {
    const v = fields(value, "task language domain reasoningSteps risk verification structured tools contextBand");
    const task = v.task;
    valid(task === "locate" || task === "explain" || task === "review" || task === "edit");
    const tools = ids(v.tools);
    valid(tools.every(t => ["read", "ls", "find", "grep"].includes(t)));
    return { task, language: id(v.language), domain: id(v.domain), reasoningSteps: integer(v.reasoningSteps),
        risk: id(v.risk), verification: id(v.verification), structured: flag(v.structured), tools,
        contextBand: integer(v.contextBand) };
}

function requirements(value: unknown): Requirements {
    const v = fields(value, "profile disclosure input output toolReserve tokens requests timeoutMs");
    return { profile: profile(v.profile), disclosure: id(v.disclosure), input: integer(v.input),
        output: integer(v.output), toolReserve: integer(v.toolReserve, 0), tokens: integer(v.tokens, 1, 131072),
        requests: integer(v.requests, 1, 16), timeoutMs: integer(v.timeoutMs, 1, 180000) };
}

function destination(v: Record<string, unknown>) {
    const host = id(v.host), model = id(v.model), deployment = id(v.deployment);
    valid(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) && deployment !== model);
    return { host, model, deployment };
}

function policy(value: unknown): Policy {
    const v = fields(value, "revision evidenceRevision baseline allow objective minTasks floorBps marginBps savingsBps maxAgeSeconds maxP95Ms maxMemoryMiB");
    const objective = v.objective;
    valid(objective === "acceleratorMs" || objective === "wallMs" || objective === "energyMj" ||
        objective === "supervisorTokens" || objective === "externalMicros");
    const allow = list(v.allow, 8, 1).map(item => {
        const a = fields(item, "host model deployment disclosures");
        return { ...destination(a), disclosures: ids(a.disclosures) };
    });
    unique(allow.map(a => a.deployment));
    // Each globally unique deployment pins its own host, model and disclosures.
    return { revision: id(v.revision), evidenceRevision: id(v.evidenceRevision), baseline: id(v.baseline), objective, allow, minTasks: integer(v.minTasks, 1, 512),
        floorBps: integer(v.floorBps, 1, 10000), marginBps: integer(v.marginBps, 0, 10000),
        savingsBps: integer(v.savingsBps, 1, 10000), maxAgeSeconds: integer(v.maxAgeSeconds, 1, 31536000),
        maxP95Ms: integer(v.maxP95Ms), maxMemoryMiB: integer(v.maxMemoryMiB) };
}

function fixture(value: unknown, locate: boolean): Fixture {
    const v = fields(value, locate ? "id expected critical symbol files" : "id expected critical");
    const f = { id: id(v.id), expected: ids(v.expected), critical: ids(v.critical) };
    valid(f.critical.every(a => f.expected.includes(a)));
    if (!locate) return f;
    const symbol = id(v.symbol);
    valid(/^[A-Za-z_]\w*$/.test(symbol));
    const files = list(v.files, 16, 1).map(item => {
        const file = fields(item, "path content");
        valid(typeof file.content === "string" && file.content.length <= 16384);
        return { path: id(file.path), content: file.content };
    });
    unique(files.map(file => file.path));
    valid(f.expected.some(a => a.startsWith("def:")));
    for (const answer of f.expected) {
        const [kind, path, line, start, end] = answer.split(":");
        valid(/^(def|call):[^:]+:[1-9]\d*:[1-9]\d*:[1-9]\d*$/.test(answer));
        const source = files.find(file => file.path === path)?.content.split(/\r\n?|\n/)[Number(line) - 1];
        valid(source && Number(end) === Number(start) + symbol.length &&
            source.slice(Number(start) - 1, Number(end) - 1) === symbol);
    }
    return { ...f, symbol, files };
}

function observation(value: unknown): Observation {
    const v = fields(value, "id answers completed structuredOk toolsOk peakMiB acceleratorMs energyMj wallMs supervisorTokens externalMicros inputTokens outputTokens retries");
    return { id: id(v.id), answers: ids(v.answers), completed: flag(v.completed), structuredOk: flag(v.structuredOk),
        toolsOk: flag(v.toolsOk), peakMiB: integer(v.peakMiB), acceleratorMs: integer(v.acceleratorMs, 0),
        energyMj: integer(v.energyMj, 0), wallMs: integer(v.wallMs), supervisorTokens: integer(v.supervisorTokens, 0),
        externalMicros: integer(v.externalMicros, 0), inputTokens: integer(v.inputTokens), outputTokens: integer(v.outputTokens, 0),
        retries: integer(v.retries, 0) };
}

function worker(value: unknown, fixtures: Fixture[]): Worker {
    const v = fields(value, "host model deployment route usage tools effectiveContext maxOutput observations");
    const rows = new Map(list(v.observations, fixtures.length, fixtures.length).map(item => {
        const o = observation(item);
        return [o.id, o];
    }));
    const observations = fixtures.map(f => {
        const row = rows.get(f.id);
        valid(row);
        return row;
    });
    return { ...destination(v), route: id(v.route), usage: flag(v.usage), tools: ids(v.tools),
        effectiveContext: integer(v.effectiveContext), maxOutput: integer(v.maxOutput), observations };
}

export function decode(value: unknown) {
    const v = fields(value, "version now policy requirements cohort");
    valid(v.version === 1);
    const p = policy(v.policy);
    const c = fields(v.cohort, "revision measuredAt supervisor corpus oracle toolset profile fixtures workers");
    const tested = profile(c.profile);
    const fixtures = list(c.fixtures, 512, 1).map(item => fixture(item, tested.task === "locate"));
    unique(fixtures.map(f => f.id));
    const workers = list(c.workers, 8, 1).map(item => worker(item, fixtures))
        .sort((a, b) => a.deployment < b.deployment ? -1 : 1);
    valid(unique(workers.map(w => w.deployment)).includes(p.baseline));
    const manifest = { revision: id(c.revision), measuredAt: integer(c.measuredAt, 1, 9999999999),
        supervisor: id(c.supervisor), corpus: id(c.corpus), oracle: id(c.oracle), toolset: id(c.toolset),
        profile: tested, tasks: fixtures.length };
    return { now: integer(v.now, 1, 9999999999), policy: p, requirements: requirements(v.requirements),
        fixtures, workers, manifest };
}
