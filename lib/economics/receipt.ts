// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Report } from "../delegation/contracts.ts";
import type { Measurement } from "./measurement.ts";

// Only the caller knows the additional review and coordination overhead.
export function receipt(accepted: boolean, wallMs: number, extra: number | null, started: number,
    report?: Report): Measurement {
    if (!report) return { accepted, wallMs, supervisor: extra, worker: 0, reserved: 0 };
    check(report.status !== "running" && (!accepted || (report.status === "completed" &&
        (!report.review || report.review.kind === "complete"))), "worker_incomplete");
    check(report.startedAt !== undefined && report.startedAt >= started && report.elapsedMs !== undefined &&
        report.elapsedMs >= 0 && report.startedAt + report.elapsedMs <= started + wallMs, "worker_time_mismatch");
    const usage = report.usage;
    const supervisor = usage?.supervisor && extra !== null ?
        usage.supervisor.input + usage.supervisor.output + extra : null;
    return { accepted, wallMs, workerMs: report.elapsedMs, supervisor,
        worker: usage?.worker.total ?? null, reserved: usage?.worker.reserved ?? 0 };
}
