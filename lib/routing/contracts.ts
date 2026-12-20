// SPDX-License-Identifier: AGPL-3.0-or-later
export type Profile = {
    task: "locate" | "explain" | "review" | "edit", language: string, domain: string,
    reasoningSteps: number, risk: string, verification: string, structured: boolean,
    tools: string[], contextBand: number
}
export type Requirements = {
    profile: Profile, disclosure: string, input: number, output: number, toolReserve: number,
    tokens: number, requests: number, timeoutMs: number
}
export type Destination = { host: string, model: string, deployment: string }
export type Objective = "acceleratorMs" | "energyMj" | "wallMs" | "supervisorTokens" | "externalMicros"
export type Policy = {
    revision: string, evidenceRevision: string, baseline: string, allow: (Destination & { disclosures: string[] })[],
    objective: Objective, minTasks: number, floorBps: number, marginBps: number, savingsBps: number,
    maxAgeSeconds: number, maxP95Ms: number, maxMemoryMiB: number
}
export type Candidate = Destination & {
    route: string, usage: boolean, tools: string[], effectiveContext: number, maxOutput: number,
    accepted: number, critical: number, absoluteBps: number, pairedBps: number,
    total: number, peakMiB: number, p95Ms: number
}
export type Evidence = {
    revision: string, measuredAt: number, profile: Profile, tasks: number, candidates: Candidate[]
}
