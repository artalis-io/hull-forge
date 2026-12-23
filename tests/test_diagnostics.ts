// SPDX-License-Identifier: AGPL-3.0-or-later
import { diagnostics } from "../lib/delegation/diagnostics.ts";
import { WorkerBudget } from "../lib/delegation/budget.ts";

test("worker diagnostics separate reasoning, visible output, tool fragments and completed operations", () => {
    let time = 10;
    const trace = diagnostics(() => time);
    const budget = new WorkerBudget({ requests: 2, tokens: 4096, timeoutMs: 2000 });
    const meter = trace.measure(budget);
    const request = { model: "fixture", messages: [], tools: [], maxTokens: 64 };
    const a = meter.reserve(request);
    a.observeDelta!(0, 0, 5, 1);
    a.observeDelta!(0, 0, 9, 1);
    a.observeFinish!("tool_calls");
    time += 42;
    a.settle({prompt_tokens: 90, completion_tokens: 4});
    trace.operation({type: "operation", name: "edit", phase: "completed"});
    const b = meter.reserve(request);
    b.observeDelta!(3, 150, 0, 0);
    b.observeFinish!("length");
    time += 123;
    b.settle({prompt_tokens: 140, completion_tokens: 64, reasoning_tokens: 60});
    const [one, two] = trace.samples();
    test.eq(one.argumentUnits, 14);
    test.eq(one.callFragments, 2);
    test.eq(one.edits, 1);
    test.eq(one.reasoningTokens, undefined);
    test.eq(two.nonReasoningTokens, 4);
    test.eq(two.reasoningUnits, 150);
    test.eq(two.textUnits, 3);
    test.eq(two.elapsedMs, 123);
    test.eq(two.finish, "length");
    test.eq(two.edits, 0);
    test.eq(budget.report().total, 298);
});

test("incomplete streams retain budget reservations without inventing token counts", () => {
    const trace = diagnostics();
    const budget = new WorkerBudget({requests: 1, tokens: 1024, timeoutMs: 2000});
    const r = trace.measure(budget).reserve({model:"fixture", messages:[], tools:[], maxTokens: 256});
    r.observeFinish!("provider_private");
    trace.operation({type:"operation", name:"private", phase:"denied"});
    const [row] = trace.samples();
    test.ok(budget.report().reserved > 0);
    test.eq(row.output, undefined);
    test.eq(row.failedOperations, 1);
    test.ok(!JSON.stringify(row).includes("private"));
});
