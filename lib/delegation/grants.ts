// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { toolNames } from "../project/input.ts";

export function grants(args: string[]) {
    const paths: string[] = [], writable: string[] = [];
    const flags = new Map<string, string>();
    for (let i = 0; i < args.length; i += 2) {
        const flag = args[i], value = args[i + 1];
        check(value, "invalid_options");
        if (flag === "--allow-read") paths.push(value);
        else if (flag === "--allow-write") writable.push(value);
        else {
            check(["--tools", "--tokens", "--task-class", "--max-output", "--requests", "--timeout-ms"].includes(flag)
                && !flags.has(flag), "invalid_options");
            flags.set(flag, value);
        }
    }
    const tools = toolNames(flags.get("--tools") ?? "");
    const budget = { tokens: Number(flags.get("--tokens")), requests: Number(flags.get("--requests")),
        timeoutMs: Number(flags.get("--timeout-ms")) };
    const maxOutput = flags.has("--max-output") ? Number(flags.get("--max-output")) : undefined;
    return { paths, writable, tools, budget, maxOutput, taskClass: flags.get("--task-class") };
}
