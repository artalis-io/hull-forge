// SPDX-License-Identifier: AGPL-3.0-or-later
import { encoding } from "hull:encoding";
import { check, record } from "../protocol/types.ts";

export const snapshotLimits = Object.freeze({ files: 256, bytes: 262144, source: 32768, guidance: 65536 });
export const guidanceNames = Object.freeze(["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD", "AGENT.md"]);

export function fileLimit(path: string) {
    return guidanceNames.includes(path.slice(path.lastIndexOf("/") + 1)) ? snapshotLimits.guidance : snapshotLimits.source;
}

export function bytes(s: string) { return encoding.utf8.encode(s).length; }
export function validPath(path: string) {
    return typeof path === "string" && path.length <= 256 && !/[\\\x00-\x1f\x7f:]/.test(path)
        && path.split("/").every(p => p !== "" && p !== "." && p !== "..");
}

export function isSafeRelativePath(path: string, excludedDirs?: ReadonlySet<string>): boolean {
    return validPath(path) && path.split("/").every(p => !p.startsWith(".") && excludedDirs?.has(p) !== true);
}

type Entry = Readonly<{ path: string, content: string, revision: number }>
export type SourceView = Pick<Snapshot, "get" | "paths">;

export class Snapshot {
    private files = new Map<string, Entry>();
    private changed = new Set<string>();
    private size = 0;
    private revisions = new Map<string, number>();

    constructor(files: unknown) {
        check(Array.isArray(files) && files.length <= snapshotLimits.files, "invalid_snapshot");
        for (const f of files) {
            check(record(f) && typeof f.path === "string" && typeof f.content === "string"
                && !this.files.has(f.path), "invalid_file");
            this.put(f.path, f.content, 0);
        }
        this.changed.clear();
    }

    get(path: string) { return this.files.get(path); }
    paths() { return Array.from(this.files.keys()).sort(); }
    changes() { return Array.from(this.changed).sort().map(p => this.files.get(p)!); }

    nextRevision(path: string) { return (this.revisions.get(path) ?? 0) + 1; }

    serialize() {
        return { files: Array.from(this.files.values()), changed: Array.from(this.changed),
            revisions: Array.from(this.revisions.entries()) };
    }

    static load(data: ReturnType<Snapshot["serialize"]>) {
        const snapshot = new Snapshot(data.files);
        const counters = new Map(data.revisions);
        check(counters.size === data.revisions.length && counters.size <= 512, "invalid_revisions");
        for (const [path, revision] of counters)
            check(validPath(path) && Number.isSafeInteger(revision) && revision > 0 && revision < 10000, "invalid_revision");
        for (const { path, content, revision } of data.files) {
            check(counters.has(path) && counters.get(path) === revision, "invalid_revision");
            snapshot.files.set(path, Object.freeze({ path, content, revision }));
        }
        check(data.changed.every(path => snapshot.files.has(path)), "invalid_changes");
        snapshot.changed = new Set(data.changed);
        snapshot.revisions = counters;
        return snapshot;
    }

    copy() {
        const copy = new Snapshot([]);
        // Entries are frozen. Checkpoints share text without sharing mutable maps.
        copy.files = new Map(this.files);
        copy.changed = new Set(this.changed);
        copy.revisions = new Map(this.revisions);
        copy.size = this.size;
        return copy;
    }

    withFileFrom(source: Snapshot, path: string) {
        const copy = this.copy();
        const desired = source.get(path), current = copy.get(path);
        if (desired) copy.put(path, desired.content, current?.revision ?? 0);
        else if (current) {
            copy.size -= bytes(current.content);
            copy.files.delete(path);
            copy.changed.delete(path);
        }
        return copy;
    }

    restore(checkpoint: Snapshot) {
        const files = new Map<string, Entry>();
        for (const [path, entry] of checkpoint.files) {
            const current = this.files.get(path);
            if (current && current.content === entry.content) files.set(path, current);
            else {
                const revision = this.nextRevision(path);
                this.revisions.set(path, revision);
                files.set(path, Object.freeze({ ...entry, revision }));
            }
        }
        // Keep revision counters for removed creations so recreating a path cannot revive stale edits.
        this.files = files;
        this.size = checkpoint.size;
        this.changed = new Set(checkpoint.changed);
    }

    put(path: string, content: string, expected: number) {
        check(validPath(path) && !content.includes("\0"), "invalid_file");
        const old = this.get(path);
        check((old?.revision ?? 0) === expected, "stale_revision");
        if (!old) {
            check(this.files.size < snapshotLimits.files, "file_limit");
            check(!this.paths().some(p => p.startsWith(path + "/") || path.startsWith(p + "/")), "path_conflict");
        }
        const length = bytes(content);
        const size = this.size + length - bytes(old?.content ?? "");
        check(length <= fileLimit(path) && size <= snapshotLimits.bytes, "snapshot_limit");
        const revision = this.nextRevision(path);
        this.revisions.set(path, revision);
        this.files.set(path, Object.freeze({ path, content, revision }));
        this.size = size;
        this.changed.add(path);
    }
}
