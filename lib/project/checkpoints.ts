// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Exchange } from "../verification/backend.ts";
import type { ContextOptions, TaskState, Evidence } from "./metadata.ts";
import type { SavedChanges } from "./changes.ts";
import type { SessionEvent } from "../protocol/types.ts";

export type CheckpointInput = {
    files: { path: string, content: string }[]
    prompt?: string
    context?: ContextOptions
    carriedFrom?: string
    task?: TaskState
    observations?: Evidence
    external?: Exchange
}

export type Checkpoint = SavedChanges & {
    input: CheckpointInput, target: string, events: SessionEvent[], notice: string
}

export type SessionInfo = {
    id: string, parent: string | null, forkTurn: number | null,
    earliest: number, turn: number, pending: number, updated: number
}
export type Page = { entries: SessionInfo[], more: boolean }
export type Tree = { current: string, root: string, turns: number[], branches: Page }

export interface SessionStore {
    readonly id: string
    ensureNew(): void
    read(): Checkpoint
    save(state: Checkpoint): void
    fork(id: string, turn?: number): SessionStore
    tree(offset?: number): Tree
    search(query?: string, offset?: number): Page
    sibling(id: string): SessionStore
}
