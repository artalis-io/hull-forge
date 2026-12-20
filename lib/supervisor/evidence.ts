// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import { capture } from "../supervision/capture.ts";
import { supervision } from "../supervision/service.ts";
import { evidence } from "../supervision/context.ts";
import type { Report } from "../delegation/contracts.ts";

export function query(action: string, input: Record<string, unknown>) {
    const { target, kind, offset = 0, known } = input;
    check(typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0, "invalid_offset");
    const service = supervision(capture(input.capture));
    if (action === "--delta") {
        check(record(input.previous), "invalid_manifest");
        return service.delta(input.previous, offset);
    }
    check(action === "--allocate" && typeof kind === "string" && typeof target === "string" &&
        (known === undefined || typeof known === "string"), "invalid_query");
    return service.allocate(kind, target, known, offset);
}

export function summary(report: Report, known?: string) {
    const { taskId, status, error, summary, questions, review, truncated, proposal, usage, toolFailures } = report;
    return evidence("worker", ["worker", taskId], { taskId, status, error, summary, questions, review, truncated,
        proposal, usage, toolFailures }, known);
}
