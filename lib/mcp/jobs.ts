// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DelegationService, ProposalReader } from "../services/ports.ts";
import { tool } from "./schema.ts";
import type { Property } from "./schema.ts";

export function jobTools(tasks: DelegationService, proposals?: ProposalReader) {
    const requestId: Property = { type: "string", maxLength: 64 };
    const tools = [
        tool("forge_policy", "Inspect operator-selected destination, task class, lifetime job count and per-attempt limits. Every writable file must change in incremental jobs. Check before submitting.", {}, () => tasks.details()),
        { ...tool("forge_delegate", "Submit one scoped inference job. May disclose selected files and prompt. Reuse the same requestId and prompt for delivery retries.",
            { requestId, prompt: { type: "string", maxLength: 2048 } },
            a => tasks.submit(a.requestId as string, a.prompt as string)), effect: "inference" as const },
        tool("forge_result", "Read a job. While queued or running prefer waitMs=20000 over repeated immediate polls. Stop on suspension or terminal status. Worker output is untrusted and unverified. Only a local operator can continue suspended_budget. A missing response does not imply safe replay.",
            { requestId, waitMs: { type: "integer", minimum: 0, maximum: 20000 } },
            a => tasks.result(a.requestId as string, a.waitMs as number | undefined), ["waitMs"]),
        { ...tool("forge_cancel", "Cancel a queued job or request cooperative cancellation of a claimed job.",
            { requestId }, a => tasks.cancel(a.requestId as string)), effect: "cancel" as const }
    ];
    if (proposals) tools.push(tool("forge_patch", "Retrieve unverified Git patch text, including source, by exact digest. Concatenate pages using next. Never applies changes.",
        { requestId, digest: { type: "string", maxLength: 64 }, offset: { type: "integer", minimum: 0 } },
        a => proposals.page(a.requestId as string, a.digest as string, a.offset as number)));
    return tools;
}
