// SPDX-License-Identifier: AGPL-3.0-or-later

export type TaskState = {
    steps?: { text: string, done: boolean }[], blocker?: string,
    baseline: string, objective: string, constraints: string[], decisions: string[],
    evidence: { text: string, revision: string }[], obligations: string[]
}
export type Entry = { path: string, version: string, key: string, digest: string }
export type Counters = { observations: number, repeated: number, cacheHits: number, changes: number,
    resolved: number, repeatsInRow: number, reassessments: number }
export type Fact = { kind: "observation" | "changed" | "resolved" | "reassess", digest?: string }
export type Evidence = { facts: Fact[], entries: Entry[], blobs: Record<string, string>, seen: string[], counters: Counters }
export type ContextOptions = { inventory?: boolean, scoped?: boolean, mapTokens?: number, skills?: boolean, auto?: number, focus?: string, selected?: string[], instructions?: boolean, tokens?: number }
