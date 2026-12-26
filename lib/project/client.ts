// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, Fault } from "../protocol/types.ts";
import { Stop } from "../protocol/cancel.ts";
import { EventFeed, progress } from "./events.ts";
import type { Progress, Sequenced } from "./events.ts";
import type { StartSession } from "./ports.ts";
import { review } from "./review.ts";
import { citations } from "./citations.ts";

type Session = Pick<ReturnType<StartSession>, "prepared" | "agent" | "journal">;

export async function runTurn({ prepared, agent, journal }: Session, model: string, stop: Stop) {
    const state = await agent.run(prepared.prompt, model, stop);
    const events = journal.history();
    const last = events.at(-1);
    check(state === "completed", last?.type === "state" ? last.code ?? state : state);
    const operations = events.flatMap(e => e.type === "operation" && ["completed", "failed", "denied"].includes(e.phase)
        ? [{ name: e.name, phase: e.phase, reason: e.reason }] : []);
    const reply = events.findLast(e => e.type === "message" && e.message.role === "assistant");
    check(reply?.type === "message", "missing_reply");
    return { ...prepared, answer: agent.toolAnswer ?? reply.message.content, operations };
}

export function proposal(turn: Awaited<ReturnType<typeof runTurn>>) {
    const { original, snapshot, context, answer, operations } = turn;
    const { mapped, automatic, omitted, advertised, estimatedTokens } = context;
    return { answer, operations, mapped, automatic, omitted, advertised, estimatedTokens, ...review(original, snapshot) };
}

type Outcome = { type: "result", result: ReturnType<typeof proposal> } | { type: "error", error: string };
export type ClientEvent = Sequenced<Progress | Outcome>;
export type Command = { type: "cancel" } | { type: "steer" | "follow", text: string };

export function openTurn(start: StartSession, model: string, input: Record<string, unknown>, writable: string[], stop = new Stop()) {
    const feed = new EventFeed<Progress | Outcome>();
    let started = false, active = false;
    const session = start(input, writable, event => {
        const item = progress(event);
        if (item) feed.publish(item);
        else if (event.type === "state") active = false;
    });
    function send(command: Command) {
        check(active && !stop.cancelled, "turn_inactive");
        if (command.type === "cancel") return stop.cancel();
        check((command.type === "steer" || command.type === "follow") &&
            typeof command.text === "string" && command.text.trim(), "invalid_command");
        session.enqueue(command.type === "steer" ? "steering" : "follow", command.text);
    }
    async function run(): Promise<Outcome> {
        check(!started, "turn_started");
        started = active = true;
        let outcome: Outcome;
        try {
            outcome = { type: "result", result: proposal(await runTurn(session, model, stop)) };
        } catch (e) {
            outcome = { type: "error", error: e instanceof Fault ? e.message : "turn_failed" };
        }
        active = false;
        feed.publish(outcome);
        return outcome;
    }
    return { run, send, citations: (text: string) => citations(session.source ?? session.prepared.snapshot, text),
        subscribe: (after: number, receive: (event: ClientEvent) => void) => feed.subscribe(after, receive) };
}
