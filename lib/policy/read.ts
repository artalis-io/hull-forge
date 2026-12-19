// SPDX-License-Identifier: AGPL-3.0-or-later
import { maxBytes } from "../tools/contracts.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import { waiting } from "../protocol/cancel.ts";

export const fixture = "fixtures/read.txt";
export { maxBytes };
export type Read = { kind: "read", path: typeof fixture, maxBytes: typeof maxBytes }
export type Challenge = Read & { operationId: string, sessionId: string, backend: string }
export type Decision = "deny" | "reject" | { scope: "once" | "session", expiresAt: number }
export type Approve = (request: Readonly<Challenge>, stop: Cancellation) => Promise<Decision>

export class Policy {
    private decide: Approve;
    private now: () => number;
    private epoch = 0;
    private sessionGrants = new Map<string, number>();
    private used = new Set<string>();

    constructor(now: () => number, decide: Approve = async () => "deny") {
        this.now = now;
        this.decide = decide;
    }

    revoke() {
        this.epoch++;
        this.sessionGrants.clear();
    }

    async authorize(plan: Challenge, stop: Cancellation) {
        stop.check();
        if (plan.kind !== "read" || plan.path !== fixture || plan.maxBytes !== maxBytes) return "deny";
        const epoch = this.epoch;
        const key = JSON.stringify([plan.sessionId, plan.backend, plan.kind, plan.path, plan.maxBytes]);
        const remembered = this.sessionGrants.get(key);
        const decision = remembered === undefined
            ? await waiting(stop, this.decide(Object.freeze({ ...plan }), stop))
            : { scope: "session", expiresAt: remembered };
        if (decision === "deny" || decision === "reject") return decision;
        const { scope, expiresAt } = decision;
        if ((scope !== "session" && scope !== "once") || !Number.isSafeInteger(expiresAt)) return "deny";
        const validate = () => {
            stop.check();
            if (this.epoch !== epoch) return "revoked";
            if (expiresAt <= this.now()) return "expired";
            if (this.used.has(plan.operationId)) return "already_used";
            return undefined;
        };
        const reason = validate();
        if (reason) return reason;
        if (scope === "session") this.sessionGrants.set(key, expiresAt);
        return {
            expiresAt,
            consume: () => {
                const why = validate();
                if (!why) this.used.add(plan.operationId);
                return why;
            }
        };
    }
}
