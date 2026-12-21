// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SessionEvent } from "../protocol/types.ts";
import type { Activity } from "../project/activity.ts";
import type { RunUsage } from "./usage.ts";

// Per-session observer. Retain only counters, never prompt or tool data.
export function activity(meter: RunUsage, ceiling: number, allowance: number, prior: SessionEvent[] = []) {
    let calls = 0, failures = 0, turn = -1;
    let compactions = prior.filter(e => e.type === "compaction").length;
    let sample: ReturnType<RunUsage["watchNext"]> | undefined, estimate: number | undefined;
    return {
        observe(event: SessionEvent) {
            if (event.turn !== turn) {
                turn = event.turn;
                calls = failures = 0;
            }
            if (event.type === "request") {
                // Agent requests are journalled immediately before stream reservation.
                sample = meter.watchNext(ceiling);
                estimate = event.estimatedInput;
            }
            if (event.type === "compaction") {
                compactions++;
                sample = estimate = undefined;
            }
            if (event.type === "operation") {
                if (event.phase === "proposed") calls++;
                if (["denied", "failed", "interrupted"].includes(event.phase)) failures++;
            }
        },
        read(): Activity {
            const { input, output, unreported } = meter.report();
            return { calls, allowance, failures, compactions, input, output, unreported,
                context: sample?.tokens ?? estimate, estimated: estimate !== undefined && sample?.tokens === undefined,
                window: sample?.window };
        }
    };
}
