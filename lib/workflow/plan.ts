// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import type { Measurement } from "../economics/measurement.ts";

type Step = {
    id: string, after: string[], mode: "deterministic" | "supervisor" | "delegated", worker?: string,
    state: "pending" | "running" | "accepted" | "rejected" | "cancelled" | "blocked",
    context?: { limit: number, spent: number },
    started?: number, measurement?: Measurement
}
export type Plan = { id: string, cohort: string, revision: number, steps: Step[] }

export function identifier(value: unknown) {
    check(typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value), "invalid_id");
    return value;
}

// Requiring dependencies first gives a topological order for the single-pass reducer.
export function plan(id: string, input: unknown): Plan {
    check(record(input) && Object.keys(input).length === 2 && Array.isArray(input.steps)
        && input.steps.length && input.steps.length <= 64, "invalid_plan");
    const seen = new Set<string>(), workers = new Set<string>();
    const steps: Step[] = input.steps.map(s => {
        check(record(s) && Array.isArray(s.after) && s.after.length <= 16, "invalid_step");
        const key = identifier(s.id), mode = s.mode, after = s.after.map(identifier).sort();
        check(!seen.has(key) && new Set(after).size === after.length && after.every(d => seen.has(d)), "invalid_dependency");
        seen.add(key);
        check(mode === "supervisor" || mode === "deterministic" || mode === "delegated", "invalid_mode");
        const worker = mode === "delegated" ? identifier(s.worker) : undefined;
        const limit = s.contextBytes === undefined ? 8192 : s.contextBytes;
        check(typeof limit === "number" && Number.isSafeInteger(limit) && limit >= 128 && limit <= 65536, "invalid_context_limit");
        check(Object.keys(s).length === (worker ? 4 : 3) + Number(s.contextBytes !== undefined) && (!worker || !workers.has(worker)), "invalid_step");
        if (worker) workers.add(worker);
        return { id: key, mode, after, worker, context: { limit, spent: 0 }, state: "pending" };
    });
    return { id: identifier(id), cohort: identifier(input.cohort), revision: 1, steps };
}

export function progress(p: Plan) {
    const accepted = new Set(p.steps.filter(s => s.state === "accepted").map(s => s.id));
    const ready = p.steps.filter(s => s.state === "pending" && s.after.every(k => accepted.has(k))).map(s => s.id);
    const done = p.steps.every(s => s.state !== "pending" && s.state !== "running");
    return { ...p, ready, done };
}

export function transition(p: Plan, id: string, action: string, now: number,
    measure: (worker: string | undefined, accepted: boolean, elapsed: number) => Measurement): Plan {
    const steps = p.steps.map(s => ({ ...s }));
    const step = steps.find(s => s.id === id);
    check(step, "unknown_step");
    if (action === "--claim") {
        check(progress(p).ready.includes(id), "not_ready");
        step.state = "running";
        step.started = now;
    } else if (action === "--cancel") {
        check(step.state === "pending" || step.state === "running", "already_terminal");
        step.state = "cancelled";
    } else {
        check(action === "--accept" || action === "--reject", "unknown_action");
        check(step.state === "running" && step.started !== undefined && now >= step.started, "not_running");
        const accepted = action === "--accept";
        step.measurement = measure(step.worker, accepted, now - step.started);
        step.state = accepted ? "accepted" : "rejected";
    }
    const failed = new Set<string>();
    for (const s of steps) {
        if (s.state === "pending" && s.after.some(k => failed.has(k))) s.state = "blocked";
        if (["blocked", "cancelled", "rejected"].includes(s.state)) failed.add(s.id);
    }
    return { ...p, steps, revision: p.revision + 1 };
}
