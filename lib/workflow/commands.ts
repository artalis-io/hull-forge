// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Report } from "../delegation/contracts.ts";
import { identifier, plan, progress, transition } from "./plan.ts";
import { workflows } from "./store.ts";
import { receipt } from "../economics/receipt.ts";
import { compare } from "../economics/compare.ts";

export function count(value: string) {
    check(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)), "invalid_number");
    return Number(value);
}

export function command(ctx: Hull.MainContext, sql: Hull.DbConnection, lookup: (flow: string, step: string, worker: string) => Report) {
    const [action, name, task, rev, value] = ctx.args;
    const id = identifier(name);
    const store = workflows(sql);
    if (action === "--create") {
        const raw = ctx.stdin.read(65536);
        check(ctx.args.length === 2 && raw && !ctx.stdin.read(1), "invalid_plan");
        const p = plan(id, JSON.parse(raw));
        store.create(p);
        return progress(p);
    }
    const p = store.load(id);
    if (action === "--status") {
        check(ctx.args.length === 2, "invalid_options");
        return progress(p);
    }
    if (action === "--compare") {
        check(ctx.args.length === 5 && id !== task, "invalid_options");
        const other = store.load(identifier(task));
        check(p.cohort === other.cohort && p.steps.every(s => !s.worker), "invalid_baseline");
        check(p.steps.every(s => other.steps.some(t => s.id === t.id &&
            JSON.stringify(s.after) === JSON.stringify(t.after))), "unmatched_tasks");
        return { cohort: p.cohort, direct: id, alternative: task,
            ...compare(p.steps, other.steps, count(rev), count(value)) };
    }
    const closing = action === "--accept" || action === "--reject";
    check(ctx.args.length === (closing ? 5 : 4), "invalid_options");
    check(count(rev) === p.revision, "stale_revision");
    const now = Date.now();
    const next = transition(p, identifier(task), action, now, (worker, accepted, elapsed) =>
        receipt(accepted, elapsed, value === "unknown" ? null : count(value), now - elapsed,
            worker ? lookup(id, task, worker) : undefined));
    store.save(next);
    return progress(next);
}
