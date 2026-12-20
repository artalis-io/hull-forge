// SPDX-License-Identifier: AGPL-3.0-or-later
import { record } from "../protocol/types.ts";

type Exit = {
    status: number, signal: string | null, timedOut: boolean, idleTimedOut: boolean,
    stdoutTruncated: boolean, stderrTruncated: boolean, stdoutLength: number, stderrLength: number
}

export function completeCapture(facts: Exit, stdout: number, stderr: number) {
    return facts.signal === null && !facts.timedOut && !facts.idleTimedOut && !facts.stdoutTruncated &&
        !facts.stderrTruncated && facts.status === 0 && stderr === 0 && facts.stderrLength === stderr &&
        stdout > 0 && facts.stdoutLength === stdout;
}

// An operator-selected contract for literal JSON. No extends resolution or project execution.
export function configVerdict(input: string, converted: string) {
    let source: unknown, result: unknown;
    try { source = JSON.parse(input); result = JSON.parse(converted); }
    catch { return "inconclusive"; }
    function flags(value: unknown) {
        if (!record(value) || !record(value.compilerOptions)) return "";
        const options = value.compilerOptions;
        return [options.strict === true, options.noEmit === true].join(",");
    }
    const original = flags(source);
    if (!original || original !== flags(result)) return "inconclusive";
    return original === "true,true" ? "passed" : "failed";
}

export const repair = "Review tsconfig.json. Set compilerOptions.strict and compilerOptions.noEmit to true. Preserve unrelated settings. Request review and a fresh host check.";
