// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Report, Artifact } from "../delegation/contracts.ts";
import type { Policy } from "../delegation/task.ts";
import { gitPatch } from "../project/export.ts";
import { revision } from "../supervision/context.ts";

import type { DelegationService, ProposalReader } from "./ports.ts";

export type Grant = { name: string, baseline: string, policy: Policy, limit: number, release: "status" | "summary" | "patch", profile?: string, incremental?: boolean,
    authorizedTask?: { requestId: string, promptDigest: string }, recordReadPaths?: boolean, expiresAt?: number };
export type Ticket = { id: string, prompt: string, state: "queued" | "claimed" | "cancelled" | "stopping" };
export interface Store {
    grant: Grant
    submit(id: string, prompt: string): void
    get(id: string): Ticket
    cancel(id: string): void
    report(id: string): Report | undefined
    artifact(id: string, digest: string): Artifact
    record(id: string, kind: string, digest: string): void
}

export function ticketId(name: string, baseline: string, requestId: string) {
    check(/^[A-Za-z0-9_-]{1,64}$/.test(requestId), "invalid_request_id");
    return revision(["mcp", name, baseline, requestId]);
}

export function jobs(store: Store, files: { path: string, content: string }[],
    pause?: (ms: number) => Promise<void>) {
    const { name, baseline, policy, limit, release } = store.grant;
    const identity = (requestId: string) => ticketId(name, baseline, requestId);
    function publish(id: string, kind: string, value: unknown) {
        store.record(id, kind, revision(value));
        return value;
    }
    function read(id: string) {
        // A terminal report prevents future cancellation. Read the ticket last
        // to observe cancellation that won before report persistence.
        const report = store.report(id);
        const row = store.get(id);
        const stopped = row.state === "stopping" && report && report.status !== "running";
        const status = stopped ? "cancelled" : report && report.status !== "running" ? report.status :
            row.state === "claimed" ? "running_or_interrupted" : row.state;
        return { report, stopped, status };
    }
    function result(requestId: string, current?: ReturnType<typeof read>) {
        const id = identity(requestId);
        const { report, stopped, status } = current ?? read(id);
        const body = !stopped && report?.status === "completed" && release !== "status" ? {
            summary: report.summary, questions: report.questions, truncated: report.truncated, citations: report.citations,
            toolFailures: report.toolFailures, proposal: report.proposal,
            review: report.review?.kind === "complete" ? {
                count: report.review.findings.length, truncated: report.review.findings.length > 3,
                findings: report.review.findings.slice(0, 3)
            } : undefined
        } : {};
        const metadata = { requestId, baseline, status,
            completionFailures: status === "failed" && release === "patch" ? report?.completionFailures : undefined,
            continuationRequiresOperator: status === "suspended_budget" || undefined,
            obligations: report?.obligations,
            error: report?.error && report.status !== "suspended_budget" ? "worker_failed" : undefined,
            usage: report?.usage?.worker, verified: false };
        const result = { ...metadata, ...body };
        return publish(id, "result", JSON.stringify(result).length <= 4096 ? result :
            { ...metadata, proposal: body.proposal, toolFailures: body.toolFailures, truncated: true });
    }
    // Internal observations are not releases. Publish one fresh projection on exit.
    async function wait(requestId: string, remaining: number) {
        check(pause, "wait_unavailable");
        const id = identity(requestId);
        while (remaining > 0) {
            const current = read(id);
            if (current.status !== "queued" && current.status !== "running_or_interrupted")
                return result(requestId, current);
            const interval = Math.min(250, remaining);
            await pause(interval);
            remaining -= interval;
        }
        return result(requestId);
    }
    const tasks: DelegationService = {
        details: () => publish(name, "policy", { name, baseline, limit, release, expiresAt: store.grant.expiresAt, incremental: store.grant.incremental, taskClass: policy.taskClass, budget: policy.budget,
            writable: policy.writable, model: policy.model, host: policy.host, tools: policy.tools }),
        submit(requestId, prompt) {
            check(prompt.trim() && prompt.length <= 2048, "invalid_prompt");
            store.submit(identity(requestId), prompt);
            return result(requestId);
        },
        result(requestId, waitMs = 0) {
            check(Number.isSafeInteger(waitMs) && waitMs >= 0 && waitMs <= 20000, "invalid_wait");
            return waitMs ? wait(requestId, waitMs) : result(requestId);
        },
        cancel(requestId) {
            store.cancel(identity(requestId));
            return result(requestId);
        }
    };
    const proposals: ProposalReader | undefined = release === "patch" ? {
        page(requestId, digest, offset = 0) {
            const id = identity(requestId);
            const report = store.report(id);
            check(/^[a-f0-9]{64}$/.test(digest) && report?.status === "completed" &&
                report.proposal?.digest === digest && store.get(id).state === "claimed", "proposal_unavailable");
            const artifact = store.artifact(id, digest);
            const patch = gitPatch(files, artifact.patch, digest, policy.writable);
            check(Number.isSafeInteger(offset) && offset >= 0 && offset < patch.length, "invalid_offset");
            const midPair = (at: number) => at > 0 && patch.codePointAt(at - 1)! > 0xffff;
            check(!midPair(offset), "invalid_offset");
            let end = Math.min(patch.length, offset + 512);
            if (midPair(end)) end--;
            const text = patch.slice(offset, end);
            return publish(id, "patch", { requestId, baseline, digest, offset, text,
                next: end < patch.length ? end : null, verified: false });
        }
    } : undefined;
    return { tasks, proposals };
}
