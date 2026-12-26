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

test("operation failures keep bounded fixed codes per request without copying backend content", () => {
    const trace = diagnostics();
    const meter = trace.measure(new WorkerBudget({ requests: 2, tokens: 4096, timeoutMs: 2000 }));
    const request = { model: "fixture", messages: [], tools: [], maxTokens: 64 };
    meter.reserve(request).settle({prompt_tokens: 70, completion_tokens: 5});
    trace.operation({type:"operation", name:"edit_batch", phase:"proposed"});
    trace.operation({type:"operation", name:"edit_batch", phase:"failed", reason:"no_match"});
    trace.operation({type:"operation", name:"read", phase:"denied", reason:"invalid_arguments"});
    trace.operation({type:"operation", name:"edit", phase:"interrupted", reason:"outcome_unknown"});
    meter.reserve(request).settle({prompt_tokens: 90, completion_tokens: 6});
    for (let i = 0; i < 10; i++) trace.operation({type:"operation", name:"private-name",
        phase:"failed", reason:"no_match: private/path"});
    const [first, second] = trace.samples();
    test.eq(first.failedOperations, 3);
    test.eq(first.failures.map(f => [f.tool, f.phase, f.reason].join("/")).join(","),
        "edit_batch/failed/no_match,read/denied/invalid_arguments,edit/interrupted/outcome_unknown");
    test.eq(second.failedOperations, 10);
    test.eq(second.failures.length, 8);
    test.ok(second.failures.every(f => f.tool === "other" && f.reason === "other"));
    test.ok(!JSON.stringify(second).includes("private"));
    first.failures[0].reason = "private";
    test.eq(trace.samples()[0].failures[0].reason, "no_match");
});

test("opt-in read paths stay separate from general worker metrics", () => {
    for (const enabled of [false, true]) {
        const trace = diagnostics(Date.now, enabled);
        trace.measure(new WorkerBudget({requests: 1, tokens: 1024, timeoutMs: 2000}))
            .reserve({model:"fixture", messages:[], tools:[], maxTokens: 256});
        for (const path of ["../outside", "/absolute", "bad\\name", "a\n", "π src/a.h", "π src/a.h"])
            trace.operation({ type:"operation", name:"read", operationId:"one", phase:"approval_requested", path });
        test.eq(trace.readPaths().length, enabled ? 2 : 0);
        trace.operation({type:"operation", name:"read", operationId:"one", phase:"failed", reason:"outside_selection"});
        if (enabled) {
            test.eq(trace.readPaths()[1].path, "π src/a.h");
            test.eq(trace.readPaths()[1].outcome, "outside_selection");
        }
        for (let i=0; i<40; i++)
            trace.operation({ type:"operation", name:"read", operationId:"one", phase:"approval_requested", path:"extra" });
        test.eq(trace.readPaths().length, enabled ? 32 : 0);
        test.ok(!JSON.stringify(trace.samples()).includes("π"));
    }
});

test("cache reads do not reduce delegated budget consumption", () => {
    const trace = diagnostics();
    const budget = new WorkerBudget({ requests: 2, tokens: 4096, timeoutMs: 2000 });
    const meter = trace.measure(budget);
    const request = { model: "fixture", messages: [], tools: [], maxTokens: 64 };
    meter.reserve(request).settle({ prompt_tokens: 100, completion_tokens: 4, cached_tokens: 90 });
    meter.reserve(request).settle({ prompt_tokens: 80, completion_tokens: 5 });
    const report = budget.report();
    test.eq(report.total, 189);
    test.eq(report.cache?.requests, 1);
    test.eq(report.cache?.cachedInput, 90);
    test.eq(report.cache?.uncachedInput, 10);
    test.eq(trace.samples()[0].cachedInput, 90);
    test.eq(trace.samples()[1].cachedInput, undefined);
});

test("worker diagnostics retain the counted envelope and unresolved reservation", () => {
    const budget = new WorkerBudget({ requests: 3, tokens: 4096, timeoutMs: 2000 });
    const meter = diagnostics().measure(budget);
    const definition = "b".repeat(64);
    meter.confirmLimits!({ id: "fixture", tools: "yes", countedDeployment: definition }, {});
    const request = { model: "fixture", messages: [], tools: [], maxTokens: 512 };
    const first = meter.reserve(request);
    test.eq(first.allowance?.definition, definition);
    test.eq(first.allowance?.remaining, 4096);
    first.settle({ prompt_tokens: 300, completion_tokens: 16, total_tokens: 320 });
    test.eq(meter.reserve(request).allowance?.remaining, 3776);
    test.eq(budget.report().reserved, 3776);
    let refused = false;
    try { meter.reserve(request); } catch { refused = true; }
    test.ok(refused);
    test.eq(budget.report().requests, 2);
});
