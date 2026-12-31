// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/fault.ts";
import { AGENT_ROLES, TASK_CATEGORIES } from "./contracts.ts";
import type {
    AgentRole, ArmSummary, BaselineComparison, BenchmarkTask,
    CategoryAggregate, InferenceMode, RoleAggregate, TaskCategory, TaskRun
} from "./contracts.ts";

function nonNegInt(n: unknown, label: string): number {
    check(typeof n === "number" && Number.isSafeInteger(n) && n >= 0, label);
    return n;
}

function optionalNonNegInt(n: unknown, label: string): number | null {
    if (n === null) return null;
    return nonNegInt(n, label);
}

function validRelPath(path: string): boolean {
    return typeof path === "string" && path.length > 0 && path.length <= 256 &&
        !path.startsWith("/") && !/[\\\x00-\x1f\x7f:]/.test(path) &&
        path.split("/").every(seg => seg.length > 0 && seg !== "." && seg !== "..");
}

function rateBps(num: number, den: number): number {
    return den === 0 ? 0 : Math.round((num * 10000) / den);
}

function deltaPct(base: number, cand: number, missing: boolean): number | null {
    if (missing || base <= 0) return null;
    return Math.round(((cand - base) * 10000) / base) / 100;
}

export function validateCorpus(tasks: readonly BenchmarkTask[]): void {
    check(Array.isArray(tasks) && tasks.length > 0, "empty_corpus");
    const ids = new Set<string>();
    const categories = new Set<TaskCategory>();
    for (const task of tasks) {
        check(typeof task.id === "string" && /^[a-z0-9][a-z0-9_-]{2,63}$/.test(task.id), "invalid_task_id");
        check(!ids.has(task.id), "duplicate_task_id");
        ids.add(task.id);
        check((TASK_CATEGORIES as readonly string[]).includes(task.category), "invalid_category");
        categories.add(task.category);
        check(typeof task.title === "string" && task.title.length > 0, "invalid_title");
        check(Array.isArray(task.readFiles) && task.readFiles.length > 0 &&
            task.readFiles.every(validRelPath), "invalid_read_files");
        check(Array.isArray(task.writableFiles) && task.writableFiles.length > 0 &&
            task.writableFiles.every(validRelPath), "invalid_writable_files");
        check(typeof task.oracleCommand === "string" && task.oracleCommand.length > 0, "invalid_oracle");
        check(Array.isArray(task.oracleChecks) && task.oracleChecks.length > 0, "invalid_oracle_checks");
        if (task.category === "failed_attempt_recovery") {
            check(typeof task.seededFailure === "string" && task.seededFailure.length > 0, "missing_seeded_failure");
        }
        check(nonNegInt(task.maxToolCalls, "invalid_max_tools") > 0, "invalid_max_tools");
        check(nonNegInt(task.maxRequests, "invalid_max_requests") > 0, "invalid_max_requests");
        check(nonNegInt(task.maxWallMs, "invalid_max_wall") > 0, "invalid_max_wall");
    }
    for (const cat of TASK_CATEGORIES) {
        check(categories.has(cat), "missing_category_" + cat);
    }
}

function validateRun(run: TaskRun, task: BenchmarkTask, expectedArm: string, expectedMode: InferenceMode): void {
    check(run.taskId === task.id && run.category === task.category, "task_mismatch");
    check(run.arm === expectedArm && run.arm.length > 0, "arm_mismatch");
    // Enforce Section 6: ordinary and speculative inference must stay distinct.
    check(run.inferenceMode === "ordinary" || run.inferenceMode === "speculative", "invalid_inference_mode");
    check(run.inferenceMode === expectedMode, "mixed_inference_mode");
    check(typeof run.baseCommit === "string" && /^[a-f0-9]{7,40}$/.test(run.baseCommit), "invalid_commit");
    check(typeof run.completed === "boolean" && typeof run.correct === "boolean" &&
        typeof run.independentlyAccepted === "boolean" && typeof run.regression === "boolean", "invalid_booleans");
    if (run.verified !== undefined) check(typeof run.verified === "boolean", "invalid_verified");
    if (run.requestBudgetExhausted !== undefined) check(typeof run.requestBudgetExhausted === "boolean", "invalid_budget_flag");
    const isVerified = run.verified ?? (run.independentlyAccepted || run.regression);
    check(!run.independentlyAccepted || (run.completed && run.correct && isVerified && !run.regression), "invalid_acceptance");
    check(!run.regression || isVerified, "regression_requires_verification");
    check(!run.recoverySucceeded || run.recoveryAttempted, "invalid_recovery");

    optionalNonNegInt(run.totalTokens, "invalid_total_tokens");
    optionalNonNegInt(run.supervisorTokens, "invalid_supervisor_tokens");
    const calls = nonNegInt(run.toolCalls, "invalid_tool_calls");
    const failedCalls = nonNegInt(run.failedToolCalls, "invalid_failed_tool_calls");
    check(failedCalls <= calls, "failed_calls_exceed_total");
    const wall = nonNegInt(run.wallMs, "invalid_wall_ms");
    if (run.agentWallMs !== undefined) nonNegInt(run.agentWallMs, "invalid_agent_wall_ms");
    if (run.verificationWallMs !== undefined) nonNegInt(run.verificationWallMs, "invalid_verification_wall_ms");
    if (run.agentWallMs !== undefined && run.verificationWallMs !== undefined) {
        check(run.agentWallMs + run.verificationWallMs <= wall + 1000, "invalid_wall_breakdown");
    }
    optionalNonNegInt(run.inferenceCostMicros, "invalid_cost");
    nonNegInt(run.humanInterventions, "invalid_interventions");

    check(Array.isArray(run.roles), "invalid_roles");
    for (const role of run.roles) {
        check((AGENT_ROLES as readonly string[]).includes(role.role), "invalid_role");
        check(typeof role.provider === "string" && role.provider.length > 0, "invalid_provider");
        check(typeof role.model === "string" && role.model.length > 0, "invalid_model");
        check(typeof role.deployment === "string" && role.deployment.length > 0, "invalid_deployment");
        check(role.inferenceMode === "ordinary" || role.inferenceMode === "speculative", "invalid_role_mode");
        check(role.inferenceMode === expectedMode, "mixed_role_inference_mode");
        nonNegInt(role.requests, "invalid_role_requests");
        optionalNonNegInt(role.inputTokens, "invalid_role_input_tokens");
        optionalNonNegInt(role.outputTokens, "invalid_role_output_tokens");
        optionalNonNegInt(role.cachedTokens, "invalid_role_cached_tokens");
        optionalNonNegInt(role.reasoningTokens, "invalid_role_reasoning_tokens");
        nonNegInt(role.wallMs, "invalid_role_wall_ms");
        optionalNonNegInt(role.costMicros, "invalid_role_cost");
    }
}

export function summarizeArm(tasks: readonly BenchmarkTask[], runs: readonly TaskRun[]): ArmSummary {
    check(Array.isArray(runs) && runs.length > 0, "empty_runs");
    const taskMap = new Map(tasks.map(t => [t.id, t]));
    const seen = new Set<string>();
    const arm = runs[0].arm;
    const mode = runs[0].inferenceMode;

    let completed = 0, correct = 0, verifiedTasks = 0, independentlyAccepted = 0;
    let totalTokens = 0, missingTokenReports = 0;
    let supervisorTokens = 0, missingSupervisorTokenReports = 0;
    let toolCalls = 0, failedToolCalls = 0, requestBudgetExhaustedCount = 0;
    let wallMs = 0, agentWallMs = 0, verificationWallMs = 0;
    let inferenceCostMicros = 0, missingCostReports = 0;
    let humanInterventions = 0;
    let recoveryAttempts = 0, recoverySuccesses = 0, regressions = 0;
    const walls: number[] = [];

    const catBuckets = Object.fromEntries(TASK_CATEGORIES.map(c => [c, {
        category: c, tasks: 0, completed: 0, correct: 0, independentlyAccepted: 0, regressions: 0
    }])) as Record<TaskCategory, {
        category: TaskCategory, tasks: number, completed: number, correct: number,
        independentlyAccepted: number, regressions: number
    }>;

    const roleBuckets = Object.fromEntries(AGENT_ROLES.map(r => [r, {
        role: r, runs: 0, requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0,
        reasoningTokens: 0, missingTokenReports: 0, wallMs: 0, costMicros: 0, missingCostReports: 0,
        models: new Set<string>(), inferenceModes: new Set<InferenceMode>()
    }])) as Record<AgentRole, {
        role: AgentRole, runs: number, requests: number, inputTokens: number, outputTokens: number,
        cachedTokens: number, reasoningTokens: number, missingTokenReports: number, wallMs: number,
        costMicros: number, missingCostReports: number, models: Set<string>, inferenceModes: Set<InferenceMode>
    }>;

    for (const run of runs) {
        const task = taskMap.get(run.taskId);
        check(task, "unknown_task");
        check(!seen.has(run.taskId), "duplicate_task_run");
        seen.add(run.taskId);
        validateRun(run, task, arm, mode);

        const isVerified = run.verified ?? (run.independentlyAccepted || run.regression);
        completed += Number(run.completed);
        correct += Number(run.correct);
        verifiedTasks += Number(isVerified);
        independentlyAccepted += Number(run.independentlyAccepted);
        if (run.requestBudgetExhausted) requestBudgetExhaustedCount++;
        if (run.totalTokens === null) missingTokenReports++; else totalTokens += run.totalTokens;
        if (run.supervisorTokens === null) missingSupervisorTokenReports++; else supervisorTokens += run.supervisorTokens;
        toolCalls += run.toolCalls;
        failedToolCalls += run.failedToolCalls;
        wallMs += run.wallMs;
        const vWall = run.verificationWallMs ?? 0;
        const aWall = run.agentWallMs ?? Math.max(0, run.wallMs - vWall);
        agentWallMs += aWall;
        verificationWallMs += vWall;
        walls.push(run.wallMs);
        if (run.inferenceCostMicros === null) missingCostReports++; else inferenceCostMicros += run.inferenceCostMicros;
        humanInterventions += run.humanInterventions;
        if (run.recoveryAttempted) recoveryAttempts++;
        if (run.recoverySucceeded) recoverySuccesses++;
        if (run.regression) regressions++;

        const cb = catBuckets[run.category];
        cb.tasks++;
        cb.completed += Number(run.completed);
        cb.correct += Number(run.correct);
        cb.independentlyAccepted += Number(run.independentlyAccepted);
        cb.regressions += Number(run.regression);

        for (const r of run.roles) {
            const rb = roleBuckets[r.role];
            rb.runs++;
            rb.requests += r.requests;
            if (r.inputTokens === null || r.outputTokens === null) {
                rb.missingTokenReports++;
            } else {
                rb.inputTokens += r.inputTokens;
                rb.outputTokens += r.outputTokens;
            }
            if (r.cachedTokens !== null) rb.cachedTokens += r.cachedTokens;
            if (r.reasoningTokens !== null) rb.reasoningTokens += r.reasoningTokens;
            rb.wallMs += r.wallMs;
            if (r.costMicros === null) rb.missingCostReports++; else rb.costMicros += r.costMicros;
            rb.models.add(r.model + "@" + r.deployment);
            rb.inferenceModes.add(r.inferenceMode);
        }
    }

    walls.sort((a, b) => a - b);
    const n = runs.length;
    const p95WallMs = walls[Math.min(n - 1, Math.ceil(n * 0.95) - 1)];

    const byRole = Object.fromEntries(AGENT_ROLES.map(r => {
        const b = roleBuckets[r];
        return [r, {
            role: b.role, runs: b.runs, requests: b.requests,
            inputTokens: b.inputTokens, outputTokens: b.outputTokens,
            cachedTokens: b.cachedTokens, reasoningTokens: b.reasoningTokens,
            missingTokenReports: b.missingTokenReports, wallMs: b.wallMs,
            costMicros: b.costMicros, missingCostReports: b.missingCostReports,
            models: Array.from(b.models).sort(),
            inferenceModes: Array.from(b.inferenceModes).sort()
        } satisfies RoleAggregate];
    })) as Record<AgentRole, RoleAggregate>;

    return {
        arm,
        inferenceMode: mode,
        tasks: n,
        completed,
        correct,
        verifiedTasks,
        independentlyAccepted,
        completionRateBps: rateBps(completed, n),
        correctnessRateBps: rateBps(correct, n),
        independentAcceptanceRateBps: rateBps(independentlyAccepted, n),
        totalTokens,
        missingTokenReports,
        tokensPerAcceptedTask: independentlyAccepted > 0 && missingTokenReports === 0
            ? Math.round(totalTokens / independentlyAccepted) : null,
        supervisorTokens,
        missingSupervisorTokenReports,
        toolCalls,
        failedToolCalls,
        toolErrorRateBps: rateBps(failedToolCalls, toolCalls),
        requestBudgetExhaustedCount,
        requestBudgetExhaustionRateBps: rateBps(requestBudgetExhaustedCount, n),
        wallMs,
        agentWallMs,
        verificationWallMs,
        verificationOverheadBps: rateBps(verificationWallMs, wallMs),
        meanWallMs: Math.round(wallMs / n),
        p95WallMs,
        wallMsPerAcceptedTask: independentlyAccepted > 0 ? Math.round(wallMs / independentlyAccepted) : null,
        inferenceCostMicros,
        missingCostReports,
        humanInterventions,
        humanInterventionsPerAcceptedTask: independentlyAccepted > 0
            ? Math.round((humanInterventions * 100) / independentlyAccepted) / 100 : null,
        recoveryAttempts,
        recoverySuccesses,
        recoveryRateBps: recoveryAttempts ? rateBps(recoverySuccesses, recoveryAttempts) : null,
        regressions,
        regressionRateBps: rateBps(regressions, n),
        regressionRateAmongVerifiedBps: verifiedTasks > 0 ? rateBps(regressions, verifiedTasks) : null,
        byCategory: catBuckets as Readonly<Record<TaskCategory, CategoryAggregate>>,
        byRole
    };
}

export function compareAgainstBaseline(
    tasks: readonly BenchmarkTask[],
    baselineRuns: readonly TaskRun[],
    candidateRuns: readonly TaskRun[],
    allowCrossMode = false
): BaselineComparison {
    const baseline = summarizeArm(tasks, baselineRuns);
    const candidate = summarizeArm(tasks, candidateRuns);
    check(baseline.tasks === candidate.tasks, "unmatched_task_count");
    const candMap = new Map(candidateRuns.map(r => [r.taskId, r]));
    for (const b of baselineRuns) {
        check(candMap.has(b.taskId), "unmatched_task_ids");
    }
    const crossMode = baseline.inferenceMode !== candidate.inferenceMode;
    check(!crossMode || allowCrossMode, "cross_mode_comparison_requires_opt_in");

    let gains = 0, losses = 0;
    for (const b of baselineRuns) {
        const c = candMap.get(b.taskId)!;
        if (c.independentlyAccepted && !b.independentlyAccepted) gains++;
        if (!c.independentlyAccepted && b.independentlyAccepted) losses++;
    }

    const tokenMissing = baseline.missingTokenReports > 0 || candidate.missingTokenReports > 0;
    const supMissing = baseline.missingSupervisorTokenReports > 0 || candidate.missingSupervisorTokenReports > 0;
    const costMissing = baseline.missingCostReports > 0 || candidate.missingCostReports > 0;

    return {
        tasks: baseline.tasks,
        baselineArm: baseline.arm,
        candidateArm: candidate.arm,
        baselineMode: baseline.inferenceMode,
        candidateMode: candidate.inferenceMode,
        crossMode,
        gains,
        losses,
        acceptanceDeltaBps: candidate.independentAcceptanceRateBps - baseline.independentAcceptanceRateBps,
        regressionDeltaBps: candidate.regressionRateBps - baseline.regressionRateBps,
        totalTokenDeltaPct: deltaPct(baseline.totalTokens, candidate.totalTokens, tokenMissing),
        supervisorTokenDeltaPct: deltaPct(baseline.supervisorTokens, candidate.supervisorTokens, supMissing),
        toolCallDeltaPct: deltaPct(baseline.toolCalls, candidate.toolCalls, false),
        wallMsDeltaPct: deltaPct(baseline.wallMs, candidate.wallMs, false),
        costDeltaPct: deltaPct(baseline.inferenceCostMicros, candidate.inferenceCostMicros, costMissing),
        humanInterventionDelta: candidate.humanInterventions - baseline.humanInterventions,
        recoveryDeltaBps: baseline.recoveryRateBps !== null && candidate.recoveryRateBps !== null
            ? candidate.recoveryRateBps - baseline.recoveryRateBps : null,
        baseline,
        candidate
    };
}
