// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { discover, skillHeader } from "./catalog.ts";
import type { Source } from "./catalog.ts";

export function expandPrompt(snapshot: Source, prompt: string, catalog = discover(snapshot)) {
    check(typeof prompt === "string" && prompt.length > 0 && prompt.length <= 8192, "invalid_prompt");
    if (prompt.startsWith("/skill:")) {
        const match = /^\/skill:([\w-]+)(?:\s+([\s\S]*))?$/.exec(prompt);
        const skill = catalog.skills.find(s => s.name === match?.[1]);
        check(skill && match, "unknown_skill");
        const source = snapshot.get(skill.path)?.content;
        const header = source && skillHeader(source);
        check(source && header, "invalid_skill");
        const text = source.slice(header.length);
        const expanded = JSON.stringify({ skill: skill.name, path: skill.path,
            directory: skill.path.slice(0, -"/SKILL.md".length), instructions: text, request: match[2] ?? "" });
        check(expanded.length <= 8192, "prompt_limit");
        return expanded;
    }
    const command = /^\/(?:prompt:)?([\w-]+)(?:\s|$)/.exec(prompt);
    if (!command) {
        check(!prompt.startsWith("/prompt:"), "unknown_prompt");
        return prompt;
    }
    const entry = catalog.prompts.find(p => p.name === command[1]);
    const template = entry && snapshot.get(entry.path);
    check(template, "unknown_prompt");
    const args: string[] = [];
    let word = "", quote = "", started = false;
    for (const c of prompt.slice(command[0].length)) {
        if (!quote && /\s/.test(c)) {
            if (started) args.push(word);
            word = "";
            started = false;
            continue;
        }
        started = true;
        if (c === quote) quote = "";
        else if (!quote && (c === "'" || c === '"')) quote = c;
        else word += c;
    }
    check(!quote, "invalid_prompt");
    if (started) args.push(word);
    const body = template.content.replace(/^\uFEFF/, "").replace(/^---\r?\n(?:[\s\S]*?\n)?---(?:\r?\n|$)/, "");
    let remaining = 8192;
    const expanded = body.replace(/\$(?:([1-9]\d*)|@|ARGUMENTS|\{@:([1-9]\d*)(?::(\d+))?\})/g,
        (_, index, start, count) => {
            const from = Number(start ?? 1) - 1;
            const value = index ? args[Number(index) - 1] ?? ""
                : args.slice(from, count === undefined ? undefined : from + Number(count)).join(" ");
            remaining -= value.length;
            check(remaining >= 0, "prompt_limit");
            return value;
        });
    check(expanded.length > 0 && expanded.length <= 8192, "prompt_limit");
    return expanded;
}
