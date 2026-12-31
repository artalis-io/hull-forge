// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import { maxBatchBytes } from "../tools/contracts.ts";
import type { Tool } from "../tools/dispatcher.ts";
import { validPath } from "./snapshot.ts";

export type Plan = { kind: string, path: string, limit?: number, offset?: number, pattern?: string, functionName?: string,
    paths?: string[], completion?: string, reads?: Plan[], edits?: Plan[], revision?: number, oldText?: string, newText?: string, content?: string }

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
    tool("read", "Read lines at one-based offset. Optional revision must match the current file. Cite returned evidence verbatim when available.", ["path"], ["offset", "limit", "revision"]),
    tool("ls", "List immediate entries. Use . for root.", ["path"], ["limit"]),
    tool("find", "Match files relative to path (. for root) with *, ? and **/ glob segments.", ["path", "pattern"], ["limit"]),
    tool("grep", "Find literal text in lines below path (. for root).", ["path", "pattern"], ["limit"]),
    tool("edit", "Replace a unique exact match at the current revision.", ["path", "revision", "oldText", "newText"]),
    tool("write", "Replace a file at its current revision or create with revision 0.", ["path", "revision", "content"])
];

const exact = registry.find(t => t.schema.name === "edit")!;
type BatchAnswer = "summary" | "json";

function batch(finalizable?: BatchAnswer, terminalOnly = false, required = false): Tool<Plan> {
    const completion = { type: "object", required: ["complete", "summary", "questions"], additionalProperties: false,
        properties: { complete: { type: "boolean", enum: required ? [true, false] : [true] }, summary: { type: "string", minLength: 1, maxLength: 512 },
            questions: { type: "array", items: { type: "string" }, maxItems: 0 } } };
    return {
        sequential: true,
        finalTool: finalizable === "summary" && !terminalOnly ? force => batch("summary", true, force) : undefined,
        // A refusal is never an edit plan, even when constrained decoding requires a call.
        declines: required ? raw => {
            if (raw.length > 65536) return false;
            let a;
            try { a = JSON.parse(raw); } catch { return false; }
            if (!record(a) || !Array.isArray(a.edits) || a.edits.length || !record(a.completion)) return false;
            const c = a.completion;
            return c.complete === false && typeof c.summary === "string" && !!c.summary.trim() && c.summary.length <= 512 &&
                Array.isArray(c.questions) && !c.questions.length &&
                raw.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g)?.filter(t => t.endsWith(":")).length === 5;
        } : undefined,
        schema: { name: "edit_batch", description: "Atomically replace unique, non-overlapping exact matches. Use the same original revision for each edit of a file." +
                (required ? " Submit one call without prose. Use complete=true with edits, or complete=false with edits=[] and a reason if incomplete. Always set questions=[]." :
                    terminalOnly ? " Completion is required. Submit one call without prose." :
                    finalizable ? " When ready for review, include completion in a single call without prose. A successful final batch ends the turn." : ""),
            parameters: { type: "object", required: terminalOnly ? ["edits", "completion"] : ["edits"], additionalProperties: false,
                properties: { ...(finalizable ? { completion } : {}), edits: { type: "array", minItems: required ? 0 : 1, maxItems: 16, items: exact.schema.parameters } } } },
        itemCount: plan => plan.edits!.length,
        terminalAnswer: plan => plan.completion,
        plan(raw) {
            if (raw.length > 65536) return;
            let args;
            try { args = JSON.parse(raw); } catch { return; }
            if (!record(args) || !Array.isArray(args.edits) ||
                !args.edits.length || args.edits.length > 16) return;
            const final = Object.hasOwn(args, "completion");
            if (terminalOnly && !final) return;
            if (Object.keys(args).length !== (final ? 2 : 1)) return;
            let completion: string | undefined;
            if (final) {
                const c = args.completion;
                if (!finalizable || !record(c) || Object.keys(c).length !== 3 || c.complete !== true ||
                    typeof c.summary !== "string" || !c.summary.trim() || c.summary.length > 512 ||
                    !Array.isArray(c.questions) || c.questions.length) return;
                completion = finalizable === "summary" ? c.summary : JSON.stringify(c);
            }
            // Count keys before reserialization so duplicate keys cannot disappear in JSON.parse.
            if (raw.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g)?.filter(t => t.endsWith(":")).length !==
                (final ? 5 : 1) + 4 * args.edits.length) return;
            const edits: Plan[] = [];
            for (const item of args.edits) {
                if (!record(item) || !Object.values(item).every(v => typeof v === "string" || typeof v === "number")) return;
                const edit = exact.plan(JSON.stringify(item));
                if (!edit || edits.some(e => e.path === edit.path && e.oldText === edit.oldText)) return;
                edits.push(edit);
            }
            return { kind: "edit_batch", completion,
                path: edits[0].path, paths: [...new Set(edits.map(e => e.path))], edits };
        }
    };
}

function pagedRead(cap: number): Tool<Plan> {
    check(Number.isSafeInteger(cap) && cap >= 1 && cap <= 100, "invalid_read_lines");
    const read = tool("read", "Read at most " + cap + " lines. Cite evidence verbatim when available. For next_offset pass it as offset with the returned revision.",
        ["path"], ["offset", "limit", "revision"]);
    return { ...read, plan(raw) {
        const p = read.plan(raw);
        if (!p) return;
        return { ...p, limit: Math.min(cap, p.limit ?? cap) };
    } };
}

export function projectTools(canWrite: boolean, reviewPaths: ReadonlySet<string>, batches = false, readLines?: number, indexed = false,
    selected?: ReadonlySet<string>, finalizable?: BatchAnswer, engineering = false, hasCSources = true) {
    const active = registry.filter(t => canWrite || !["edit", "write"].includes(t.schema.name));
    if (indexed) active.forEach(({ schema }, i) => {
        if (["ls", "find", "grep"].includes(schema.name)) {
            active[i] = tool(schema.name, schema.description + " Continue at one-based next_offset using offset.",
                schema.name === "ls" ? ["path"] : ["path", "pattern"], ["limit", "offset"]);
        }
    });
    if (readLines !== undefined) active[active.findIndex(t => t.schema.name === "read")] = pagedRead(readLines);
    if (selected) {
        const index = active.findIndex(tool => tool.schema.name === "read");
        const read = active[index];
        const parameters = read.schema.parameters;
        check(record(parameters.properties), "invalid_read_schema");
        active[index] = { ...read, schema: { ...read.schema, parameters: { ...parameters,
            properties: { ...parameters.properties, path: { type: "string", enum: [...selected] } } } } };
    }
    if (engineering) {
        const index = active.findIndex(t => t.schema.name === "read");
        active[index] = engineeringRead(active[index], readLines ?? 256, hasCSources);
    }
    if (canWrite && batches) {
        if (finalizable) {
            const editIndex = active.findIndex(t => t.schema.name === "edit");
            if (editIndex >= 0) {
                const editTool = active[editIndex];
                active[editIndex] = { ...editTool, schema: { ...editTool.schema,
                    description: editTool.schema.description + " Prefer edit_batch with completion when ready to finalize in one call." } };
            }
        }
        active.push(batch(finalizable));
    }
    if (reviewPaths.size) {
        const review = tool("delegate_review", "Ask a separate read-only reviewer about one file, once per turn.", ["path"]);
        review.sequential = true;
        review.schema.parameters.properties = { path: { type: "string", enum: Array.from(reviewPaths) } };
        active.push(review);
    }
    return active;
}

function engineeringRead(single: Tool<Plan>, cap: number, hasCSources = true): Tool<Plan> {
    const optional = hasCSources ? ["offset", "limit", "revision", "functionName"] : ["offset", "limit", "revision"];
    const range = tool("read", "", ["path"], optional);
    const properties = single.schema.parameters.properties;
    check(record(properties), "invalid_read_schema");
    range.schema.parameters.properties = hasCSources ? { ...properties, functionName: { type: "string" } } : { ...properties };
    return {
        resultLimit: maxBatchBytes,
        itemCount: plan => plan.reads?.length ?? 1,
        schema: { name: "read", description: "Supply path for lines with evidence, OR reads for 1-4 compact ranges in one call. " +
            "Each range takes path, optional one-based offset, limit (max " + cap + ")" +
            (hasCSources ? ", revision and C functionName. Revision must match. Continue with next_offset as offset and the same revision and functionName."
                : " and revision. Revision must match. Continue with next_offset as offset and the same revision.") +
            " 4096 bytes/file, 12288 total.",
            parameters: { type: "object", additionalProperties: false,
                properties: { ...properties, reads: { type: "array", minItems: 1, maxItems: 4, items: range.schema.parameters } } } },
        plan(raw) {
            if (raw.length > 65536) return;
            let args;
            try { args = JSON.parse(raw); } catch { return; }
            if (!record(args)) return;
            if (!Object.hasOwn(args, "reads")) return single.plan(raw);
            if (Object.keys(args).length !== 1 || !Array.isArray(args.reads) ||
                !args.reads.length || args.reads.length > 4) return;
            const reads: Plan[] = [];
            let keys = 1;
            for (const item of args.reads) {
                if (!record(item)) return;
                keys += Object.keys(item).length;
                const read = range.plan(JSON.stringify(item));
                if (!read) return;
                if (read.functionName === "") delete read.functionName;
                if (read.functionName !== undefined && !/^[A-Za-z_]\w{0,127}$/.test(read.functionName)) return;
                reads.push({ ...read, limit: Math.min(cap, read.limit ?? cap) });
            }
            if (raw.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g)?.filter(t => t.endsWith(":")).length !== keys) return;
            return { kind: "read_batch", path: reads[0].path, paths: [...new Set(reads.map(r => r.path))], reads };
        }
    };
}
