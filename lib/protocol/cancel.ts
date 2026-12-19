// SPDX-License-Identifier: AGPL-3.0-or-later
import { Fault } from "./types.ts";

export interface Cancellation {
    readonly cancelled: boolean
    check(): void
    subscribe(cleanup: () => void): () => void
}

export class Stop implements Cancellation {
    private stopped = false;
    private listeners = new Set<() => void>();
    get cancelled() { return this.stopped; }
    check() { if (this.stopped) throw new Fault("cancelled"); }
    subscribe(fn: () => void) {
        if (this.stopped) fn();
        else this.listeners.add(fn);
        return () => { this.listeners.delete(fn); };
    }
    cancel() {
        this.stopped = true;
        for (const fn of this.listeners) {
            try { fn(); } catch { /* Continue notifying the remaining handles. */ }
        }
        this.listeners.clear();
    }
}

// Detach stalled waits even when the adapter cannot immediately stop its underlying I/O.
export async function waiting<T>(stop: Cancellation, work: Promise<T>): Promise<T> {
    let dispose = () => {};
    const cancelled = new Promise<never>((_, reject) => {
        dispose = stop.subscribe(() => reject(new Fault("cancelled")));
    });
    try {
        const result = await Promise.race([work, cancelled]);
        stop.check();
        return result;
    } finally { dispose(); }
}
