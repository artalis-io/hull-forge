// SPDX-License-Identifier: AGPL-3.0-or-later
export const TASK_CATEGORIES = Object.freeze([
    "bug_fix",
    "small_feature",
    "refactoring",
    "test_creation",
    "build_diagnosis",
    "multi_file",
    "failed_attempt_recovery"
] as const);

export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const AGENT_ROLES = Object.freeze([
    "supervisor",
    "implementation",
    "review",
    "repair"
] as const);

export type AgentRole = (typeof AGENT_ROLES)[number];

export type InferenceMode = "ordinary" | "speculative";

export type BenchmarkTask = Readonly<{
    id: string,
    category: TaskCategory,
    title: string,
    readFiles: readonly string[],
    writableFiles: readonly string[],
    oracleCommand: string,
    oracleChecks: readonly string[],
    seededFailure?: string,
    maxToolCalls: number,
    maxRequests: number,
    maxWallMs: number
}>;

export type RoleUsage = Readonly<{
    role: AgentRole,
    provider: string,
    model: string,
    deployment: string,
    inferenceMode: InferenceMode,
    requests: number,
    inputTokens: number | null,
    outputTokens: number | null,
    cachedTokens: number | null,
    reasoningTokens: number | null,
    wallMs: number,
    costMicros: number | null
}>;

export type ModelParameters = Readonly<{
    requestLimit?: number,
    contextLimit?: number,
    outputLimit?: number,
    reasoningEffort?: string | null,
    seed?: number | null,
    cachedInputTokens?: number | null
}>;

export type TaskRun = Readonly<{
    taskId: string,
    category: TaskCategory,
    arm: string,
    inferenceMode: InferenceMode,
    baseCommit: string,
    completed: boolean,
    correct: boolean,
    verified?: boolean,
    independentlyAccepted: boolean,
    requestBudgetExhausted?: boolean,
    totalTokens: number | null,
    supervisorTokens: number | null,
    toolCalls: number,
    failedToolCalls: number,
    wallMs: number,
    agentWallMs?: number,
    verificationWallMs?: number,
    inferenceCostMicros: number | null,
    humanInterventions: number,
    recoveryAttempted: boolean,
    recoverySucceeded: boolean,
    regression: boolean,
    modelParams?: ModelParameters,
    roles: readonly RoleUsage[]
}>;

export type RoleAggregate = Readonly<{
    role: AgentRole,
    runs: number,
    requests: number,
    inputTokens: number,
    outputTokens: number,
    cachedTokens: number,
    reasoningTokens: number,
    missingTokenReports: number,
    wallMs: number,
    costMicros: number,
    missingCostReports: number,
    models: readonly string[],
    inferenceModes: readonly InferenceMode[]
}>;

export type CategoryAggregate = Readonly<{
    category: TaskCategory,
    tasks: number,
    completed: number,
    correct: number,
    independentlyAccepted: number,
    regressions: number
}>;

export type ArmSummary = Readonly<{
    arm: string,
    inferenceMode: InferenceMode,
    tasks: number,
    completed: number,
    correct: number,
    verifiedTasks: number,
    independentlyAccepted: number,
    completionRateBps: number,
    correctnessRateBps: number,
    independentAcceptanceRateBps: number,
    totalTokens: number,
    missingTokenReports: number,
    tokensPerAcceptedTask: number | null,
    supervisorTokens: number,
    missingSupervisorTokenReports: number,
    toolCalls: number,
    failedToolCalls: number,
    toolErrorRateBps: number,
    requestBudgetExhaustedCount: number,
    requestBudgetExhaustionRateBps: number,
    wallMs: number,
    agentWallMs: number,
    verificationWallMs: number,
    verificationOverheadBps: number,
    meanWallMs: number,
    p95WallMs: number,
    wallMsPerAcceptedTask: number | null,
    inferenceCostMicros: number,
    missingCostReports: number,
    humanInterventions: number,
    humanInterventionsPerAcceptedTask: number | null,
    recoveryAttempts: number,
    recoverySuccesses: number,
    recoveryRateBps: number | null,
    regressions: number,
    regressionRateBps: number,
    regressionRateAmongVerifiedBps: number | null,
    byCategory: Readonly<Record<TaskCategory, CategoryAggregate>>,
    byRole: Readonly<Record<AgentRole, RoleAggregate>>
}>;

export type BaselineComparison = Readonly<{
    tasks: number,
    baselineArm: string,
    candidateArm: string,
    baselineMode: InferenceMode,
    candidateMode: InferenceMode,
    crossMode: boolean,
    gains: number,
    losses: number,
    acceptanceDeltaBps: number,
    regressionDeltaBps: number,
    totalTokenDeltaPct: number | null,
    supervisorTokenDeltaPct: number | null,
    toolCallDeltaPct: number | null,
    wallMsDeltaPct: number | null,
    costDeltaPct: number | null,
    humanInterventionDelta: number,
    recoveryDeltaBps: number | null,
    baseline: ArmSummary,
    candidate: ArmSummary
}>;
