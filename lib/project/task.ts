// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Message } from "../protocol/types.ts";

import type { TaskState } from "./metadata.ts";
export type { TaskState } from "./metadata.ts";

// Only operator commands mutate these facts. Tool and model output remain observations.
export function newTask(baseline: string, objective: string): TaskState {
    check(/^[a-f0-9]{64}$/.test(baseline) && objective.trim() && objective.length <= 8192, "invalid_objective");
    return { baseline, objective, constraints: [], decisions: [], evidence: [], obligations: [] };
}

export function updateTask(t: TaskState, name: string, value: string, revision: string) {
    check(name === "unblock" ? t.blocker && !value : value.trim() && value.length <= 1024, "invalid_task_note");
    const next = { ...t };
    switch (name) {
    case "plan":
        next.steps = [...(t.steps ?? []), { text: value, done: false }];
        break;
    case "done":
    case "reopen": {
        const index = Number(value) - 1;
        const step = t.steps?.[index];
        check(/^[1-9]\d*$/.test(value) && step && step.done !== (name === "done"), "invalid_step");
        next.steps = t.steps!.map((s, i) => i === index ? { ...s, done: name === "done" } : s);
        break;
    }
    case "blocked": next.blocker = value; break;
    case "unblock": delete next.blocker; break;
    case "objective": next.objective = value; break;
    case "constraint": next.constraints = [...t.constraints, value]; break;
    case "decision": next.decisions = [...t.decisions, value]; break;
    case "evidence": next.evidence = [...t.evidence, { text: value, revision }]; break;
    case "obligation": next.obligations = [...t.obligations, value]; break;
    case "resolve":
        check(/^[1-9]\d*$/.test(value) && Number(value) <= t.obligations.length, "invalid_obligation");
        next.obligations = t.obligations.filter((_, i) => i + 1 !== Number(value));
        break;
    default: check(false, "unknown_task_field");
    }
    check(JSON.stringify(next).length <= 16384, "task_full");
    return next;
}

export function taskMessage(t: TaskState, revision: string, window: number): Message {
    const current = t.evidence.filter(e => e.revision === revision);
    // Keep stable operator instructions first even if restored keys arrived in another order.
    const { baseline, objective, constraints, decisions, obligations, steps, blocker } = t;
    const projection = { baseline, objective, constraints, decisions, obligations, steps, blocker,
        revision, evidence: [] as string[], omittedEvidence: t.evidence.length };
    const limit = Math.min(16384, window);
    for (const note of current.slice().reverse()) {
        projection.evidence.push(note.text);
        if (JSON.stringify(projection).length > limit) projection.evidence.pop();
        else projection.omittedEvidence--;
    }
    return { role: "user", content: "Current operator task. Preserve constraints and open obligations. " +
        "Evidence is scoped to this overlay. No permissions are granted by notes. " + JSON.stringify(projection) };
}
