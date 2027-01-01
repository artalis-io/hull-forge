// SPDX-License-Identifier: AGPL-3.0-or-later
import { sessionTurns, promptCharacters, validModelLimits } from "../protocol/limits.ts";
import { inspections } from "../project/input.ts";
import type { Inspection } from "../project/input.ts";
import { check } from "../protocol/types.ts";
import type { ReasoningEffort } from "../protocol/types.ts";

export const release = "0.1.2";
export const version = "Hull Forge " + release;
export const architecture = "";

export const usage = [
    version + "   --version   --help",
    "Interactive: Enter starts a task, /help lists commands. --line uses plain text.",
    "--engineering adds a selection inventory and multi-range reads in headless development.",
    "--required-final-tool needs --provider herding --batch-edits --requests N and advertised required single-call support.",
    "--token-budget N requires counted admission on a pinned Herding Sparks deployment and --requests N.",
    "--reasoning-effort low opts into low reasoning effort only for Herding Sparks models that explicitly advertise it.",
    "--adaptive-budget opts into evidence-driven bounded budget extensions under hard cumulative ceilings (disabled by default).",
    "--requests N caps headless development inference including probes, retries and compaction (2-96).",
    "Development defaults: --tool-calls 64 --rounds 48 --timeout 900 (seconds, includes final answer).",
    "--stream-life N bounds one HTTP inference stream in seconds (1-240, clamped to remaining task timeout).",
    "--profile qualification restores 8 calls, 12 rounds, 180 seconds and bounded snapshots.",
    "Development indexes larger selections for read access. Use --list --include PATH to preview scope.",
    "Context/output defaults: Herding Sparks up to 65536/4096, compatible or qualification 8192/1024.",
    "forge --sessions [OFFSET] | --history ID  Browse this directory offline across baselines.",
    "forge --reconcile ID --include PATH [--accept-plan DIGEST --allow-write FILE TASK]",
    "forge --stdio --include PATH [--resume ID] [--allow-write FILE]  Editor protocol v1",
    "forge [--model ID] [--include PATH ...] [--allow-write FILE ...] [TASK]",
    `forge --carry SESSION --include PATH [--allow-write PATH] PROMPT  Continue a reviewed ${sessionTurns}-turn task in a fresh session.`,
    "      [--headless | --line] [--reuse-reads] [--resume ID | --continue] [--review | --export]",
    "      [--provider compatible|herding] [--context N] [--output N] [--constraint TEXT ...]",
    "forge --locate NAME --include PATH  Search the selected snapshot offline.",
    "Offline alternatives: --definition, --references, --callers NAME or --dependencies, --impact, --instructions FILE",
    "--project-tokens N sets the project allocation for a new session. --read-lines N caps pages at 1-100 lines.",
    "--plan-context shortens automatic context and withdraws stale source.",
    "--batch-edits enables atomic edit_batch for writable files, including one complete headless development batch on the final request.",
    "forge --experiment B0..B4 --provider herding --headless --context 16384 --output 1536 --include PATH TASK",
    "forge --repair-from ID [--resume SESSION] --headless --include tsconfig.json --allow-write tsconfig.json",
    "      One repair attempt for a failed config check. Review and verify separately.",
    "forge --check-provider [--model ID]  Run two synthetic, metered capability probes.",
    "FORGE_HOST=127.0.0.1:PORT (no credential) or an approved HTTPS hostname (key on stdin).",
    "FORGE_MODEL supplies the default deployment. Only selected files may be proposed for editing.",
    "Selection defaults to source files under . and can be sent to the endpoint. No checkout writes.",
    "Use --list to preview the selection. --export prints the approved Git patch."
].join("\n");

export function options(args: string[], fallback: string) {
    let model = fallback, provider = "compatible", window = 8192, output = 1024;
    let engineering = false;
    let adaptiveBudget = false;
    let reasoningEffort: ReasoningEffort | undefined;
    let requests: number | undefined, tokenBudget: number | undefined;
    let profile = "development", calls = 64, rounds = 48, seconds = 900;
    let streamLife: number | undefined;
    const overrides = new Set<string>();
    let planner = false, locate = "";
    let inspection: Inspection | undefined, projectTokens: number | undefined, readLines: number | undefined;
    let experiment = "", repairFrom = "", reuse = false, batches = false, requireFinalTool = false;
    let reconcile = "", acceptPlan = "";
    let carry = "", resume = "", latest = false, prompt = "", headless = false, line = false;
    let stdio = false, probe = false, review = false, exportPatch = false, list = false;
    const roots: string[] = [], writable: string[] = [], constraints: string[] = [];
    for (let i = 0; i < args.length; i++) {
        const take = () => {
            const value = args[++i];
            check(value && !value.startsWith("--"), "missing_value");
            return value;
        };
        const query = inspections.find(name => args[i] === "--" + name);
        if (query) {
            check(!inspection, "multiple_queries");
            inspection = query;
            locate = take();
            continue;
        }
        const flag = args[i];
        if (["--profile", "--tool-calls", "--rounds", "--requests", "--token-budget", "--reasoning-effort", "--timeout", "--stream-life", "--context", "--output"].includes(flag)) {
            check(!overrides.has(flag), "duplicate_limit");
            overrides.add(flag);
        }
        switch (flag) {
        case "--profile": profile = take(); break;
        case "--tool-calls": calls = Number(take()); break;
        case "--engineering": engineering = true; break;
        case "--adaptive-budget": adaptiveBudget = true; break;
        case "--token-budget": tokenBudget = Number(take()); break;
        case "--reasoning-effort": {
            const effort = take();
            check(effort === "low", "invalid_reasoning_effort");
            reasoningEffort = effort;
            break;
        }
        case "--requests": requests = Number(take()); break;
        case "--rounds": rounds = Number(take()); break;
        case "--timeout": seconds = Number(take()); break;
        case "--stream-life": streamLife = Number(take()); break;
        case "--plan-context": planner = true; break;
        case "--project-tokens": projectTokens = Number(take()); break;
        case "--read-lines": readLines = Number(take()); break;
        case "--required-final-tool": requireFinalTool = true; break;
        case "--batch-edits": batches = true; break;
        case "--reuse-reads": reuse = true; break;
        case "--repair-from": repairFrom = take(); break;
        case "--experiment": experiment = take(); break;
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
        case "--reconcile": check(!reconcile, "invalid_reconcile"); reconcile = take(); break;
        case "--accept-plan": check(!acceptPlan, "invalid_reconcile"); acceptPlan = take(); break;
        case "--carry": check(!carry, "duplicate_carry"); carry = take(); break;
        case "--continue": latest = true; break;
        case "--headless": headless = true; break;
        case "--stdio": stdio = true; break;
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
    check(!(reconcile || acceptPlan) || (reconcile && roots.length && ![resume, latest, carry, repairFrom,
        constraints.length, experiment, stdio, probe, list, inspection, review, exportPatch].some(Boolean)
        && (prompt ? /^[a-f0-9]{64}$/.test(acceptPlan) : !acceptPlan && !headless)), "invalid_reconcile");
    check(!stdio || (roots.length && ![prompt, inspection, constraints.length, review, exportPatch, list, probe,
        carry, latest, repairFrom, experiment, headless, line].some(Boolean)), "invalid_stdio");
    check(!carry || (prompt && roots.length && !resume && !latest && !constraints.length && !experiment && !repairFrom && !inspection && !projectTokens), "invalid_carry");
    check((provider === "compatible" || provider === "herding") && !(resume && latest)
        && [review, exportPatch, list, probe].filter(Boolean).length <= 1
        && (!probe || (provider === "compatible" && !roots.length && !resume && !latest && !constraints.length && !writable.length))
        && (!(review || exportPatch || list || probe) || (!prompt && !headless))
        && (!(resume || latest || review || exportPatch) || !constraints.length)
        && (!headless || ((prompt || repairFrom) && roots.length)) && prompt.length <= promptCharacters, "invalid_arguments");
    check(profile === "development" || profile === "qualification", "invalid_profile");
    const development = profile === "development" && !experiment && !repairFrom;
    check(!engineering || (development && (headless || stdio) && !inspection && !locate && !reconcile), "invalid_engineering_mode");
    check(!adaptiveBudget || (development && (headless || stdio) && requests !== undefined && !inspection && !locate && !reconcile), "invalid_adaptive_budget");
    check(requests === undefined || (development && (headless || stdio) && Number.isSafeInteger(requests) &&
        requests >= 2 && requests <= 96), "invalid_request_limit");
    if (!development) {
        check(!["--tool-calls", "--rounds", "--timeout"].some(flag => overrides.has(flag)), "fixed_profile");
        calls = 8; rounds = 12; seconds = 180;
    }
    const discovered = development && provider === "herding";
    if (discovered && !overrides.has("--context")) window = 65536;
    const autoOutput = discovered && !overrides.has("--output");
    if (autoOutput) output = Math.min(4096, Math.floor(window / 4));
    check(validModelLimits(window, output) && Number.isSafeInteger(calls) && calls >= 1 && calls <= 128 &&
        Number.isSafeInteger(rounds) && rounds >= 2 && rounds <= 96 &&
        Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= 900, "invalid_limits");
    const effectiveStreamLife = streamLife ?? Math.min(240, seconds);
    check(Number.isSafeInteger(effectiveStreamLife) && effectiveStreamLife >= 1 &&
        effectiveStreamLife <= 240 && effectiveStreamLife <= seconds, "invalid_stream_life");
    const limits = development ? { calls, rounds, autoOutput } : undefined;
    check(!experiment || (/^B[0-4]$/.test(experiment) && provider === "herding" && headless &&
        !resume && !latest && window === 16384 && output === 1536), "invalid_experiment");
    check(!repairFrom || (/^[a-f0-9]{64}$/.test(repairFrom) && !experiment && !prompt && !latest &&
        !line && !constraints.length && headless && roots.length === 1 && roots[0] === "tsconfig.json" &&
        writable.length === 1 && writable[0] === roots[0]), "invalid_repair");
    const paired = experiment === "B1" && planner && reuse;
    check(!reuse || ((!experiment || paired) && !probe && !review && !exportPatch && !list), "invalid_reuse");
    check(tokenBudget === undefined || (requests && discovered && !reconcile && !inspection && !locate && !probe &&
        Number.isSafeInteger(tokenBudget) && tokenBudget > 0), "invalid_token_budget");
    check(!reasoningEffort || (provider === "herding" && !probe && !review && !exportPatch && !list && !inspection && !locate),
        "invalid_reasoning_effort");
    check(!requireFinalTool || (batches && requests && discovered && !reconcile && !inspection), "invalid_final_tool_mode");
    check(!batches || (writable.length && !experiment && !probe && !review && !exportPatch && !list && !repairFrom), "invalid_batch_mode");
    check(!planner || ((!experiment || paired) && !probe && !review && !exportPatch && !list && !repairFrom), "invalid_planner");
    check(!locate || (!planner && !reuse && !batches && !probe && !review && !exportPatch && !list && !line &&
        !prompt && !headless && !resume && !latest && !constraints.length && !writable.length), "invalid_lookup");
    if (readLines !== undefined || projectTokens !== undefined)
        check(!experiment && !probe && !review && !exportPatch && !repairFrom && !locate, "invalid_profile");
    if (readLines !== undefined)
        check(!list && Number.isSafeInteger(readLines) && readLines >= 1 && readLines <= 100, "invalid_read_lines");
    if (projectTokens !== undefined)
        check(!resume && !latest && Number.isSafeInteger(projectTokens) && projectTokens > 0 &&
            projectTokens <= Math.min(32768, window - output), "invalid_project_budget");
    return { limits, tokenBudget, reasoningEffort, requireFinalTool, engineering, adaptiveBudget, requests, seconds, streamLife: effectiveStreamLife, reconcile, acceptPlan, stdio, carry, inspection, projectTokens, readLines, planner, locate, batches, reuse, repairFrom, experiment, model, provider, probe, window, output, roots, writable, resume, latest, headless, line, review,
        exportPatch, list, prompt, constraints };
}
