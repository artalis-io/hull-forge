// SPDX-License-Identifier: AGPL-3.0-or-later
import type { StartSession } from "./ports.ts";
import type { Citations } from "../protocol/citations.ts";
import type { TaskState } from "./metadata.ts";
import type { Inspection } from "./input.ts";
import type { inspect } from "./inspection.ts";
import type { review } from "./review.ts";
import type { CheckCommand, CheckStatus, Exchange } from "../verification/backend.ts";

export type SessionResult = {
    answer: string
    citations?: Citations
    error?: string
    rc: 0 | 1 | 130
    taskOutcome: "cancelled" | "suspended_budget" | "failed" | "awaiting_approval" | "unverified"
    progress?: Record<string, number | string>
    suspended: boolean
    result: ReturnType<typeof review>
    proposal: ReturnType<typeof review>
    pending: number
};

export interface SessionLifecycle {
    begin(): Promise<void>
    readonly closed: boolean
    result(): SessionResult
}

export interface Turns {
    readonly turnsLeft: number
    readonly suspended: boolean
    submit(prompt: string): Promise<void>
    tools(names?: string[] | null): { enabled: string[], defaults: string[] }
    compact(): Promise<boolean>
}

type Runtime = ReturnType<StartSession>
export interface Workspace {
    readonly context: Runtime["prepared"]["context"]
    readonly catalog: Runtime["prepared"]["catalog"]
    readonly contextPlan: Runtime["contextPlan"]
    inspect(query: Inspection, value: string): ReturnType<typeof inspect>
    expand(text: string): string
}

type Diff = ReturnType<typeof review>
export interface ChangeReview {
    readonly pendingTurns: number
    preview(): Diff["patch"]
    review(): { patch: Diff["patch"], digest?: string }
    approve(): { status: "empty" } | { status: "unreviewed" } | { status: "denied" } | { status: "approved", digest: string }
    decide(path: string, action: "approve" | "reject"): { status: "unreviewed" | "missing" | "denied" }
        | { status: "approved" | "rejected", remaining: number }
    rollback(mode: "undo" | "reject"): number | undefined
    approvedPatch(): Diff
}

export interface Tasks {
    read(): TaskState
    update(field: string, value: string): void
}

export interface Checks {
    read(): Partial<Exchange> & { status: CheckStatus }
    verify(command: CheckCommand): void
    repair(operation: string): Promise<void>
}

export interface Session extends SessionLifecycle {
    readonly turns: Turns
    readonly workspace: Workspace
    readonly changes: ChangeReview
    readonly tasks: Tasks
    readonly checks: Checks
}
