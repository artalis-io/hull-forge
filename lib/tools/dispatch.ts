// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Call, Fact, Result, Schema } from "../protocol/types.ts";
import { waiting } from "../protocol/cancel.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import { fixture, maxBytes } from "../policy/read.ts";
import type { Policy, Read } from "../policy/read.ts";
import type { Backend } from "../execution/backend.ts";

type Tool = {
    schema: Schema
    plan(args: string): Read | undefined
    sequential?: boolean
    terminate?: boolean
}

export const read: Tool = {
    schema: { name: "read", description: "Read the approved UTF-8 fixture.",
        parameters: { type: "object", properties: { path: { type: "string", enum: [fixture] } },
            required: ["path"], additionalProperties: false } },
    plan(args) {
        // The narrow grammar rejects duplicate keys, extra properties and ambiguous paths.
        if (!/^\s*\{\s*"path"\s*:\s*"fixtures\/read\.txt"\s*\}\s*$/.test(args)) return;
        return { kind: "read", path: fixture, maxBytes };
    }
};

type Context = {
    sessionId: string, stop: Cancellation, emit: (fact: Fact) => void
}
type Observation = { result: Result, terminate: boolean }
type Operation = Extract<Fact, { type: "operation" }>

export class Dispatcher {
    private tools = new Map<string, Tool>();
    private backend: Backend;
    private policy: Policy;

    constructor(backend: Backend, policy: Policy, tools: Tool[] = [read]) {
        this.backend = backend;
        this.policy = policy;
        for (const tool of tools) {
            check(!this.tools.has(tool.schema.name), "duplicate_tool");
            this.tools.set(tool.schema.name, tool);
        }
    }

    schemas(): Schema[] { return Array.from(this.tools.values(), t => t.schema); }

    private async invoke(ctx: Context, call: Call, operationId: string): Promise<Observation> {
        const { stop } = ctx;
        const log = (phase: Operation["phase"], details: Partial<Operation> = {}) =>
            ctx.emit({ type: "operation", operationId, name: call.name, callId: call.id, phase, ...details });
        const error = (content: string): Observation => ({
            result: { role: "tool", callId: call.id, error: true, content }, terminate: false
        });
        const deny = (reason: string) => {
            log("denied", { reason });
            return error(reason);
        };

        let started = false;
        log("proposed");
        try {
            stop.check();
            const tool = this.tools.get(call.name);
            if (!tool) return deny("unavailable");
            const plan = tool.plan(call.arguments);
            if (!plan) return deny("invalid_arguments");
            log("approval_requested", { path: plan.path });
            const grant = await this.policy.authorize({ ...plan, operationId,
                sessionId: ctx.sessionId, backend: this.backend.id }, stop);
            if (typeof grant === "string") return deny(grant);
            log("authorized", { expiresAt: grant.expiresAt, path: plan.path });
            const reason = grant.consume();
            if (reason) return deny(reason);
            log("started");
            stop.check();
            started = true;
            const out = await waiting(stop, this.backend.run(plan, operationId, stop));
            if (!out.ok) {
                log("failed", { reason: out.code });
                return error(out.code);
            }
            if (out.bytes > maxBytes || out.text.length > maxBytes) {
                log("failed", { reason: "too_large" });
                return error("too_large");
            }
            log("completed", { bytes: out.bytes });
            return { result: { role: "tool", callId: call.id, content: out.text, error: false },
                terminate: tool.terminate === true };
        } catch {
            if (started || stop.cancelled) {
                log("interrupted", { uncertain: started, reason: stop.cancelled ? "cancelled" : "outcome_unknown" });
                return error("interrupted");
            }
            return deny("approval_failed");
        }
    }

    async dispatch(ctx: Context, calls: Call[], prefix: string) {
        const results: Observation[] = [];
        for (let i = 0; i < calls.length;) {
            ctx.stop.check();
            const group: Promise<Observation>[] = [];
            const sequential = this.tools.get(calls[i].name)?.sequential;
            while (true) {
                group.push(this.invoke(ctx, calls[i], prefix + "/" + i));
                i++;
                if (sequential || group.length === 4 || i === calls.length || this.tools.get(calls[i].name)?.sequential) break;
            }
            const batch = await Promise.all(group);
            ctx.stop.check();
            check(!batch.some(r => r.result.error && r.result.content === "interrupted"), "reconciliation_required");
            results.push(...batch);
        }
        return results;
    }
}
