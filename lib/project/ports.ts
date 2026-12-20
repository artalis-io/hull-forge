// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Observations } from "./evidence.ts";
import type { Checkpoint } from "./checkpoints.ts";
import type { Agent } from "../agent/engine.ts";
import type { SessionEvent } from "../protocol/types.ts";
import type { Journal } from "../sessions/journal.ts";
import type { prepare } from "./prepare.ts";

export type { Checkpoint, SessionStore } from "./checkpoints.ts";

export type StartSession = (input: Record<string, unknown>, writable: string[],
    notify: (event: SessionEvent) => void, prior?: Checkpoint, switched?: boolean) => {
        contextPlan?: () => { excerpts: string[], invalidated: string[], originalEstimate: number, projectedEstimate: number }
        observations?: Pick<Observations, "save" | "summary" | "resolve">
        prepared: ReturnType<typeof prepare>
        agent: Pick<Agent, "remainingTurns" | "run" | "compact">
        enqueue(kind: "steering" | "follow", text: string): void
        journal: Pick<Journal, "history">
        target(): string | undefined
        select(names?: string[]): string[]
    }
