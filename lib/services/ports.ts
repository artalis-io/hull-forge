// SPDX-License-Identifier: AGPL-3.0-or-later
export type SearchKind = "definition" | "references" | "callers";
export interface ProjectQuery {
    search(kind: SearchKind, name: string, offset?: number): unknown
}

export interface DelegationService {
    details(): unknown
    submit(requestId: string, prompt: string): unknown
    result(requestId: string, waitMs?: number): unknown
    cancel(requestId: string): unknown
}
export interface ProposalReader {
    page(requestId: string, digest: string, offset?: number): unknown
}
