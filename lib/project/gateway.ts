// SPDX-License-Identifier: AGPL-3.0-or-later
import { Agent } from "../agent/engine.ts";
import { HerdingSparks } from "../providers/herding.ts";
import type { Open } from "../providers/herding.ts";
import { MemoryJournal } from "../sessions/journal.ts";
import { check } from "../protocol/types.ts";
import type { SessionEvent } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import { reviewFile } from "./reviewer.ts";
import { projectTools } from "./registry.ts";
import { codingTools } from "./tools.ts";
import { Snapshot } from "./snapshot.ts";
import type { Checkpoint, StartSession } from "./ports.ts";
import { prepare } from "./prepare.ts";

export type Options = { tools?: string[], reviewFiles?: string[] }

export function projectLauncher(host: string, key: string, model: string, open?: Open, options: Options = {}): StartSession {
    return (input, writable, notify, prior, switched) => {
        let grants = options;
        if (switched) {
            const allowed = new Set(projectTools(writable.length > 0, new Set()).map(tool => tool.schema.name));
            grants = { tools: options.tools?.filter(name => allowed.has(name)) };
        }
        return projectSession(host, key, model, input, writable, open, grants, notify, prior);
    };
}

function projectSession(host: string, key: string, model: string, input: Record<string, unknown>,
    writable: string[], open?: Open, options: Options = {}, notify?: (event: SessionEvent) => void, prior?: Checkpoint) {
    check(/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model) && !("calls" in input), "invalid_project_turn");
    const prepared = prepare(input, writable, options.tools);
    if (prior) prepared.snapshot = Snapshot.load(prior.working);
    const { snapshot, context } = prepared;
    let target = prior?.target;
    const provider = new HerdingSparks(host, key, options.tools?.length !== 0, undefined, open, {
        confirmTarget(served) {
            check(target === undefined || target === served, "deployment_changed");
            target = served;
        }
    });
    const available = codingTools(snapshot, writable, options.reviewFiles?.length ? {
        paths: options.reviewFiles, run: (file, id, stop) => reviewFile(provider, model, id, file, stop)
    } : undefined);
    const dispatch = options.tools ? available.select(options.tools) : available;
    const journal = new MemoryJournal("project", () => Date.now(), notify, prior?.events);
    const agent = new Agent({ provider, journal, project: context.messages,
        dispatch, sleep: ms => hull.sleep(ms) });
    function select(names?: string[]) {
        const active = names ? dispatch.select(names) : dispatch;
        const enabled = active.schemas().map(s => s.name);
        const next = prepared.contextFor(enabled);
        agent.configure(active, next.messages);
        prepared.context = next;
        return enabled;
    }
    return { prepared, agent, journal, select, target: () => target };
}

export async function projectTurn(host: string, key: string, model: string, input: Record<string, unknown>,
    writable: string[], stop: Stop, open?: Open, options: Options = {}) {
    const { prepared, agent, journal } = projectSession(host, key, model, input, writable, open, options);
    const state = await agent.run(prepared.prompt, model, stop);
    const events = journal.history();
    const last = events.at(-1);
    check(state === "completed", last?.type === "state" ? last.code ?? state : state);
    const operations = events.flatMap(e => e.type === "operation" && ["completed", "failed", "denied"].includes(e.phase)
        ? [{ name: e.name, phase: e.phase, reason: e.reason }] : []);
    const reply = events.findLast(e => e.type === "message" && e.message.role === "assistant");
    check(reply?.type === "message", "missing_reply");
    return { ...prepared, answer: reply.message.content, operations };
}
