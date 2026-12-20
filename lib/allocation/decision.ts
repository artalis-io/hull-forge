// SPDX-License-Identifier: AGPL-3.0-or-later
export const kinds = ["definition", "references", "spans", "fact", "validation", "reason", "delegate"];

// A request for delegation is advice only. No deployment, policy or launch authority here.
export function allocate(kind: string, matches: number, supported: boolean) {
    if (kind === "delegate") return { mode: "delegated", reason: "explicit_request" };
    if (kind === "reason") return { mode: "supervisor", reason: "judgment_required" };
    if (!supported || !kinds.includes(kind)) return { mode: "supervisor", reason: "unsupported" };
    if (!matches && kind !== "fact") return { mode: "supervisor", reason: "missing" };
    if (matches > 1 && kind !== "fact") return { mode: "supervisor", reason: "ambiguous" };
    return { mode: "deterministic", reason: kind === "references" ? "possible_callers" : "captured" };
}
