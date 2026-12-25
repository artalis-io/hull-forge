// SPDX-License-Identifier: AGPL-3.0-or-later
import { validateInput } from "./checkpoint-input.ts";
import { sessionTurns, promptCharacters } from "../protocol/limits.ts";
import { budgetBoundary } from "../sessions/recovery.ts";
import { check } from "../protocol/types.ts";
import type { State } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import type { Checkpoint, SessionStore, StartSession } from "./ports.ts";
import { Changes } from "./changes.ts";
import { review } from "./review.ts";
import { inspect } from "./inspection.ts";
import { citations, currentCitations } from "./citations.ts";
import type { Citations } from "../protocol/citations.ts";
import type { Session, SessionResult, SessionLifecycle } from "./session-api.ts";
export type { Session, SessionResult } from "./session-api.ts";
import { expandPrompt } from "../resources/prompts.ts";
import { progress } from "./events.ts";
import type { Progress } from "./events.ts";
import { updateTask } from "./task.ts";
import type { TaskState } from "./task.ts";
import type { CheckCommand } from "../verification/backend.ts";

export type Operation = { name: string, phase: "completed" | "failed" | "denied", items?: number, reason?: string };
export type Notice =
    | { kind: "operation", operation: Operation }
    | { kind: "answer", content: string }
    | { kind: "citations", report: Citations }
    | { kind: "failure", code: string }
    | { kind: "refused", code: "turn_limit" | "prompt_too_long", limit: number }
    | { kind: "suspended", id: string, reason?: string }
    | { kind: "pending", files: number }
    | { kind: "reassess" };

export type SessionOptions = {
    timeoutMs?: number
    tasks?: boolean
    seed?: Checkpoint
    continuation?: string | ((saved: Checkpoint) => string)
    selected?(id: string): void
    operation?(value: Operation): void
};
export type Drive = (run: (observe: (event: Progress) => void) => Promise<State>,
    enqueue: (kind: "steering" | "follow", text: string) => void, stop: Stop) => Promise<State>;

export type SessionRequest = {
    start: StartSession
    model: string
    input: Record<string, unknown>
    writable: string[]
    stop: Stop
    options: SessionOptions
    store?: SessionStore
    resume?: boolean
    switched?: boolean
};

export type SessionObserver = {
    notify?(notice: Notice): void
    drive?: Drive
};

export function openSession(request: SessionRequest, observer: SessionObserver = {}): Session {
    const { start, model, writable, stop, options, store, resume, switched } = request;
    const { notify: emit = () => {}, drive } = observer;
    let begun = false;
    const prior = resume ? store?.read() : options.seed;
    if (store) options.selected?.(store.id);
    const source = prior?.input ?? request.input;
    validateInput(source);
    const input = source;
    if (!resume) store?.ensureNew();
    let observe: ((event: Progress) => void) | undefined;
    let answer = "", error: string | undefined;
    let checked: Citations | undefined;
    let failed = false, active = false;
    const runtime = start(input, writable, event => {
        if (observe) {
            const item = progress(event);
            if (item) observe(item);
        }
        if (event.type === "operation" && (event.phase === "completed" || event.phase === "denied" || event.phase === "failed")) {
            const operation: Operation = { name: event.name, phase: event.phase, items: event.items, reason: event.reason };
            options.operation?.({ ...operation });
            emit({ kind: "operation", operation });
        }
        if (event.type === "message" && event.message.role === "assistant") {
            answer = event.message.content;
            if (answer) emit({ kind: "answer", content: answer });
        }
        if (event.type === "state" && event.state === "failed") {
            error = event.code ?? "turn_failed";
            emit({ kind: "failure", code: error });
        }
    }, prior, switched);
    const { verifier, prepared, agent, journal, target, select, enqueue, observations, contextPlan } = runtime;
    const { original, snapshot, catalog } = prepared;
    const changes = new Changes(original, snapshot, prior);
    let external = prior?.input.external;
    let notice = prior?.notice ?? "";
    let suspended = prior?.events.findLast(e => e.type === "state")?.suspended === true;
    function save(events = journal.history()) {
        if (!store) return;
        try {
            store.save({ input: { files: input.files, prompt: input.prompt, context: input.context,
                carriedFrom: input.carriedFrom, external, task: options.tasks ? input.task : undefined,
                observations: observations?.save() },
                target: target()!, events, ...changes.serialize(), notice });
        } catch (e) {
            failed = true;
            throw e;
        }
    }
    const defaults = select();
    let enabled = defaults;
    let notices = observations?.summary().reassessments ?? 0;
    function idle() { check(begun && !active && !failed && !stop.cancelled, "session_closed"); }
    async function bounded<T>(run: () => Promise<T>) {
        idle();
        active = true;
        let running = true;
        void hull.sleep(options.timeoutMs ?? 180000).then(() => { if (running) stop.cancel(); });
        try { return await run(); }
        finally { active = running = false; observe = undefined; }
    }
    async function turn(prompt: string) {
        idle();
        checked = undefined;
        const limit = promptCharacters - notice.length;
        if (!agent.remainingTurns || prompt.length > limit) {
            const code = agent.remainingTurns ? "prompt_too_long" : "turn_limit";
            answer = "";
            error = code;
            emit({ kind: "refused", code, limit: agent.remainingTurns ? limit : sessionTurns });
            return;
        }
        // A refused input did not start a turn. A new accepted input supersedes it.
        error = undefined;
        answer = "";
        const before = changes.begin();
        const state = await bounded(async () => {
            if (!drive) return agent.run(notice + prompt, model, stop);
            // The UI can attach a progress listener and steer the turn. Only
            // the agent promise determines completion, including cancellation.
            let attempt: Promise<State> | undefined;
            await drive(listener => {
                check(!attempt && active, "turn_already_started");
                observe = listener;
                attempt = agent.run(notice + prompt, model, stop);
                return attempt;
            }, enqueue, stop);
            check(attempt, "turn_not_started");
            return attempt;
        });
        notice = "";
        suspended = false;
        if (state !== "completed") {
            failed = true;
            if (state === "failed" && !stop.cancelled && options.tasks && store && target()) {
                const events = journal.history();
                const end = events.at(-1);
                if (end?.type === "state" && budgetBoundary(events)) {
                    changes.complete(before);
                    end.suspended = true;
                    notice = "Prior attempt exhausted its budget. Check the current overlay before continuing.\n";
                    save(events);
                    suspended = true;
                    emit({ kind: "suspended", id: store.id, reason: end.code });
                }
            }
        } else {
            if (enabled !== defaults) { select(); enabled = defaults; }
            const pending = changes.complete(before);
            save();
            answer = agent.toolAnswer ?? answer;
            checked = citations(runtime.source ?? snapshot, answer);
            if (checked) emit({ kind: "citations", report: currentCitations(runtime.source ?? snapshot, checked) });
            if (pending) emit({ kind: "pending", files: pending });
        }
        const summary = observations?.summary();
        if (summary && summary.reassessments > notices) {
            notices = summary.reassessments;
            emit({ kind: "reassess" });
        }
    }
    function task() {
        check(options.tasks && input.task, "missing_task");
        return input.task;
    }
    function scope() {
        return { session: store?.id ?? "", baseline: task().baseline, overlay: changes.result().digest };
    }
    function verification() {
        return { status: verifier.status(external, scope(), !!changes.pendingTurns), ...external };
    }
    function result(): SessionResult {
        check(!active, "turn_active");
        const rc = stop.cancelled ? 130 : failed || error ? 1 : 0;
        const pending = changes.pendingTurns;
        const taskOutcome = rc === 130 ? "cancelled" : suspended ? "suspended_budget" :
            rc ? "failed" : pending ? "awaiting_approval" : "unverified";
        return { answer, citations: checked && currentCitations(runtime.source ?? snapshot, checked),
            error, taskOutcome, progress: observations?.summary(), suspended, rc, result: changes.result(),
            proposal: review(original, snapshot), pending };
    }
    return {
        async begin() {
            check(!begun, "already_started");
            begun = true;
            if (!prior) await turn(prepared.prompt);
            else if (options.continuation && !switched)
                await turn(typeof options.continuation === "string" ? options.continuation : options.continuation(prior));
        },
        get closed() { return failed || stop.cancelled; },
        result,
        turns: {
            get turnsLeft() { return agent.remainingTurns; },
            get suspended() { return suspended; },
            submit: turn,
            tools(names?: string[] | null) {
                idle();
                if (names !== undefined) enabled = names === null ? select() : select(names);
                return { enabled: enabled.slice(), defaults: defaults.slice() };
            },
            async compact() {
                const compacted = await bounded(() => agent.compact(model, stop));
                if (compacted) save();
                return compacted;
            },
        },
        workspace: {
            get context() { return prepared.context; },
            catalog, contextPlan,
            inspect: (query, value) => inspect(runtime.source ?? snapshot, query, value),
            expand: (text: string) => expandPrompt(original, text, catalog),
        },
        changes: {
            get pendingTurns() { return changes.pendingTurns; },
            approvedPatch() {
                idle();
                const approved = changes.result();
                check(!changes.pendingTurns && !changes.preview().patch.length && approved.patch.length, "approval_required");
                return approved;
            },
            preview: () => changes.preview().patch,
            review() { idle(); return changes.inspect(); },
            approve() {
                idle();
                const diff = changes.approve(writable);
                if (diff.status === "approved") save();
                return diff;
            },
            decide(path, action) {
                idle();
                const decision = changes.decide(path, action, writable);
                if (decision.status === "rejected") notice = "An operator rejected a file. Reread the overlay before editing.\n";
                if (decision.status === "approved" || decision.status === "rejected") save();
                return decision;
            },
            rollback(mode: "undo" | "reject") {
                idle();
                const count = changes.rollback(mode);
                if (count !== undefined) {
                    notice = "The operator rolled back snapshot edits. Read current files before relying on earlier results.\n";
                    save();
                }
                return count;
            },
        },
        tasks: {
            read: (): TaskState => JSON.parse(JSON.stringify(task())),
            update(field: string, value: string) {
                idle();
                const t = task();
                input.task = updateTask(t, field, value, review(original, snapshot).digest);
                if (field === "resolve") observations?.resolve(t.obligations[Number(value) - 1]);
                save();
            },
        },
        checks: {
            read: (): ReturnType<typeof verification> => JSON.parse(JSON.stringify(verification())),
            verify(command: CheckCommand) {
                idle();
                external = verifier.apply(external, scope(), !!changes.pendingTurns, command);
                save();
            },
            repair(operation: string) {
                idle();
                check(store && agent.remainingTurns && writable.length, "saved_turn_and_write_grant_required");
                const handoff = verifier.repair(external, scope(), !!changes.pendingTurns, operation);
                external = handoff.saved;
                save();
                return turn(handoff.prompt);
            }
        }
    };
}

export async function headlessSession(request: SessionRequest) {
    const session: SessionLifecycle = openSession(request);
    await session.begin();
    return session.result();
}
