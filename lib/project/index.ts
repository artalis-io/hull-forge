// SPDX-License-Identifier: AGPL-3.0-or-later
import { resourcePath } from "../resources/catalog.ts";
import type { Snapshot } from "./snapshot.ts";

const candidates = ["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD", "AGENT.md"];

// Only directories and guidance present in the selected snapshot are visible.
export function instructionsFor(snapshot: Snapshot, directory: string) {
    const paths: string[] = [];
    let prefix = "";
    for (const part of ["", ...(directory === "." ? [] : directory.split("/"))]) {
        if (part) prefix += part + "/";
        const name = candidates.find(name => snapshot.get(prefix + name));
        if (name) paths.push(prefix + name);
    }
    return paths;
}

function terms(text: string) {
    return new Set(text.toLowerCase().match(/[a-z0-9_]{2,64}/g) ?? []);
}

// Build only from the supplied snapshot. Avoid implicitly selecting templates and sibling guidance.
export function sourceFiles(snapshot: Snapshot) {
    const files = [];
    for (const path of snapshot.paths()) {
        if (/(^|\/)(?:agents?(?:\.override)?|claude)\.md$/i.test(path) || resourcePath(path)) continue;
        files.push(snapshot.get(path)!);
    }
    return files;
}

export function rankFiles(snapshot: Snapshot, prompt: string, focus: string) {
    const query = terms(prompt);
    const mentions = new Set(prompt.split(/[\s"'(),:]+/));
    const postings = new Map<string, string[]>();
    const scores = new Map<string, number>();
    for (const { path, content } of sourceFiles(snapshot)) {
        const name = path.split("/").pop()!;
        let score = mentions.has(path) ? 10000 : mentions.has(name) ? 1000 : 0;
        for (const term of terms(path)) if (query.has(term)) score += 10;
        scores.set(path, score);
        for (const term of terms(content)) {
            if (!query.has(term)) continue;
            const paths = postings.get(term) ?? [];
            paths.push(path);
            postings.set(term, paths);
        }
    }
    for (const paths of postings.values()) {
        for (const path of paths) scores.set(path, scores.get(path)! + 1 / paths.length);
    }
    const weight = (path: string) => scores.get(path)! * (path.startsWith(focus + "/") ? 1.5 : 1);
    // Stable sort preserves the snapshot's lexical order for ties.
    return Array.from(scores.keys()).filter(path => weight(path) > 0).sort((a, b) => weight(b) - weight(a));
}
