// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";
import type { Tool } from "../tools/dispatcher.ts";
import { validPath } from "./snapshot.ts";

export type Plan = { kind: string, path: string, limit?: number, offset?: number, pattern?: string,
    revision?: number, oldText?: string, newText?: string, content?: string }

function tool(name: string, description: string, required: string[], optional: string[] = []): Tool<Plan> {
    const properties: Record<string, { type: string, minimum?: number }> = {};
    for (const key of [...required, ...optional]) {
        properties[key] = ["revision", "limit", "offset"].includes(key)
            ? { type: "integer", minimum: key === "revision" ? 0 : 1 } : { type: "string" };
    }
    const sequential = name === "edit" || name === "write";
    return {
        schema: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
        sequential,
        plan(raw) {
            if (raw.length > 65536) return;
            let args;
            try { args = JSON.parse(raw); } catch { return; }
            if (!record(args) || required.some(k => !Object.hasOwn(args, k))) return;
            // Flat scalar arguments only. Compare source key count with parsed keys to reject duplicates.
            const keys = Object.keys(args);
            if (raw.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g)?.filter(t => t.endsWith(":")).length !== keys.length) return;
            for (const key of keys) {
                if (!Object.hasOwn(properties, key)) return;
                const value = args[key];
                const { minimum } = properties[key];
                if (minimum === undefined ? typeof value !== "string"
                    : typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) return;
            }
            const path = args.path;
            if (typeof path !== "string" || !(validPath(path) || (path === "." && ["ls", "find", "grep"].includes(name)))) return;
            if ("pattern" in args && (!args.pattern || String(args.pattern).length > 128)) return;
            if (name === "edit" && !args.oldText) return;
            return { ...args, kind: name, path };
        }
    };
}

const registry = [
    tool("read", "Read lines at one-based offset and return the file revision.", ["path"], ["offset", "limit"]),
    tool("ls", "List immediate entries. Use . for root.", ["path"], ["limit"]),
    tool("find", "Match files relative to path (. for root) with *, ? and **/ glob segments.", ["path", "pattern"], ["limit"]),
    tool("grep", "Find literal text in lines below path (. for root).", ["path", "pattern"], ["limit"]),
    tool("edit", "Replace a unique exact match at the current revision.", ["path", "revision", "oldText", "newText"]),
    tool("write", "Replace a file at its current revision or create with revision 0.", ["path", "revision", "content"])
];

export function projectTools(canWrite: boolean, reviewPaths: ReadonlySet<string>) {
    const active = registry.filter(t => canWrite || !["edit", "write"].includes(t.schema.name));
    if (reviewPaths.size) {
        const review = tool("delegate_review", "Ask a separate read-only reviewer about one file, once per turn.", ["path"]);
        review.sequential = true;
        review.schema.parameters.properties = { path: { type: "string", enum: Array.from(reviewPaths) } };
        active.push(review);
    }
    return active;
}
