// SPDX-License-Identifier: AGPL-3.0-or-later
import { encoding } from "hull:encoding";
import { check } from "../protocol/types.ts";
import type { Plan } from "../workflow/plan.ts";

// Reserve the serialized response before publication. A lost response stays charged.
export function consume(p: Plan, id: string, value: unknown) {
    const step = p.steps.find(s => s.id === id);
    check(step?.state === "running" && step.context, "context_unavailable");
    const revision = p.revision + 1;
    const text = JSON.stringify({ revision, evidence: value });
    const spent = step.context.spent + encoding.utf8.encode(text).length;
    check(spent <= step.context.limit, "context_exhausted");
    const context = { limit: step.context.limit, spent };
    const steps = p.steps.map(s => s === step ? { ...s, context } : s);
    return { text, next: { ...p, steps, revision } };
}
