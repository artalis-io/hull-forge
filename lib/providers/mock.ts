// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Cancellation } from "../protocol/cancel.ts";
import type { Catalog, Frame, Provider, Request, Stream } from "../protocol/types.ts";

export type Script = Frame[] | ((request: Request, stop: Cancellation) => Stream)
export const catalog: Catalog = {
    models: [{ id: "scripted", tools: "yes", context_length: 8192, max_completion_tokens: 512 }],
    limits: {}
};
export class Scripted implements Provider {
    requests: Request[] = [];
    private scripts: Script[];
    private catalog: Catalog;
    constructor(scripts: Script[], models = catalog) {
        this.scripts = scripts;
        this.catalog = models;
    }
    async discover() { return this.catalog; }
    stream(request: Request, stop: Cancellation): Stream {
        const step = this.scripts[this.requests.length];
        this.requests.push(request);
        if (!step) throw new Error("script exhausted");
        return typeof step === "function" ? step(request, stop) : playback(step);
    }
}

export function playback(frames: Frame[], before?: (index: number) => Promise<void>): Stream {
    let i = 0, closed = false;
    return {
        async next() {
            if (before) await before(i);
            return closed ? null : frames[i++] ?? null;
        },
        close() { closed = true; }
    };
}

export function reply(text: string): Frame[] {
    return [{ kind: "delta", text }, { kind: "finish", reason: "stop" }, { kind: "done" }];
}
