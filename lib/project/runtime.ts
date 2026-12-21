// SPDX-License-Identifier: AGPL-3.0-or-later
import { planContext } from "./planner.ts";
import { reuseReads } from "./reuse.ts";
import { Agent } from "../agent/engine.ts";
import { MemoryJournal } from "../sessions/journal.ts";
import { check } from "../protocol/types.ts";
import type { SessionEvent } from "../protocol/types.ts";
import { reviewFile } from "./reviewer.ts";
import { projectTools } from "./registry.ts";
import { Observations } from "./evidence.ts";
import type { Evidence } from "./evidence.ts";
import { codingTools } from "./tools.ts";
import { Snapshot } from "./snapshot.ts";
import type { Checkpoint, StartSession } from "./ports.ts";
import type { Provider } from "../protocol/types.ts";
import { review } from "./review.ts";
import type { TaskState } from "./task.ts";
import { taskMessage } from "./task.ts";
import { prepare } from "./prepare.ts";

export type RuntimeOptions = {
    provider: (confirm: (id: string) => void, tools: boolean) => Provider
    readLines?: number
    planner?: boolean
    batches?: boolean
    reuse?: boolean
    experimentalCalls?: 8 | 16 | 32
    taskWindow?: number
    maxOutput?: number, tools?: string[], reviewFiles?: string[] }

export function projectRuntime(model: string, options: RuntimeOptions): StartSession {
    return (input, writable, notify, prior, switched) => {
        let grants = options;
        if (switched) {
            const allowed = new Set(projectTools(writable.length > 0, new Set(), options.batches, options.readLines).map(tool => tool.schema.name));
            grants = { readLines: options.readLines, planner: options.planner, batches: options.batches, reuse: options.reuse, provider: options.provider, taskWindow: options.taskWindow, maxOutput: options.maxOutput, tools: options.tools?.filter(name => allowed.has(name)) };
        }
        return projectSession(model, input, writable, grants, notify, prior);
    };
}

function projectSession(model: string, input: Record<string, unknown>,
    writable: string[], options: RuntimeOptions, notify?: (event: SessionEvent) => void, prior?: Checkpoint) {
    check(/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model) && !("calls" in input), "invalid_project_turn");
    const carried = prior?.input.carriedFrom ? Snapshot.load(prior.approved) : undefined;
    const prepared = prepare(input, writable, options.tools, options.planner, carried);
    if (prior) prepared.snapshot = Snapshot.load(prior.working);
    const { snapshot, context } = prepared;
    let target = prior?.target;
    function confirmTarget(served: string) {
        check(target === undefined || target === served, "deployment_changed");
        target = served;
    }
    const provider = options.provider(confirmTarget, options.tools?.length !== 0);
    const observations = options.taskWindow && input.task
        ? new Observations(snapshot, prior?.input.observations as Evidence | undefined) : undefined;
    const available = codingTools(snapshot, writable, options.reviewFiles?.length ? {
        paths: options.reviewFiles, run: (file, id, stop) => reviewFile(provider, model, id, file, stop)
    } : undefined, observations, options.batches, options.readLines);
    const dispatch = options.tools ? available.select(options.tools) : available;
    const journal = new MemoryJournal("project", () => Date.now(), notify, prior?.events);
    const plan = (messages: typeof context.messages) =>
        planContext(messages, snapshot, prepared.context.automatic, prepared.prompt);
    const agent = new Agent({ provider, journal, project: context.messages,
        projectForRequest: options.planner ? messages => plan([...messages]).messages : undefined,
        projectHistory: options.reuse ? reuseReads : undefined,
        autoCompact: !!options.taskWindow, maxContext: options.taskWindow,
        task: options.taskWindow && input.task ? () => taskMessage(input.task as TaskState,
            review(prepared.original, snapshot).digest, options.taskWindow ?? 8192) : undefined,
        dispatch, experimentalCalls: options.experimentalCalls, maxOutput: options.maxOutput, sleep: ms => hull.sleep(ms) });
    function select(names?: string[]) {
        const active = names ? dispatch.select(names) : dispatch;
        const enabled = active.schemas().map(s => s.name);
        const next = prepared.contextFor(enabled);
        agent.configure(active, next.messages);
        prepared.context = next;
        return enabled;
    }
    return { prepared, agent, journal, select, observations,
        contextPlan: options.planner ? () => plan(prepared.context.messages).summary : undefined, target: () => target,
        enqueue: (kind: "steering" | "follow", text: string) => agent.queue.add(kind, text) };
}
