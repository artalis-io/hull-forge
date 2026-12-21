// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { bytes } from "./snapshot.ts";
import type { SourceView } from "./snapshot.ts";
import { instructionsFor } from "./index.ts";

// ATX headings are navigation hints only. Never use a heading to waive a constraint.
export function outline(content: string) {
    const sections: { level: number, title: string, line: number }[] = [];
    let fence = "", total = 0;
    const lines = content.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (marker) {
            if (!fence) fence = marker[1];
            else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
            continue;
        }
        if (fence) continue;
        const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.+)/);
        if (heading && ++total <= 128)
            sections.push({ level: heading[1].length, title: heading[2].trim().slice(0, 160), line: i + 1 });
    }
    return { sections, total, truncated: total > sections.length };
}

export function inspectGuidance(snapshot: SourceView, target: string) {
    check(target === "." || snapshot.get(target), "missing_file");
    const directory = target.split("/").slice(0, -1).join("/") || ".";
    const instructions = instructionsFor(snapshot, directory).map(path => {
        const entry = snapshot.get(path)!;
        return { path, revision: entry.revision, bytes: bytes(entry.content), ...outline(entry.content) };
    });
    return { target, instructions };
}
