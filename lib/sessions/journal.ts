// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Fact, SessionEvent } from "../protocol/types.ts";

export interface Journal {
    readonly sessionId: string
    append(turn: number, attempt: number, fact: Fact): void
    history(): SessionEvent[]
    readonly summary?: { covered: number, text: string }
}

export class MemoryJournal implements Journal {
    readonly sessionId: string;
    private events: SessionEvent[] = [];
    private now: () => number;
    private notify: (e: SessionEvent) => void;

    constructor(id: string, now: () => number, notify: (event: SessionEvent) => void = () => {},
        prior: SessionEvent[] = []) {
        this.events = JSON.parse(JSON.stringify(prior));
        this.sessionId = id;
        this.now = now;
        this.notify = notify;
    }
    append(turn: number, attempt: number, fact: Fact) {
        const event: SessionEvent = { ...fact, version: 1, sessionId: this.sessionId,
            turn, attempt, sequence: this.events.length + 1, at: this.now() };
        const encoded = JSON.stringify(event);
        this.events.push(JSON.parse(encoded));
        try { this.notify(JSON.parse(encoded)); } catch { /* Observers cannot change committed facts. */ }
    }
    history(): SessionEvent[] { return JSON.parse(JSON.stringify(this.events)); }
}
