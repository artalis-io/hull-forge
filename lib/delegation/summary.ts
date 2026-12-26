// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";
import type { ResponseFailure } from "./contracts.ts";

function bounded(summary: string, questions: string[]) {
    return { summary: summary.slice(0, 512),
        truncated: summary.length > 512 || questions.length > 4 || questions.some(q => q.length > 160),
        questions: questions.slice(0, 4).map(q => q.slice(0, 160)) };
}

// Only incremental workers need the strict completion declaration. Do not
// recover JSON fragments from prose or store the raw response on refusal.
export function parseCompletion(answer: string): {
    failures: ResponseFailure[], summary?: ReturnType<typeof bounded>
} {
    let value: unknown;
    try { value = JSON.parse(answer); }
    catch { return { failures: ["invalid_completion_json"] }; }
    if (!record(value)) return { failures: ["completion_not_object"] };
    const failures: ResponseFailure[] = [];
    if (!Object.hasOwn(value, "complete")) failures.push("missing_complete");
    else if (typeof value.complete !== "boolean") failures.push("invalid_complete_type");
    else if (!value.complete) failures.push("completion_not_confirmed");
    if (!Object.hasOwn(value, "summary")) failures.push("missing_summary");
    else if (typeof value.summary !== "string") failures.push("invalid_summary_type");
    else if (!value.summary.slice(0, 512).trim()) failures.push("empty_summary");
    if (!Object.hasOwn(value, "questions")) failures.push("missing_questions");
    else if (!Array.isArray(value.questions)) failures.push("invalid_questions_type");
    else {
        if (value.questions.some(q => typeof q !== "string")) failures.push("invalid_question_item");
        if (value.questions.some(q => typeof q === "string")) failures.push("unresolved_questions");
    }
    if (failures.length || typeof value.summary !== "string") return { failures };
    return { failures, summary: bounded(value.summary, []) };
}

export function brief(answer: string) {
    try {
        const parsed = JSON.parse(answer);
        if (record(parsed) && typeof parsed.summary === "string" && Array.isArray(parsed.questions)
            && parsed.questions.every(q => typeof q === "string")) return bounded(parsed.summary, parsed.questions);
    } catch { /* Free text cannot establish that the worker has no questions. */ }
    return { summary: answer.slice(0, 512), questions: null, truncated: answer.length > 512 };
}
