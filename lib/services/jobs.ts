// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Report, Artifact } from "../delegation/contracts.ts";
import type { Policy } from "../delegation/task.ts";
import { gitPatch } from "../project/export.ts";
import { revision } from "../supervision/context.ts";

import type { DelegationService, ProposalReader } from "./ports.ts";

export type Grant = { name: string, baseline: string, policy: Policy, limit: number, release: "status" | "summary" | "patch" };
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

export function jobs(store: Store, files: { path: string, content: string }[]) {
    const { name, baseline, policy, limit, release } = store.grant;
    function identity(requestId: string) {
        check(/^[A-Za-z0-9_-]{1,64}$/.test(requestId), "invalid_request_id");
        return revision(["mcp", name, baseline, requestId]);
    }
    function publish(id: string, kind: string, value: unknown) {
        store.record(id, kind, revision(value));
        return value;
    }
    function result(requestId: string) {
        const id = identity(requestId);
        const row = store.get(id);
        const report = row.state === "claimed" || row.state === "stopping" ? store.report(id) : undefined;
        const stopped = row.state === "stopping" && report && report.status !== "running";
        const status = stopped ? "cancelled" : report && report.status !== "running" ? report.status :
            row.state === "claimed" ? "running_or_interrupted" : row.state;
        const body = !stopped && report?.status === "completed" && release !== "status" ? {
            summary: report.summary, questions: report.questions, truncated: report.truncated,
            toolFailures: report.toolFailures, proposal: report.proposal,
            review: report.review?.kind === "complete" ? {
                count: report.review.findings.length, truncated: report.review.findings.length > 3,
                findings: report.review.findings.slice(0, 3)
            } : undefined
        } : {};
        return publish(id, "result", { requestId, baseline, status, ...body,
            error: report?.error ? "worker_failed" : undefined,
            usage: report?.usage?.worker, verified: false });
    }
    const tasks: DelegationService = {
        details: () => publish(name, "policy", { name, baseline, limit, release, taskClass: policy.taskClass, budget: policy.budget,
            writable: policy.writable, model: policy.model, host: policy.host, tools: policy.tools }),
        submit(requestId, prompt) {
            check(prompt.trim() && prompt.length <= 2048, "invalid_prompt");
            store.submit(identity(requestId), prompt);
            return result(requestId);
        },
        result,
        cancel(requestId) {
            store.cancel(identity(requestId));
            return result(requestId);
        }
    };
    const proposals: ProposalReader | undefined = release === "patch" ? {
        page(requestId, digest, offset = 0) {
            const id = identity(requestId);
            check(/^[a-f0-9]{64}$/.test(digest) && store.get(id).state === "claimed", "proposal_unavailable");
            const report = store.report(id);
            check(report?.status === "completed" && report.proposal?.digest === digest, "proposal_unavailable");
            const artifact = store.artifact(id, digest);
            const patch = gitPatch(files, artifact.patch, digest, policy.writable);
            check(Number.isSafeInteger(offset) && offset >= 0 && offset < patch.length, "invalid_offset");
            const text = patch.slice(offset, offset + 512);
            const end = offset + text.length;
            return publish(id, "patch", { requestId, baseline, digest, offset, text,
                next: end < patch.length ? end : null, verified: false });
        }
    } : undefined;
    return { tasks, proposals };
}
