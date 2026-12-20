// SPDX-License-Identifier: AGPL-3.0-or-later
// Hull inference v1. A handle selects a pre-provisioned grant. It never authenticates the caller.
export type Intent = Readonly<{ action: "release" | "inspect", grant: string, operation: string }>
export type Outcome = "denied" | "unused" | "unconfirmed" | "confirmed"

export function reference(x: unknown): x is string {
    return typeof x === "string" && /^[0-9a-f]{32}$/.test(x);
}

export function encode(intent: Intent): string {
    const { action, grant, operation } = intent;
    if ((action !== "release" && action !== "inspect") || !reference(grant) || !reference(operation))
        throw new Error("invalid_intent");
    return JSON.stringify({ v: 1, action, grant, operation });
}

// Compare the canonical wire representation too. Unknown fields and duplicate JSON keys are invalid.
export function decode(raw: unknown): Intent | undefined {
    if (typeof raw !== "string" || raw.length > 128) return;
    try {
        const value = JSON.parse(raw);
        if (encode(value) !== raw) return;
        return Object.freeze({ action: value.action, grant: value.grant, operation: value.operation });
    } catch { return; }
}

// A reply is a bounded acknowledgement. Neither the provider response nor broker state crosses IPC.
export function reply(intent: Intent, outcome: Outcome): string {
    if (!["denied", "unconfirmed", "confirmed", "unused"].includes(outcome) ||
        (outcome === "unused" && intent.action !== "inspect")) throw new Error("invalid_outcome");
    const { action, grant, operation } = intent;
    return JSON.stringify({ v: 1, action, grant, operation, outcome });
}

export function reconcile(intent: Intent, raw: unknown): Outcome | "unknown" {
    if (typeof raw !== "string" || raw.length > 160) return "unknown";
    try {
        const { outcome } = JSON.parse(raw);
        if (reply(intent, outcome) === raw) return outcome;
    } catch { /* An invalid reply establishes no delivery fact. */ }
    return "unknown";
}
