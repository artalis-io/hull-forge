// SPDX-License-Identifier: AGPL-3.0-or-later
import type { VerificationBackend } from "../verification/backend.ts";
import type { Observations } from "./evidence.ts";
import type { Checkpoint } from "./checkpoints.ts";
import type { Stop } from "../protocol/cancel.ts";
import type { SessionEvent, State } from "../protocol/types.ts";
import type { prepare } from "./prepare.ts";
import type { SourceView } from "./snapshot.ts";

export type { Checkpoint, SessionStore } from "./checkpoints.ts";

export type StartSession = (input: Record<string, unknown>, writable: string[],
    notify: (event: SessionEvent) => void, prior?: Checkpoint, switched?: boolean) => {
        verifier: VerificationBackend
        contextPlan?: () => { excerpts: string[], invalidated: string[], originalEstimate: number, projectedEstimate: number }
        observations?: Pick<Observations, "save" | "summary" | "resolve">
        prepared: ReturnType<typeof prepare>
        source?: SourceView
        agent: {
            readonly remainingTurns: number
            readonly toolAnswer?: string
            run(prompt: string, model: string, stop: Stop): Promise<State>
            compact(model: string, stop: Stop): Promise<boolean>
        }
        enqueue(kind: "steering" | "follow", text: string): void
        journal: { history(): SessionEvent[] }
        target(): string | undefined
        select(names?: string[]): string[]
    }
