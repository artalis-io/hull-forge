// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";

export const usage = [
    "forge [--model ID] [--include PATH ...] [--allow-write FILE ...] [TASK]",
    "      [--headless | --line] [--resume ID | --continue] [--review | --export]",
    "      [--provider compatible|herding] [--context N] [--output N] [--constraint TEXT ...]",
    "forge --repair-from ID --headless --include tsconfig.json --allow-write tsconfig.json",
    "      One repair attempt for a failed checkout check. Review and verify separately.",
    "forge --check-provider [--model ID]  Run two synthetic, metered capability probes.",
    "FORGE_HOST=127.0.0.1:PORT (no credential) or an approved HTTPS hostname (key on stdin).",
    "FORGE_MODEL supplies the default deployment. Only selected files may be proposed for editing.",
    "Selection defaults to source files under . and can be sent to the endpoint. No checkout writes.",
    "Use --list to preview the selection. --export prints the approved Git patch."
].join("\n");

export function options(args: string[], fallback: string) {
    let model = fallback, provider = "compatible", window = 8192, output = 1024;
    let repairFrom = "";
    let resume = "", latest = false, prompt = "", headless = false, line = false;
    let probe = false, review = false, exportPatch = false, list = false;
    const roots: string[] = [], writable: string[] = [], constraints: string[] = [];
    for (let i = 0; i < args.length; i++) {
        const take = () => {
            const value = args[++i];
            check(value && !value.startsWith("--"), "missing_value");
            return value;
        };
        switch (args[i]) {
        case "--repair-from": repairFrom = take(); break;
        case "--provider": provider = take(); break;
        case "--model": model = take(); break;
        case "--context": window = Number(take()); break;
        case "--output": output = Number(take()); break;
        case "--include": roots.push(take()); break;
        case "--allow-write": writable.push(take()); break;
        case "--constraint": constraints.push(take()); break;
        case "--resume":
            if (!args[i + 1] || args[i + 1].startsWith("--")) latest = true;
            else resume = take();
            break;
        case "--continue": latest = true; break;
        case "--headless": headless = true; break;
        case "--line": line = true; break;
        case "--review": review = true; break;
        case "--export": exportPatch = true; break;
        case "--check-provider": probe = true; break;
        case "--list": list = true; break;
        default:
            check(!args[i].startsWith("-") && !prompt && args[i].trim(), "invalid_arguments");
            prompt = args[i];
        }
    }
    check((provider === "compatible" || provider === "herding") && !(resume && latest)
        && [review, exportPatch, list, probe].filter(Boolean).length <= 1
        && (!probe || (provider === "compatible" && !roots.length && !resume && !latest && !constraints.length && !writable.length))
        && (!(review || exportPatch || list || probe) || (!prompt && !headless))
        && (!(resume || latest || review || exportPatch) || !constraints.length)
        && (!headless || ((prompt || repairFrom) && roots.length)) && prompt.length <= 8192, "invalid_arguments");
    check(Number.isSafeInteger(window) && window >= 2048 && window <= 1048576 &&
        Number.isSafeInteger(output) && output >= 128 && output < window && output <= 8192, "invalid_limits");
    check(!repairFrom || (/^[a-f0-9]{64}$/.test(repairFrom) && !prompt && !resume && !latest &&
        !line && !constraints.length && headless && roots.length === 1 && roots[0] === "tsconfig.json" &&
        writable.length === 1 && writable[0] === roots[0]), "invalid_repair");
    return { repairFrom, model, provider, probe, window, output, roots, writable, resume, latest, headless, line, review,
        exportPatch, list, prompt, constraints };
}
