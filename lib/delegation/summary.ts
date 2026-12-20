// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";

export function brief(answer: string) {
    try {
        const parsed = JSON.parse(answer);
        if (record(parsed) && typeof parsed.summary === "string" && Array.isArray(parsed.questions)
            && parsed.questions.every(q => typeof q === "string")) {
            return { summary: parsed.summary.slice(0, 512),
                truncated: parsed.summary.length > 512 || parsed.questions.length > 4 ||
                    parsed.questions.some(q => q.length > 160),
                questions: parsed.questions.slice(0, 4).map(q => q.slice(0, 160)) };
        }
    } catch { /* Free text cannot establish that the worker has no questions. */ }
    return { summary: answer.slice(0, 512), questions: null, truncated: answer.length > 512 };
}
