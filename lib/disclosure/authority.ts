// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { check } from "../protocol/types.ts";
import { authorize, digest } from "./policy.ts";
import type { Grant, Receipt } from "./policy.ts";

export type Proposal = Readonly<{ url: string, deployment: string, body: string }>
export type Authorization = Readonly<Receipt & {
    destinationId: string, deploymentId: string, provenanceDigest: string,
    authorizationId: string, issuedAt: number, expiresAt: number
}>

// Only this closure's original object can be redeemed. A copy, including a DB row, has no authority.
export function authority(policies: readonly Grant[], now = Date.now) {
    const grants = policies.map(g => Object.freeze({ ...g }));
    const issued = new WeakSet<Authorization>();
    const start = now();
    const deadline = start + 600000;
    return {
        issue(p: Proposal): Authorization {
            const issuedAt = now();
            check(issuedAt >= start && issuedAt < deadline, "expired_session");
            const grant = grants.find(g => g.model === p.deployment);
            check(grant, "deployment_denied");
            const receipt = authorize(grant, p.url, p.body);
            const ticket = Object.freeze({ ...receipt, destinationId: p.url, deploymentId: p.deployment,
                provenanceDigest: digest(JSON.stringify([receipt.origin, receipt.classification, receipt.grant, receipt.bodyDigest])),
                authorizationId: crypto.randomToken(24), issuedAt, expiresAt: Math.min(deadline, issuedAt + 5000) });
            issued.add(ticket);
            return ticket;
        },
        consume(ticket: Authorization, p: Proposal) {
            check(issued.delete(ticket), "invalid_authorization");
            const t = now();
            check(t >= ticket.issuedAt && t < ticket.expiresAt && ticket.destinationId === p.url &&
                ticket.deploymentId === p.deployment && ticket.bodyDigest === digest(p.body), "disclosure_denied");
        }
    };
}
