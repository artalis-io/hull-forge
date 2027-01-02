// SPDX-License-Identifier: AGPL-3.0-or-later
import { externalVerifier } from "../verification/external.ts";
import type { VerificationBackend } from "../verification/backend.ts";
import { planContext } from "./planner.ts";
import { projectFeedback } from "./feedback.ts";
import { reuseReads } from "./reuse.ts";
import { Agent } from "../agent/engine.ts";
import { MemoryJournal } from "../sessions/journal.ts";
import { check, record } from "../protocol/types.ts";
import type { SessionEvent } from "../protocol/types.ts";
import { reviewFile } from "./reviewer.ts";
import { projectTools } from "./registry.ts";
import { Observations } from "./evidence.ts";
import { codingTools } from "./tools.ts";
import { Snapshot } from "./snapshot.ts";
import type { Checkpoint, StartSession } from "./ports.ts";
import type { Provider } from "../protocol/types.ts";
import { review } from "./review.ts";
import { validateInput } from "./checkpoint-input.ts";
import { taskMessage } from "./task.ts";
import { withSelection } from "./inventory.ts";
import { prepare } from "./prepare.ts";
import type { TurnLimits } from "../protocol/limits.ts";
import { repositoryView } from "./repository.ts";
import type { SourceView } from "./snapshot.ts";

export type RuntimeOptions = {
    limits?: TurnLimits
    remainingRequests?: () => number
    onRoundEnd?: (ctx: { round: number, rounds: number, remainingCalls: number, observations: readonly { name: string, content: string, ok: boolean }[] }) => { addRounds: number, addCalls: number } | undefined
    onTurnEnd?: (state: string) => void
    engineering?: boolean
    finalBatch?: boolean
    requireFinalTool?: boolean
    index?: SourceView
    verifier?: VerificationBackend
    provider: (confirm: (id: string) => void, tools: boolean) => Provider
    readLines?: number
    planner?: boolean
    overlay?: { initial?: Snapshot, save(next: Snapshot): void }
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
            grants = { limits: options.limits, verifier: options.verifier, readLines: options.readLines, planner: options.planner, batches: options.batches, reuse: options.reuse, provider: options.provider, taskWindow: options.taskWindow, maxOutput: options.maxOutput, tools: options.tools?.filter(name => allowed.has(name)) };
        }
        return projectSession(model, input, writable, { ...grants, index: options.index }, notify, prior);
    };
}

function validatedTask(input: Record<string, unknown>) {
    validateInput(input);
    return () => {
        check(input.task, "missing_task");
        return input.task;
    };
}

function projectSession(model: string, input: Record<string, unknown>,
    writable: string[], options: RuntimeOptions, notify?: (event: SessionEvent) => void, prior?: Checkpoint) {
    check(/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model) && !("calls" in input), "invalid_project_turn");
    // A transfer starts with no edit transcript. Source and maps must describe the
    // working overlay, while prepare still discovers instructions in the checkout.
    check(!prior || !options.overlay, "ambiguous_overlay");
    const carried = prior?.input.carriedFrom ? Snapshot.load(prior.working) : options.overlay?.initial;
    const prepared = prepare(input, writable, options.tools, options.planner, carried);
    if (options.overlay?.initial) prepared.snapshot = options.overlay.initial.copy();
    if (prior) prepared.snapshot = Snapshot.load(prior.working);
    const { snapshot, context } = prepared;
    if (options.index) check(writable.every(path => prepared.original.get(path)), "indexed_write_requires_new_session");
    const source = repositoryView(snapshot, options.index);
    let target = prior?.target;
    function confirmTarget(served: string) {
        check(target === undefined || target === served, "deployment_changed");
        target = served;
    }
    const provider = options.provider(confirmTarget, options.tools?.length !== 0);
    const taskInput = options.taskWindow && input.task ? validatedTask(input) : undefined;
    const observations = taskInput
        ? new Observations(snapshot, prior?.input.observations) : undefined;
    const available = codingTools(snapshot, writable, options.reviewFiles?.length ? {
        paths: options.reviewFiles, run: (file, id, stop) => reviewFile(provider, model, id, file, stop)
    } : undefined, observations, options.batches, options.readLines, source, options.overlay?.save, !!options.overlay,
        options.finalBatch, options.engineering, prepared.original);
    const dispatch = options.tools ? available.select(options.tools) : available;
    const journal = new MemoryJournal("project", () => Date.now(), notify, prior?.events);
    const plan = (messages: typeof context.messages) =>
        planContext(messages, snapshot, prepared.context.automatic, prepared.prompt);
    const agent = new Agent({ provider, journal, limits: options.limits, project: context.messages,
        remainingRequests: options.remainingRequests, requireFinalTool: options.requireFinalTool,
        onRoundEnd: options.onRoundEnd, onTurnEnd: options.onTurnEnd,
        projectForRequest: messages => {
            const context = options.planner ? plan([...messages]).messages : [...messages];
            const tokens = record(input.context) && typeof input.context.tokens === "number" ? input.context.tokens : 2048;
            return options.engineering ? withSelection(context, source, snapshot, writable, tokens) : context;
        },
        projectHistory: (history, project) => projectFeedback(options.reuse ? reuseReads(history, project) : history),
        autoCompact: !!options.taskWindow, maxContext: options.taskWindow,
        task: taskInput ? () => taskMessage(taskInput(),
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
    return { verifier: options.verifier ?? externalVerifier, prepared, source, agent, journal, select, observations,
        contextPlan: options.planner ? () => plan(prepared.context.messages).summary : undefined, target: () => target,
        enqueue: (kind: "steering" | "follow", text: string) => agent.queue.add(kind, text) };
}
