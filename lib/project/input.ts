// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import { validPath } from "./snapshot.ts";

export const inspections = ["locate", "instructions", "definition", "references", "callers", "dependencies", "impact"] as const;
export type Inspection = typeof inspections[number];

export function writePaths(args: string[]) {
    const paths: string[] = [];
    for (let i = 0; i < args.length; i += 2) {
        check(args[i] === "--allow-write" && validPath(args[i + 1]), "invalid_options");
        paths.push(args[i + 1]);
    }
    return paths;
}

export function toolNames(text: string) {
    check(typeof text === "string" && text.length > 0, "invalid_tools");
    return text === "none" ? [] : text.split(",");
}

export function projectOptions(args: string[], gateway = false) {
    const reviewFiles: string[] = [];
    const paths: string[] = [];
    let tools: string[] | undefined;
    for (let i = 0; i < args.length; i += 2) {
        if (args[i] === "--tools") {
            check(tools === undefined, "invalid_tools");
            tools = toolNames(args[i + 1]);
        } else if (gateway && args[i] === "--review-file") {
            const path = args[i + 1];
            check(validPath(path) && !reviewFiles.includes(path) && reviewFiles.length < 16, "invalid_review_path");
            reviewFiles.push(path);
        } else paths.push(args[i], args[i + 1]);
    }
    return { writable: writePaths(paths), tools, reviewFiles };
}

export function readInput(ctx: Hull.MainContext, limit = 1048576) {
    const raw = ctx.stdin.read(limit);
    check(raw && !ctx.stdin.read(1), "invalid_input");
    const input = JSON.parse(raw);
    check(record(input), "invalid_input");
    return input;
}
