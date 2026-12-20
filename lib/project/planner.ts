// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Message } from "../protocol/types.ts";
import type { Snapshot } from "./snapshot.ts";

// Only shrink automatic source messages. Keep explicit selections and instructions intact.
// The original projection remains authoritative for what may be included.
export function planContext(messages: readonly Message[], snapshot: Snapshot, automatic: readonly string[], prompt: string) {
    const names = new Set(prompt.match(/[A-Za-z_$][\w$]{3,}/g) ?? []);
    const excerpts: string[] = [], invalidated: string[] = [];
    const projected: Message[] = [];
    for (const message of messages) {
        if (message.role === "user" && message.content.startsWith('{"symbolMap":') && snapshot.changes().length) {
            invalidated.push("symbolMap");
            continue;
        }
        if (message.role !== "user" || !message.content.startsWith('{"guidance":false,')) {
            projected.push(message);
            continue;
        }
        const { path, revision, content } = JSON.parse(message.content);
        if (snapshot.get(path)?.revision !== revision) {
            invalidated.push(path);
            continue;
        }
        if (automatic.includes(path) && content.length > 1024) {
            const lines: string[] = content.split("\n");
            let best = -1, score = 0;
            for (let i = 0; i < lines.length; i++) {
                const terms = new Set(lines[i].match(/[A-Za-z_$][\w$]{3,}/g) ?? []);
                const hits = Array.from(terms).filter(term => names.has(term)).length;
                if (hits > score) { best = i; score = hits; }
            }
            if (best >= 0) {
                const start = Math.max(0, best - 5);
                const excerpt = JSON.stringify({ sourceExcerpt: path, revision, firstLine: start + 1,
                    totalLines: lines.length, lines: lines.slice(start, best + 6) });
                if (JSON.stringify(excerpt).length < JSON.stringify(message.content).length) {
                    excerpts.push(path);
                    projected.push({ role: "user", content: excerpt });
                    continue;
                }
            }
        }
        projected.push(message);
    }
    const estimate = (items: readonly Message[]) => Math.ceil(JSON.stringify(items).length / 4);
    return { messages: projected, summary: { excerpts, invalidated, originalEstimate: estimate(messages),
        projectedEstimate: estimate(projected) } };
}
