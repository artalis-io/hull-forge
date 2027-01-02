// SPDX-License-Identifier: AGPL-3.0-or-later
import { sessionTurns, promptCharacters } from "../protocol/limits.ts";
import type { TurnLimits } from "../protocol/limits.ts";
import { Fault, check } from "../protocol/types.ts";
import type { Compaction, Fact, KeyLimits, Message, Model, Provider, Request, Schema, State } from "../protocol/types.ts";
import { Stop, waiting } from "../protocol/cancel.ts";
import type { Anchor } from "../context/budget.ts";
import { cutPoint, summarize, summaryMessage } from "../context/compact.ts";
import { anchor, budget, capacity, estimate } from "../context/budget.ts";
import { collect } from "../providers/response.ts";
import { recover } from "../sessions/recovery.ts";
import type { Journal } from "../sessions/journal.ts";
import type { Dispatch } from "../tools/dispatcher.ts";

const edges: Record<State, State[]> = {
    idle: ["preparing"], preparing: ["streaming"], streaming: ["backoff", "dispatching", "preparing", "completed"],
    backoff: ["streaming"], dispatching: ["preparing", "completed"],
    cancelling: ["cancelled"], cancelled: [], failed: [], completed: ["preparing"]
};

export class Queues {
    private steering: string[] = [];
    private follow: string[] = [];
    get pending() { return this.steering.length + this.follow.length; }
    add(kind: "steering" | "follow", text: string) {
        check(this.pending < 16 && text.length > 0 && text.length <= 8192, "queue_limit");
        this[kind].push(text);
    }
    drain(kind: "steering" | "follow", all = false) {
        return this[kind].splice(0, all ? this[kind].length : 1);
    }
}

type RoundObservation = { name: string, content: string, ok: boolean };
type Ports = {
    limits?: TurnLimits,
    requireFinalTool?: boolean,
    remainingRequests?: () => number,
    onRoundEnd?: (ctx: { round: number, rounds: number, remainingCalls: number, observations: readonly RoundObservation[] }) => { addRounds: number, addCalls: number } | undefined,
    onTurnEnd?: (state: State) => void,
    projectForRequest?: (project: readonly Message[]) => Message[],
    projectHistory?: (history: Message[], project: readonly Message[]) => Message[],
    experimentalCalls?: 8 | 16 | 32,
    maxOutput?: number, maxContext?: number, autoCompact?: boolean, maxRetries?: number,
    provider: Provider, dispatch: Dispatch, project?: Message[], task?: () => Message,
    journal: Journal, sleep: (ms: number) => Promise<void>
}

export class Agent {
    readonly queue = new Queues();
    private ports: Ports;
    private project: Message[];
    private messages: Message[] = [];
    private state: State = "idle";
    private turn = 0;
    private messageCount = 0;
    private summarized = false;
    private attempt = 0;
    private active = false;
    private terminalAnswer?: string;
    get toolAnswer() { return this.terminalAnswer; }
    private measured?: Anchor;
    private seen = new Set<string>();

    constructor(ports: Ports) {
        this.ports = ports;
        this.project = JSON.parse(JSON.stringify(ports.project ?? []));
        const prior = recover(ports.journal.history(), ports.journal.summary);
        check(!prior.uncertain.length, "reconciliation_required");
        check(prior.completed || prior.suspended, "incomplete_session");
        this.turn = prior.turn;
        this.messageCount = prior.count;
        this.summarized = prior.through > 0;
        this.seen = prior.seen;
        this.messages = prior.messages;
    }

    // Dispatch and project context change together, never partway through a tool round.
    configure(dispatch: Dispatch, project: Message[]) {
        check(!this.active && (this.state === "idle" || this.state === "completed"), "session_closed");
        const encoded = JSON.stringify(project);
        if (encoded !== JSON.stringify(this.project)) this.measured = undefined;
        this.project = JSON.parse(encoded);
        this.ports = { ...this.ports, dispatch };
    }

    private taskContent?: string;
    private prompt(history: Message[]) {
        const project = this.ports.projectForRequest?.(this.project) ?? this.project;
        history = this.ports.projectHistory?.(history, project) ?? history;
        const task = this.ports.task?.();
        if (!task) return [...project, ...history];
        if (task.content !== this.taskContent) this.measured = undefined;
        this.taskContent = task.content;
        return [...project, task, ...history];
    }

    get remainingTurns() { return sessionTurns - this.turn; }

    private emit(fact: Fact) { this.ports.journal.append(this.turn, this.attempt, fact); }
    private move(state: State, code?: string) {
        check(state === "failed" || state === "cancelling" || edges[this.state].includes(state), "invalid_transition");
        this.state = state;
        this.emit({ type: "state", state, code });
    }
    private append(message: Message) {
        this.emit({ type: "message", message });
        this.messages.push(message);
        this.messageCount++;
    }

    private outputLimit(model: Model, key: KeyLimits) {
        const requested = this.ports.maxOutput ?? 512;
        if (!this.ports.limits?.autoOutput) return requested;
        const { window } = capacity(model, key, requested, this.ports.maxContext);
        return Math.min(requested, Math.max(1, Math.floor(window / 4)));
    }

    private async reduce(model: Model, limits: KeyLimits, tools: Schema[], stop: Stop, reason: Compaction["reason"]) {
        const { maxContext, provider } = this.ports;
        const maxOutput = this.outputLimit(model, limits);
        const { input, window } = capacity(model, limits, maxOutput, maxContext);
        check(input > 0, "context_exhausted");
        const reserve = Math.min(16384, Math.floor(window / 5));
        const before = estimate(model, this.prompt(this.messages), tools, this.measured);
        if (reason === "threshold" && before <= Math.min(input, window - reserve)) return false;
        const target = reason === "overflow" ? 1 : Math.min(20000, Math.floor(input / 3));
        let cut = cutPoint(this.messages, target, reason === "manual");
        const minimum = this.summarized ? 2 : 1;
        if (reason === "threshold" && (cut < minimum ||
            estimate(model, this.prompt(this.messages.slice(cut)), tools) >= input)) {
            cut = cutPoint(this.messages, 1, false);
        }
        if (cut < minimum && reason === "manual") cut = this.messages.length;
        if (cut < minimum) return false;
        const tail = this.messages.slice(cut);
        const output = Math.min(1024, maxOutput, Math.max(1, Math.floor(reserve * 0.8)));
        const fact = await summarize(provider, model, limits, this.messages.slice(0, cut), reason,
            this.messageCount - tail.length, output, maxContext, stop);
        stop.check();
        const next = [summaryMessage(fact.summary), ...tail];
        if (reason !== "manual") {
            const after = estimate(model, this.prompt(next), tools);
            check(after <= input && after < before, "compaction_insufficient");
        }
        this.emit(fact);
        this.messages = next;
        this.summarized = true;
        this.measured = undefined;
        return true;
    }

    async compact(modelId: string, stop = new Stop()) {
        check(!this.active && (this.state === "idle" || this.state === "completed"), "session_closed");
        if (this.messages.length <= (this.summarized ? 1 : 0)) return false;
        this.active = true;
        try {
            stop.check();
            const catalog = await waiting(stop, this.ports.provider.discover(stop, modelId));
            const model = catalog.models.find(m => m.id === modelId);
            check(model, "model_unavailable");
            return await this.reduce(model, catalog.limits, [], stop, "manual");
        } finally { this.active = false; }
    }

    private requestsLeft() { return this.ports.remainingRequests?.() ?? Infinity; }

    private async response(prepare: () => { request: Request, estimatedInput: number, remaining: number }, stop: Stop) {
        const { provider, sleep } = this.ports;
        for (let retry = 0; ; retry++) {
            stop.check();
            const { request, estimatedInput, remaining } = prepare();
            this.attempt++;
            this.move("streaming");
            this.emit({ type: "request", model: request.model, maxTokens: request.maxTokens, estimatedInput });
            stop.check();
            const stream = provider.stream(JSON.parse(JSON.stringify(request)), stop);
            const response = await collect(stream, stop, e => this.emit(e), remaining, request.maxTokens, !!this.ports.limits);
            stop.check();
            if ("message" in response) {
                if (request.requireTool) check(response.message.calls.length === 1, "terminal_call_failed");
                this.measured = anchor(request.model, request.messages.length + 1, request.tools, response.usage);
                return response.message;
            }
            const { failure, partial } = response;
            this.emit({ type: "provider", failure });
            if (!partial && failure.category === "admission" && failure.code === "prompt_too_long" &&
                (failure.status === 400 || failure.status === 413) && this.ports.autoCompact) return undefined;
            const delay = Math.max(1000 * 2 ** retry, failure.retryAfterMs ?? 0);
            const safe = failure.category === "transport" || failure.category === "admission";
            if (!safe || partial || !failure.retryable || retry >= (this.ports.maxRetries ?? 2) || delay > 60000 ||
                this.requestsLeft() <= 0)
                throw new Fault(failure.code);
            this.move("backoff");
            stop.check();
            await waiting(stop, sleep(delay));
        }
    }

    async run(user: string, modelId: string, stop = new Stop()): Promise<State> {
        check(!this.active && (this.state === "idle" || this.state === "completed"), "session_closed");
        check(this.remainingTurns > 0 && user.length > 0 && user.length <= promptCharacters, "turn_limit");
        this.active = true;
        this.terminalAnswer = undefined;
        this.turn++;
        this.attempt = 0;
        const { provider, journal, dispatch } = this.ports;
        try {
            this.move("preparing");
            stop.check();
            this.append({ role: "user", content: user });
            const catalog = await waiting(stop, provider.discover(stop, modelId));
            const model = catalog.models.find(m => m.id === modelId);
            check(model, "model_unavailable");
            const available = model.tools === "yes" ? dispatch.schemas() : [];
            const limits = this.ports.limits;
            const force = this.ports.requireFinalTool;
            const terminal = limits && available.length ? dispatch.finalOnly?.(force) : undefined;
            check(!force || (model.requiredSingleTool && terminal?.schemas().length === 1), "required_tool_unavailable");
            let rounds = limits?.rounds ?? (this.ports.experimentalCalls ? 33 : 12);
            let remaining: number = limits?.calls ?? this.ports.experimentalCalls ?? 8, recovered = false;
            for (let round = 0; ; round++) {
                stop.check();
                check(round < rounds, "round_limit");
                let final = !!limits && (remaining === 0 || round === rounds - 1);
                const finalTools = remaining ? terminal?.schemas() ?? [] : [];
                for (const text of this.queue.drain("steering")) this.append({ role: "user", content: text });
                if (this.ports.autoCompact && this.requestsLeft() > 1)
                    await this.reduce(model, catalog.limits, final ? finalTools : available, stop, "threshold");
                // Discovery, compaction and safe retries can all spend a request outside a task round.
                const request = () => this.response(() => {
                    const left = this.requestsLeft();
                    check(left > 0, "request_budget_exhausted");
                    if (left === 1) final = true;
                    let tools = final ? finalTools : available;
                    const messages = this.prompt(this.messages);
                    const output = this.outputLimit(model, catalog.limits);
                    if (final && tools.length) {
                        messages.push({ role: "user", content: force ?
                            "Final request. Use the available tool once without prose. If incomplete, submit no edits with complete=false and explain why." :
                            "Final request. Submit one complete change for review using the available tool without prose, or answer in text stating incomplete work and unverified claims." });
                        // Never displace an otherwise affordable text answer with a tool schema.
                        if (estimate(model, messages, tools, this.measured) >
                            capacity(model, catalog.limits, output, this.ports.maxContext).input) {
                            messages.pop();
                            tools = [];
                        }
                    }
                    if (final && !tools.length) messages.push({ role: "user", content:
                        "Tool budget reached. Answer from existing evidence now. State incomplete work and unverified claims. Do not request tools." });
                    const b = budget(model, catalog.limits, messages, tools, output,
                        this.measured, this.ports.maxContext);
                    return { request: { model: model.id, tools, messages, maxTokens: b.maxTokens,
                        ...(force && final && tools.length === 1 ? { requireTool: true as const } : {}) },
                        estimatedInput: b.estimatedInput, remaining: final ? Math.min(1, tools.length) : remaining };
                }, stop);
                let reply;
                try {
                    reply = await request();
                    if (!reply && !recovered && this.requestsLeft() > 1) {
                        recovered = true;
                        this.move("preparing");
                        if (await this.reduce(model, catalog.limits, final ? finalTools : available, stop, "overflow")) reply = await request();
                    }
                } catch (e) {
                    // A batch larger than the remaining allowance was never dispatched.
                    if (!limits || final || !(e instanceof Fault) || e.message !== "call_limit") throw e;
                    remaining = 0;
                    this.move("preparing");
                    continue;
                }
                check(reply, "prompt_too_long");
                if (final) {
                    this.measured = undefined;
                    check(reply.calls.length || reply.content.trim().length > 0, "call_limit");
                }
                const active = final ? terminal : dispatch;
                check(!reply.calls.length || (active && available.length), "tools_disabled");
                for (const call of reply.calls) {
                    check(!this.seen.has(call.id), "repeated_call");
                    this.seen.add(call.id);
                }
                this.append(reply);
                let stopping = true, answer: string | undefined;
                if (reply.calls.length) {
                    remaining -= reply.calls.length;
                    this.move("dispatching");
                    const prefix = journal.sessionId + "/" + this.turn + "/" + this.attempt;
                    const observations = await active!.dispatch({ hasProse: !!reply.content.trim(), sessionId: journal.sessionId, turn: this.turn, stop,
                        emit: e => this.emit(e) }, reply.calls, prefix);
                    for (const observation of observations) this.append(observation.result);
                    stopping = observations.every(o => o.terminate);
                    if (observations.length === 1) answer = observations[0].answer;
                    if (final) check(stopping && answer !== undefined, "terminal_call_failed");
                    if (!stopping && !final && this.ports.onRoundEnd) {
                        const grant = this.ports.onRoundEnd({
                            round, rounds, remainingCalls: remaining,
                            observations: observations.map((o, i) => ({
                                name: reply.calls[i].name,
                                content: o.result.content,
                                ok: !o.result.error
                            }))
                        });
                        if (grant) {
                            if (grant.addRounds > 0) rounds += grant.addRounds;
                            if (grant.addCalls > 0) remaining += grant.addCalls;
                        }
                    }
                }
                stop.check();
                if (stopping) {
                    const queued = this.queue.drain("steering");
                    if (!queued.length) queued.push(...this.queue.drain("follow"));
                    if (!queued.length) {
                        this.terminalAnswer = answer;
                        this.move("completed");
                        break;
                    }
                    for (const text of queued) this.append({ role: "user", content: text });
                }
                this.move("preparing");
            }
        } catch (e) {
            if (stop.cancelled) {
                this.move("cancelling");
                this.move("cancelled");
            } else this.move("failed", e instanceof Fault ? e.message : "adapter_failed");
        } finally {
            this.active = false;
            this.ports.onTurnEnd?.(this.state);
        }
        return this.state;
    }
}
