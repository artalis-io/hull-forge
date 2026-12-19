// SPDX-License-Identifier: AGPL-3.0-or-later
import { Fault, check } from "../protocol/types.ts";
import type { Fact, Message, Provider, Request, State } from "../protocol/types.ts";
import { Stop, waiting } from "../protocol/cancel.ts";
import type { Anchor } from "../context/budget.ts";
import { anchor, budget } from "../context/budget.ts";
import { collect } from "../providers/response.ts";
import { recover } from "../sessions/recovery.ts";
import type { Journal } from "../sessions/journal.ts";
import type { Dispatcher } from "../tools/dispatch.ts";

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

type Ports = {
    maxOutput?: number, maxContext?: number,
    provider: Provider, dispatch: Dispatcher, journal: Journal, sleep: (ms: number) => Promise<void>
}

export class Agent {
    readonly queue = new Queues();
    private ports: Ports;
    private messages: Message[] = [];
    private state: State = "idle";
    private turn = 0;
    private attempt = 0;
    private active = false;
    private measured?: Anchor;
    private seen = new Set<string>();

    constructor(ports: Ports) {
        this.ports = ports;
        const prior = recover(ports.journal.history(), ports.journal.summary);
        check(!prior.uncertain.length, "reconciliation_required");
        check(prior.completed, "incomplete_session");
        this.turn = prior.turn;
        this.seen = prior.seen;
        this.messages = prior.messages;
    }

    get remainingTurns() { return 16 - this.turn; }

    private emit(fact: Fact) { this.ports.journal.append(this.turn, this.attempt, fact); }
    private move(state: State, code?: string) {
        check(state === "failed" || state === "cancelling" || edges[this.state].includes(state), "invalid_transition");
        this.state = state;
        this.emit({ type: "state", state, code });
    }
    private append(message: Message) {
        this.emit({ type: "message", message });
        this.messages.push(message);
    }

    private async response(request: Request, estimatedInput: number, stop: Stop, remaining: number) {
        const { provider, sleep } = this.ports;
        for (let retry = 0; ; retry++) {
            stop.check();
            this.attempt++;
            this.move("streaming");
            this.emit({ type: "request", model: request.model, maxTokens: request.maxTokens, estimatedInput });
            stop.check();
            const stream = provider.stream(JSON.parse(JSON.stringify(request)), stop);
            const response = await collect(stream, stop, e => this.emit(e), remaining, request.maxTokens);
            stop.check();
            if ("message" in response) {
                this.measured = anchor(request.model, this.messages.length + 1, request.tools, response.usage);
                return response.message;
            }
            const { failure, partial } = response;
            this.emit({ type: "provider", failure });
            const delay = Math.max(1000 * 2 ** retry, failure.retryAfterMs ?? 0);
            const safe = failure.category === "transport" || failure.category === "admission";
            if (!safe || partial || !failure.retryable || retry >= 2 || delay > 60000)
                throw new Fault(failure.code);
            this.move("backoff");
            stop.check();
            await waiting(stop, sleep(delay));
        }
    }

    async run(user: string, modelId: string, stop = new Stop()): Promise<State> {
        check(!this.active && (this.state === "idle" || this.state === "completed"), "session_closed");
        check(this.remainingTurns > 0 && user.length > 0 && user.length <= 8192, "turn_limit");
        this.active = true;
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
            const tools = model.tools === "yes" ? dispatch.schemas() : [];
            let remaining = 8;
            for (let round = 0; ; round++) {
                stop.check();
                check(round < 12, "round_limit");
                for (const text of this.queue.drain("steering")) this.append({ role: "user", content: text });
                const b = budget(model, catalog.limits, this.messages, tools, this.ports.maxOutput ?? 512, this.measured);
                check(b.estimatedInput + b.maxTokens <= (this.ports.maxContext ?? Infinity), "context_exhausted");
                const reply = await this.response({ model: model.id, tools, messages: this.messages,
                    maxTokens: b.maxTokens }, b.estimatedInput, stop, remaining);
                check(!reply.calls.length || tools.length, "tools_disabled");
                for (const call of reply.calls) {
                    check(!this.seen.has(call.id), "repeated_call");
                    this.seen.add(call.id);
                }
                this.append(reply);
                let stopping = true;
                if (reply.calls.length) {
                    remaining -= reply.calls.length;
                    this.move("dispatching");
                    const prefix = journal.sessionId + "/" + this.turn + "/" + this.attempt;
                    const observations = await dispatch.dispatch({ sessionId: journal.sessionId, stop,
                        emit: e => this.emit(e) }, reply.calls, prefix);
                    for (const observation of observations) this.append(observation.result);
                    stopping = observations.every(o => o.terminate);
                }
                stop.check();
                if (stopping) {
                    const queued = this.queue.drain("steering");
                    if (!queued.length) queued.push(...this.queue.drain("follow"));
                    if (!queued.length) {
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
        } finally { this.active = false; }
        return this.state;
    }
}
