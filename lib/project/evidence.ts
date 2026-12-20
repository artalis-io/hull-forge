// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import type { Snapshot } from "./snapshot.ts";
import { bytes } from "./snapshot.ts";
import type { Plan } from "./registry.ts";
import type { Outcome } from "../tools/contracts.ts";
import { maxBytes } from "../tools/contracts.ts";

function hash(text: string) { return encoding.hex.encode(crypto.sha256(text)); }
type Entry = { path: string, version: string, key: string, digest: string }
type Counters = { observations: number, repeated: number, cacheHits: number, changes: number,
    resolved: number, repeatsInRow: number, reassessments: number }
type Fact = { kind: "observation" | "changed" | "resolved" | "reassess", digest?: string }
export type Evidence = { facts: Fact[], entries: Entry[], blobs: Record<string, string>, seen: string[], counters: Counters }
const empty = () => ({ observations: 0, repeated: 0, cacheHits: 0, changes: 0, resolved: 0,
    repeatsInRow: 0, reassessments: 0 });

// Session-local only. Retained blobs stay in the private checkpoint, never in task messages.
export class Observations {
    private snapshot: Snapshot;
    private entries: Entry[] = [];
    private blobs = new Map<string, string>();
    private seen = new Set<string>();
    private facts: Fact[] = [];
    private counts = empty();
    private append(kind: Fact["kind"], digest?: string) {
        this.facts.push({ kind, digest });
        if (this.facts.length > 512) this.facts.shift();
    }
    constructor(snapshot: Snapshot, saved?: Evidence) {
        this.snapshot = snapshot;
        if (saved) {
            this.counts = { ...saved.counters };
            this.facts = saved.facts.slice(-512);
            this.seen = new Set(saved.seen.slice(-512));
            for (const entry of saved.entries.slice(-32)) {
                const text = saved.blobs[entry.digest];
                if (typeof text !== "string" || bytes(text) > maxBytes || hash(text) !== entry.digest ||
                    this.version(entry.path) !== entry.version) continue;
                this.blobs.set(entry.digest, text);
                this.entries.push(entry);
            }
        }
    }
    private version(path: string) {
        const file = this.snapshot.get(path);
        return file && hash(JSON.stringify([file.revision, file.content]));
    }
    private prune() {
        this.entries = this.entries.filter(e => this.version(e.path) === e.version).slice(-32);
        const live = new Set(this.entries.map(e => e.digest));
        for (const key of this.blobs.keys()) if (!live.has(key)) this.blobs.delete(key);
    }
    private record(key: string) {
        if (this.seen.has(key)) {
            this.counts.repeated++;
            if (++this.counts.repeatsInRow === 3) {
                this.counts.reassessments++;
                this.append("reassess");
            }
        } else {
            this.counts.observations++;
            this.append("observation", key);
            this.counts.repeatsInRow = 0;
            this.seen.add(key);
            if (this.seen.size > 512) this.seen.delete(this.seen.values().next().value!);
        }
    }
    // Called after normal schema, selection and operation authorization.
    run(p: Plan, execute: () => Outcome): Outcome {
        if (p.edits || p.kind === "edit" || p.kind === "write") {
            const result = execute();
            if (result.ok) {
                this.counts.changes++;
                this.append("changed", hash(JSON.stringify((p.edits ?? [p]).map(e => [e.path, this.version(e.path)]))));
                this.counts.repeatsInRow = 0;
                this.prune();
            }
            return result;
        }
        const version = p.kind === "read" ? this.version(p.path) : undefined;
        const key = hash(JSON.stringify([p.kind, p.path, version, p.offset ?? 1, Math.min(100, p.limit ?? 100), p.pattern]));
        if (version) {
            const match = this.entries.find(e => e.key === key && e.path === p.path && e.version === version);
            const text = match && this.blobs.get(match.digest);
            if (text !== undefined) {
                this.counts.cacheHits++;
                this.record(hash(key + match!.digest));
                return { ok: true, text, bytes: bytes(text) };
            }
        }
        const result = execute();
        if (!result.ok) return result;
        const digest = hash(result.text);
        this.record(hash(key + digest));
        if (version) {
            this.entries.push({ key, version, path: p.path, digest });
            this.blobs.set(digest, result.text);
            this.prune();
        }
        return result;
    }
    resolve(obligation: string) {
        this.append("resolved", hash(obligation));
        this.counts.resolved++;
        this.counts.repeatsInRow = 0;
    }
    summary() {
        return { ...this.counts, strategy: this.counts.repeatsInRow >= 3 ? "reassess" : "continue" };
    }
    save(): Evidence {
        this.prune();
        return { facts: this.facts.slice(), entries: this.entries.slice(), blobs: Object.fromEntries(this.blobs),
            seen: [...this.seen], counters: { ...this.counts } };
    }
}
