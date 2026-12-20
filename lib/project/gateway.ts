// SPDX-License-Identifier: AGPL-3.0-or-later
import { runTurn } from "./client.ts";
import { Agent } from "../agent/engine.ts";
import { HerdingSparks } from "../providers/herding.ts";
import type { Open } from "../providers/herding.ts";
import { MemoryJournal } from "../sessions/journal.ts";
import { check } from "../protocol/types.ts";
import type { SessionEvent, InferenceMeter } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import { reviewFile } from "./reviewer.ts";
import { projectTools } from "./registry.ts";
import { codingTools } from "./tools.ts";
import { Snapshot } from "./snapshot.ts";
import type { Checkpoint, StartSession } from "./ports.ts";
import type { Provider } from "../protocol/types.ts";
import { review } from "./review.ts";
import type { TaskState } from "./task.ts";
import { taskMessage } from "./task.ts";
import { prepare } from "./prepare.ts";

export type Options = {
    provider?: (confirm: (id: string) => void) => Provider
    taskWindow?: number
    maxOutput?: number, meter?: InferenceMeter, tools?: string[], reviewFiles?: string[] }

export function projectLauncher(host: string, model: string, open: Open, options: Options = {}): StartSession {
    return (input, writable, notify, prior, switched) => {
        let grants = options;
        if (switched) {
            const allowed = new Set(projectTools(writable.length > 0, new Set()).map(tool => tool.schema.name));
            grants = { provider: options.provider, taskWindow: options.taskWindow, maxOutput: options.maxOutput, meter: options.meter, tools: options.tools?.filter(name => allowed.has(name)) };
        }
        return projectSession(host, model, input, writable, open, grants, notify, prior);
    };
}

function projectSession(host: string, model: string, input: Record<string, unknown>,
    writable: string[], open: Open, options: Options = {}, notify?: (event: SessionEvent) => void, prior?: Checkpoint) {
    check(/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model) && !("calls" in input), "invalid_project_turn");
    const prepared = prepare(input, writable, options.tools);
    if (prior) prepared.snapshot = Snapshot.load(prior.working);
    const { snapshot, context } = prepared;
    let target = prior?.target;
    function confirmTarget(served: string) {
        check(target === undefined || target === served, "deployment_changed");
        target = served;
    }
    const provider = options.provider ? options.provider(confirmTarget)
        : new HerdingSparks(host, options.tools?.length !== 0, undefined, open, { meter: options.meter, confirmTarget });
    const available = codingTools(snapshot, writable, options.reviewFiles?.length ? {
        paths: options.reviewFiles, run: (file, id, stop) => reviewFile(provider, model, id, file, stop)
    } : undefined);
    const dispatch = options.tools ? available.select(options.tools) : available;
    const journal = new MemoryJournal("project", () => Date.now(), notify, prior?.events);
    const agent = new Agent({ provider, journal, project: context.messages,
        autoCompact: !!options.taskWindow, maxContext: options.taskWindow,
        task: options.taskWindow && input.task ? () => taskMessage(input.task as TaskState,
            review(prepared.original, snapshot).digest, options.taskWindow ?? 8192) : undefined,
        dispatch, maxOutput: options.maxOutput, sleep: ms => hull.sleep(ms) });
    function select(names?: string[]) {
        const active = names ? dispatch.select(names) : dispatch;
        const enabled = active.schemas().map(s => s.name);
        const next = prepared.contextFor(enabled);
        agent.configure(active, next.messages);
        prepared.context = next;
        return enabled;
    }
    return { prepared, agent, journal, select, target: () => target,
        enqueue: (kind: "steering" | "follow", text: string) => agent.queue.add(kind, text) };
}

export async function projectTurn(host: string, model: string, input: Record<string, unknown>,
    writable: string[], stop: Stop, open: Open, options: Options = {}) {
    const { prepared, agent, journal } = projectSession(host, model, input, writable, open, options);
    return runTurn({ prepared, agent, journal }, model, stop);
}
