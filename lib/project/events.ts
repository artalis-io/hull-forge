// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { SessionEvent, Phase, State } from "../protocol/types.ts";

export type Progress =
    | { type: "state", state: State, attempt: number }
    | { type: "text", delta: string, attempt: number }
    | { type: "operation", id: string, name: string, phase: Phase }

// Project only public progress. Prompts, tool inputs, results and provider
// metadata stay in the journal. Completion belongs to the client result.
export function progress(event: SessionEvent): Progress | undefined {
    const { type, attempt } = event;
    if (type === "text") return { type, attempt, delta: event.delta };
    if (type === "operation") return { type, id: event.operationId, name: event.name, phase: event.phase };
    if (type === "state" && !["completed", "failed", "cancelled"].includes(event.state))
        return { type, attempt, state: event.state };
}

export type Sequenced<T> = T & { version: 1, sequence: number }

// One bounded replay window per turn. Encoded copies isolate subscribers.
export class EventFeed<T> {
    private listeners = new Set<(encoded: string) => void>();
    private history: string[] = [];
    private sequence = 0;

    get latest(): number { return this.sequence; }

    snapshotCount(): number { return this.history.length; }

    publish(value: T) {
        const encoded = JSON.stringify({ ...value, version: 1, sequence: ++this.sequence });
        this.history.push(encoded);
        if (this.history.length > 256) this.history.shift();
        for (const listener of Array.from(this.listeners)) listener(encoded);
    }

    subscribe(after: number, receive: (event: Sequenced<T>) => void) {
        check(Number.isSafeInteger(after) && after >= 0 && after <= this.sequence, "invalid_cursor");
        const first = this.sequence - this.history.length;
        check(after >= first, "cursor_expired");
        check(this.listeners.size < 8, "subscriber_limit");
        const detach = () => { this.listeners.delete(deliver); };
        const deliver = (encoded: string) => {
            if (!this.listeners.has(deliver)) return;
            try { receive(JSON.parse(encoded)); } catch { detach(); }
        };
        this.listeners.add(deliver);
        for (const encoded of this.history.slice(after - first)) deliver(encoded);
        return detach;
    }
}
