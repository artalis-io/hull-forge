// SPDX-License-Identifier: AGPL-3.0-or-later
import { TASK_CATEGORIES } from "../lib/benchmark/contracts.ts";
import type { BenchmarkTask, InferenceMode, TaskCategory, TaskRun } from "../lib/benchmark/contracts.ts";
import { compareAgainstBaseline, summarizeArm, validateCorpus } from "../lib/benchmark/score.ts";

function fails(fn: () => unknown, reason: string) {
    try { fn(); } catch (e) { test.eq((e as Error).message, reason); return; }
    throw Error("expected " + reason);
}

function fullCorpus(): BenchmarkTask[] {
    return TASK_CATEGORIES.map((category: TaskCategory, idx: number) => ({
        id: `t0${idx + 1}-${category.replace(/_/g, "-")}`,
        category,
        title: `Representative ${category} task`,
        readFiles: ["lib/project/lines.ts", "tests/test_project.ts"],
        writableFiles: ["lib/project/lines.ts"],
        oracleCommand: "hull test .",
        oracleChecks: ["hull_test_pass"],
        ...(category === "failed_attempt_recovery" ? { seededFailure: "initial patch fails unit test" } : {}),
        maxToolCalls: 16,
        maxRequests: 8,
        maxWallMs: 120000
    }));
}

function makeRun(
    task: BenchmarkTask,
    arm: string,
    mode: InferenceMode,
    overrides: Partial<TaskRun> = {}
): TaskRun {
    return {
        taskId: task.id,
        category: task.category,
        arm,
        inferenceMode: mode,
        baseCommit: "4cfa2b4",
        completed: true,
        correct: true,
        independentlyAccepted: true,
        totalTokens: 10000,
        supervisorTokens: 2000,
        toolCalls: 6,
        failedToolCalls: 0,
        wallMs: 5000,
        inferenceCostMicros: 1500,
        humanInterventions: 0,
        recoveryAttempted: task.category === "failed_attempt_recovery",
        recoverySucceeded: task.category === "failed_attempt_recovery",
        regression: false,
        roles: [
            {
                role: "supervisor", provider: "herding", model: "hs-sup", deployment: "dep-sup-1",
                inferenceMode: mode, requests: 2, inputTokens: 1500, outputTokens: 500,
                cachedTokens: 0, reasoningTokens: 200, wallMs: 1200, costMicros: 400
            },
            {
                role: "implementation", provider: "herding", model: "hs-impl", deployment: "dep-impl-1",
                inferenceMode: mode, requests: 3, inputTokens: 6000, outputTokens: 2000,
                cachedTokens: 0, reasoningTokens: 800, wallMs: 3800, costMicros: 1100
            }
        ],
        ...overrides
    };
}

test("benchmark corpus validation requires all 7 categories, valid paths, and seeded failure for recovery", () => {
    const tasks = fullCorpus();
    validateCorpus(tasks);
    fails(() => validateCorpus([]), "empty_corpus");
    fails(() => validateCorpus(tasks.slice(0, 6)), "missing_category_failed_attempt_recovery");
    fails(() => validateCorpus([...tasks, tasks[0]]), "duplicate_task_id");
    fails(() => validateCorpus([{ ...tasks[0], readFiles: ["../secret.ts"] }, ...tasks.slice(1)]), "invalid_read_files");
    const noSeed = tasks.map(t => t.category === "failed_attempt_recovery" ? { ...t, seededFailure: undefined } : t);
    fails(() => validateCorpus(noSeed), "missing_seeded_failure");
});

test("benchmark summary tracks all 10 metrics, 4 roles, missing reports, and refuses mixed modes or bogus acceptance", () => {
    const tasks = fullCorpus();
    const runs = tasks.map((t, i) => makeRun(t, "baseline", "ordinary", i === 0 ? {
        correct: false, independentlyAccepted: false, regression: true, humanInterventions: 1,
        totalTokens: null, inferenceCostMicros: null
    } : {}));

    const summary = summarizeArm(tasks, runs);
    test.eq(summary.tasks, 7);
    test.eq(summary.independentlyAccepted, 6);
    test.eq(summary.regressions, 1);
    test.eq(summary.humanInterventions, 1);
    test.eq(summary.missingTokenReports, 1);
    test.eq(summary.missingCostReports, 1);
    test.eq(summary.totalTokens, 60000);
    test.eq(summary.supervisorTokens, 14000);
    test.eq(summary.recoveryAttempts, 1);
    test.eq(summary.recoverySuccesses, 1);
    test.eq(summary.recoveryRateBps, 10000);
    test.eq(summary.byRole.supervisor.requests, 14);
    test.eq(summary.byRole.implementation.requests, 21);
    test.eq(summary.byRole.review.runs, 0);

    // Refuse mixed ordinary/speculative inside one arm.
    const mixed = [...runs.slice(0, 6), makeRun(tasks[6], "baseline", "speculative")];
    fails(() => summarizeArm(tasks, mixed), "mixed_inference_mode");

    // Refuse claiming independent acceptance when regression occurred.
    const bogus = [makeRun(tasks[0], "baseline", "ordinary", { regression: true, independentlyAccepted: true })];
    fails(() => summarizeArm(tasks, bogus), "invalid_acceptance");
});

test("benchmark comparison requires matched tasks and separates ordinary vs speculative performance", () => {
    const tasks = fullCorpus();
    const base = tasks.map((t, i) => makeRun(t, "forge-baseline", "ordinary",
        i === 0 ? { correct: false, independentlyAccepted: false } : {}));
    const candOrdinary = tasks.map(t => makeRun(t, "forge-candidate", "ordinary",
        { totalTokens: 8000, wallMs: 4000, inferenceCostMicros: 1200 }));
    const candSpec = tasks.map(t => makeRun(t, "forge-spec", "speculative",
        { totalTokens: 8000, wallMs: 2500, inferenceCostMicros: 1300 }));

    const cmp = compareAgainstBaseline(tasks, base, candOrdinary);
    test.eq(cmp.crossMode, false);
    test.eq(cmp.gains, 1);
    test.eq(cmp.losses, 0);
    test.eq(cmp.totalTokenDeltaPct, -20);
    test.eq(cmp.wallMsDeltaPct, -20);
    test.eq(cmp.costDeltaPct, -20);

    fails(() => compareAgainstBaseline(tasks, base, candSpec), "cross_mode_comparison_requires_opt_in");
    const cross = compareAgainstBaseline(tasks, base, candSpec, true);
    test.eq(cross.crossMode, true);
    test.eq(cross.baselineMode, "ordinary");
    test.eq(cross.candidateMode, "speculative");
    test.eq(cross.wallMsDeltaPct, -50);
});

test("benchmark derived metrics separate verified regression rate, timing overhead, and budget exhaustion", () => {
    const tasks = fullCorpus();
    const runs = tasks.map((t, i) => makeRun(t, "derived", "ordinary",
        i === 0 ? {
            completed: false, correct: false, verified: false, independentlyAccepted: false,
            requestBudgetExhausted: true, toolCalls: 4, failedToolCalls: 3,
            wallMs: 20000, agentWallMs: 20000, verificationWallMs: 0, humanInterventions: 1
        } : i === 1 ? {
            completed: true, correct: false, verified: true, independentlyAccepted: false,
            regression: true, toolCalls: 4, failedToolCalls: 1,
            wallMs: 12000, agentWallMs: 10000, verificationWallMs: 2000
        } : {
            verified: true, requestBudgetExhausted: false, toolCalls: 4, failedToolCalls: 0,
            wallMs: 10000, agentWallMs: 8000, verificationWallMs: 2000
        }
    ));
    const s = summarizeArm(tasks, runs);
    test.eq(s.verifiedTasks, 6);
    test.eq(s.independentlyAccepted, 5);
    test.eq(s.regressions, 1);
    // 1/6 verified tasks regressed (1667 bps), distinct from 1/7 overall (1429 bps).
    test.eq(s.regressionRateAmongVerifiedBps, 1667);
    test.eq(s.regressionRateBps, 1429);
    test.eq(s.tokensPerAcceptedTask, 14000);
    test.eq(s.wallMsPerAcceptedTask, 16400);
    test.eq(s.agentWallMs, 70000);
    test.eq(s.verificationWallMs, 12000);
    test.eq(s.verificationOverheadBps, 1463);
    test.eq(s.toolErrorRateBps, 1429);
    test.eq(s.requestBudgetExhaustedCount, 1);
    test.eq(s.requestBudgetExhaustionRateBps, 1429);
    test.eq(s.humanInterventionsPerAcceptedTask, 0.2);

    // Unverified task cannot claim regression or acceptance.
    fails(() => summarizeArm(tasks, [makeRun(tasks[0], "bad", "ordinary", { verified: false, regression: true, independentlyAccepted: false })]),
        "regression_requires_verification");
});
