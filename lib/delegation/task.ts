// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { check, record } from "../protocol/types.ts";
import { Snapshot } from "../project/snapshot.ts";
import { projectTools } from "../project/registry.ts";
import { outputLimit } from "./output.ts";
import { reviewInstruction } from "./review.ts";
import { limits } from "./budget.ts";
import type { Limits } from "./budget.ts";

// Match parseCompletion's whole-message contract. This is worker framing,
// separate from the caller's assignment and delivery identity.
const incrementalInstruction = "Use revision-checked edits. All writable files must change. " +
    "Check consistency across files. Leave independent tests and approval to the operator. " +
    'Your final message must be one JSON object only, without prose or Markdown fences. ' +
    'Format: {"complete":true,"summary":"Describe the changes","questions":[]}. ' +
    "Give a nonempty summary. Use true and empty questions only when ready for review. " +
    "Otherwise use false and list unresolved questions as strings.";

export type Policy = {
    host: string, model: string, paths: string[], writable: string[], tools: string[], budget: Limits, maxOutput?: number, taskClass?: string
}

export function identifier(value: unknown) {
    check(typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value), "invalid_task_id");
    return value;
}

function count(n: unknown): n is number {
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

function distinct(values: string[], max: number) {
    check(values.length <= max && new Set(values).size === values.length, "invalid_scope");
    return [...values].sort();
}

export function task(input: Record<string, unknown>, policy: Policy, incremental = false) {
    check(Object.keys(input).every(k => ["taskId", "idempotencyKey", "prompt", "files", "supervisorUsage"].includes(k)),
        "unexpected_task_field");
    const id = identifier(input.taskId), key = identifier(input.idempotencyKey);
    const prompt = input.prompt;
    check(typeof prompt === "string" && prompt.trim() && prompt.length <= 7680, "invalid_task");
    const source = new Snapshot(input.files);
    const paths = distinct(policy.paths, 16), writable = distinct(policy.writable, 16);
    check(paths.length && writable.every(path => paths.includes(path)), "invalid_scope");
    const files = paths.map(path => {
        const file = source.get(path);
        check(file, "missing_file");
        return { path, content: file.content };
    });
    const tools = distinct(policy.tools, 6);
    const available = projectTools(!!writable.length, new Set(), incremental && policy.taskClass === "edit").map(t => t.schema.name);
    check(tools.every(tool => available.includes(tool)), "invalid_worker_tool");
    const { host, model } = policy;
    check(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) && /^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model),
        "invalid_destination");
    const budget = limits(policy.budget.tokens, policy.budget.requests, policy.budget.timeoutMs);
    const taskClass = policy.taskClass;
    const maxOutput = outputLimit(taskClass, policy.maxOutput);
    check(!taskClass || taskClass === "edit" || writable.length === 0, "read_only_task");
    let supervisor = null;
    if (input.supervisorUsage !== undefined) {
        const usage = input.supervisorUsage;
        check(record(usage) && count(usage.input) && count(usage.output), "invalid_supervisor_usage");
        supervisor = { input: usage.input, output: usage.output };
    }
    const request = { files, context: { selected: paths, instructions: false, tokens: 2048, inventory: incremental || undefined },
        prompt: taskClass === "review" ? reviewInstruction + prompt :
            incremental && taskClass === "edit" ? prompt + "\n" + incrementalInstruction +
                (tools.includes("edit_batch") ? "\nIf ready, prefer sending that object as completion in the final edit_batch, alone without prose. No further answer is needed." : "") :
            "Complete this scoped task. Never claim approval. End with a JSON object containing a summary string " +
            "and a questions array of unresolved questions.\n" + prompt };
    // Validate the entire turn before a ledger claim consumes the delivery key.
    check(request.prompt.length <= 8192, "invalid_task");
    // Keep existing default delivery fingerprints replayable.
    const encoded = JSON.stringify([1, host, model, request, writable, tools, budget, supervisor,
        ...(taskClass ? [taskClass, maxOutput] : maxOutput === 512 ? [] : [maxOutput])]);
    const fingerprint = encoding.hex.encode(crypto.sha256(encoded));
    return { id, key, fingerprint, model, host, request, writable, tools, budget, supervisor, maxOutput, taskClass };
}

export type Task = ReturnType<typeof task>;
