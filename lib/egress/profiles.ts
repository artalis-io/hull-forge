// SPDX-License-Identifier: AGPL-3.0-or-later
import { db } from "hull:db";
import { crypto } from "hull:crypto";
import { digest } from "../disclosure/policy.ts";
import type { Grant } from "../disclosure/policy.ts";
import { workerPolicyRevision } from "../disclosure/lifecycle.ts";
import { receipts } from "../disclosure/receipts.ts";
import type { Open } from "../providers/herding.ts";
import type { Task } from "../delegation/task.ts";
import { mediated, MAX_STREAM_LIFE_MS } from "./transport.ts";
import type { StreamLimits } from "./transport.ts";

export function standalone(sql: Hull.DbConnection, id: string, host: string, key: string, model: string, limits?: StreamLimits) {
    const fingerprint = digest(JSON.stringify(["standalone", id, host, model, crypto.randomToken(24)]));
    return mediated(host, key, [{ revision: 1, host, model, fingerprint, session: fingerprint, scope: "operator" }],
        receipts(sql, "@standalone", id).reserve, undefined, limits);
}

export function operator(profile: "conversation" | "project", host: string, key: string, models: string[], fixture?: Open) {
    const session = crypto.randomToken(24);
    const grants = models.map((model): Grant => {
        const fingerprint = digest(JSON.stringify([profile, session, host, model]));
        return { revision: 1, host, model, fingerprint, session: fingerprint, scope: "operator" };
    });
    return mediated(host, key, grants, receipts(db.default(), "@" + profile, session).reserve, fixture);
}

export function scoped(job: Task, key: string, log: ReturnType<typeof receipts>, fixture?: Open) {
    const { host, model, fingerprint } = job;
    const deadline = Date.now() + job.budget.timeoutMs;
    return mediated(host, key, [{ revision: workerPolicyRevision, host, model, fingerprint, session: fingerprint,
        scope: "scoped-worker" }], log.reserve, fixture, {
            maxLifeMs: Math.min(MAX_STREAM_LIFE_MS, Math.max(1000, job.budget.timeoutMs)),
            deadlineAt: () => deadline
        });
}
