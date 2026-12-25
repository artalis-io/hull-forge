// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Call, Fact, Result, Schema } from "../protocol/types.ts";
import { waiting } from "../protocol/cancel.ts";
import type { Cancellation } from "../protocol/cancel.ts";
import { maxBytes, maxBatchBytes } from "./contracts.ts";
import type { Outcome, Grant } from "./contracts.ts";

export type Tool<P> = {
    schema: Schema
    plan(args: string): P | undefined
    resultLimit?: typeof maxBatchBytes
    declines?(raw: string): boolean
    finalTool?(required?: boolean): Tool<P>
    itemCount?(plan: P): number
    sequential?: boolean
    terminate?: boolean
    terminalAnswer?(plan: P): string | undefined
}

type Context = {
    hasProse?: boolean
    sessionId: string, turn?: number, stop: Cancellation, emit: (fact: Fact) => void
}
type Observation = { result: Result, terminate: boolean, answer?: string }
export interface Dispatch {
    schemas(): Schema[]
    finalOnly?(required?: boolean): Dispatch | undefined
    dispatch(ctx: Context, calls: Call[], prefix: string): Promise<Observation[]>
}

type Operation = Extract<Fact, { type: "operation" }>

type Runner<P> = {
    id: string
    run(plan: P, operationId: string, stop: Cancellation): Promise<Outcome>
}
type Authorizer<P> = {
    authorize(plan: P & { operationId: string, sessionId: string, turn?: number, backend: string },
        stop: Cancellation): Promise<string | Grant>
}

export class ToolDispatcher<P extends { path: string, paths?: string[] }> implements Dispatch {
    private tools = new Map<string, Tool<P>>();
    private backend: Runner<P>;
    private policy: Authorizer<P>;

    constructor(backend: Runner<P>, policy: Authorizer<P>, tools: Tool<P>[]) {
        this.backend = backend;
        this.policy = policy;
        for (const tool of tools) {
            check(!this.tools.has(tool.schema.name), "duplicate_tool");
            this.tools.set(tool.schema.name, tool);
        }
    }

    // Build an immutable view for one turn. All views share the same approval ledger.
    select(names: readonly string[]) {
        check(new Set(names).size === names.length && names.every(name => this.tools.has(name)), "invalid_tools");
        return new ToolDispatcher(this.backend, this.policy,
            Array.from(this.tools.values()).filter(tool => names.includes(tool.schema.name)));
    }

    // Derive the last-request view from the active selection, retaining its policy and backend.
    finalOnly(required = false): Dispatch | undefined {
        const tools: Tool<P>[] = [];
        for (const [name, tool] of this.tools) {
            if (!tool.finalTool) continue;
            const final = tool.finalTool(required);
            check(final.schema.name === name && final.terminalAnswer, "invalid_terminal_tool");
            tools.push(final);
        }
        return tools.length ? new ToolDispatcher(this.backend, this.policy, tools) : undefined;
    }

    schemas(): Schema[] { return Array.from(this.tools.values(), t => t.schema); }

    private async invoke(ctx: Context, call: Call, operationId: string, single: boolean): Promise<Observation> {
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
            if (single && !ctx.hasProse && tool.declines?.(call.arguments)) return deny("incomplete");
            const plan = tool.plan(call.arguments);
            if (!plan) return deny("invalid_arguments");
            const items = tool.itemCount?.(plan);
            const answer = tool.terminalAnswer?.(plan);
            if (answer !== undefined && (!single || ctx.hasProse)) return deny("invalid_arguments");
            const scope = plan.paths ? { paths: plan.paths.slice() } : { path: plan.path };
            log("approval_requested", scope);
            const grant = await this.policy.authorize({ ...plan, operationId,
                sessionId: ctx.sessionId, turn: ctx.turn, backend: this.backend.id }, stop);
            if (typeof grant === "string") return deny(grant);
            log("authorized", { expiresAt: grant.expiresAt, ...scope });
            const reason = grant.consume();
            if (reason) return deny(reason);
            log("started");
            stop.check();
            started = true;
            const out = await waiting(stop, this.backend.run(plan, operationId, stop));
            if (!out.ok) {
                log("failed", { items, reason: out.code });
                return error(out.code);
            }
            const limit = Math.min(tool.resultLimit ?? maxBytes, maxBatchBytes);
            if (out.bytes > limit || out.text.length > limit) {
                log("failed", { reason: "too_large" });
                return error("too_large");
            }
            log("completed", { items, bytes: out.bytes });
            return { result: { role: "tool", callId: call.id, content: out.text, error: false },
                answer, terminate: answer !== undefined || tool.terminate === true };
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
                group.push(this.invoke(ctx, calls[i], prefix + "/" + i, calls.length === 1));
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
