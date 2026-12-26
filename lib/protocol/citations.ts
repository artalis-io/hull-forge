// SPDX-License-Identifier: AGPL-3.0-or-later
export type Citation = {
    path: string, line?: number, end?: number, revision?: number, evidence?: string,
    kind: "file" | "span" | "definition" | "call" | "quote", symbol?: string,
    status: "verified" | "contradicted" | "unverified", reason: string
};
export type Citations = { items: Citation[], truncated: boolean };
