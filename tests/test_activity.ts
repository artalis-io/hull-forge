// SPDX-License-Identifier: AGPL-3.0-or-later
import { activity } from "../lib/standalone/activity.ts";
import { RunUsage } from "../lib/standalone/usage.ts";
import { activityRows } from "../lib/project/activity.ts";
import { paint } from "../lib/project/banner.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";

test("activity separates estimated and reported context from aggregate usage and probes", () => {
    const meter = new RunUsage();
    const counts = activity(meter, 65536, 12);
    const journal = new MemoryJournal("test", () => 1, counts.observe);
    meter.confirmLimits({ id: "fixture", context_length: 131072, model_context: 32768, tools: "yes" }, {});
    const request = { model: "fixture", messages: [], tools: [], maxTokens: 512 };
    meter.reserve(request).settle({ prompt_tokens: 120, completion_tokens: 20 });
    test.eq(counts.read().context, undefined);
    journal.append(1, 1, { type: "request", model: "fixture", maxTokens: 512, estimatedInput: 200 });
    const main = meter.reserve(request);
    test.eq(counts.read().window, 32768);
    test.eq(counts.read().estimated, true);
    test.eq(counts.read().context, 200);
    test.eq(counts.read().unreported, 1);
    main.settle({ prompt_tokens: 240, completion_tokens: 12, total_tokens: 252 });
    test.eq(counts.read().context, 252);
    test.eq(counts.read().estimated, false);
    test.eq(counts.read().input, 360);
    test.eq(counts.read().output, 32);
    test.eq(counts.read().unreported, 0);
    // A summary can report usage and still fail validation before commit.
    meter.confirmLimits({ id: "fixture", context_length: 8192, tools: "yes" }, {});
    meter.reserve(request).settle({ prompt_tokens: 40, completion_tokens: 5 });
    test.eq(counts.read().context, 252);
    test.eq(counts.read().window, 32768);
    test.eq(counts.read().estimated, false);
    test.eq(counts.read().input, 400);
    test.eq(counts.read().compactions, 0);
    for (const phase of ["proposed", "denied"] as const)
        journal.append(1, 1, { type: "operation", phase, operationId: "op", callId: "call", name: "read" });
    test.eq(counts.read().calls, 1);
    test.eq(counts.read().failures, 1);
    test.eq(counts.read().allowance, 12);
    journal.append(2, 1, { type: "state", state: "preparing" });
    test.eq(counts.read().calls, 0);
    test.eq(counts.read().failures, 0);
    journal.append(2, 1, { type: "compaction", reason: "manual", through: 1, model: "fixture",
        revision: 1, summary: "private", estimatedInput: 7 });
    test.eq(counts.read().context, undefined);
    test.eq(counts.read().compactions, 1);
    const resumed = activity(new RunUsage(), 8192, 8, journal.history()).read();
    test.eq(resumed.compactions, 1);
    test.eq(resumed.input, 0);
    test.ok(!JSON.stringify(resumed).includes("private"));
});

test("activity fits narrow and full screens, with estimates and incomplete usage marked", () => {
    const a = { context: 42000, window: 65536, estimated: true, calls: 18, allowance: 64,
        failures: 0, compactions: 1, input: 84210, output: 4218, unreported: 1 };
    const rows = activityRows(a, 85).map(row => paint(row, 85, "mono"));
    test.ok(rows[0].includes("██████░░░░") && rows[0].includes("~42,000 / 65,536") && rows[0].includes("18/64"));
    test.ok(rows[1].includes("84,210 in · 4,218 out") && rows[1].includes("Compactions  1") && rows[1].includes("1 unreported"));
    for (const width of [26, 32, 54, 72, 90]) {
        const view = activityRows(a, width).map(row => paint(row, width, "mono"));
        test.ok(view[0].includes("18/64") && view[0].includes("~"));
        test.ok(view[1].endsWith("*") || view[1].endsWith("unreported"));
    }
});
