// SPDX-License-Identifier: AGPL-3.0-or-later
import { TokenBudget } from "../protocol/token-budget.ts";
import { AdaptiveBudgetController, extractAdaptiveSignals } from "../protocol/adaptive-budget.ts";
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";
import { Fault, check } from "../protocol/types.ts";
import { Stop } from "../protocol/cancel.ts";
import { printable } from "../interactive.ts";
import { loopback } from "../disclosure/kernel.ts";
import type { Open } from "../providers/chat.ts";
import { QualificationSession } from "../providers/qualification-session.ts";
import { Compatible } from "../providers/compatible.ts";
import { projectRuntime } from "../project/runtime.ts";
import { HerdingSparks } from "../providers/herding.ts";
import { headlessSession } from "../project/session.ts";
import type { SessionOptions } from "../project/session.ts";
import { recordRun, runReceipt } from "./runs.ts";
import type { Segment } from "./runs.ts";
import { interactiveProject } from "../project/interactive.ts";
import type { StartSession } from "../project/ports.ts";
import type { LiveTurn } from "../project/interactive.ts";
import { ProjectStore } from "../project/store.ts";
import { archive } from "./archive.ts";
import { reconcile } from "../project/reconcile.ts";
import { continuation } from "../project/continuation.ts";
import { inspect } from "../project/inspection.ts";
import { projectContext } from "../project/context.ts";
import { Snapshot } from "../project/snapshot.ts";
import { reviewSaved, exportSaved } from "../project/saved.ts";
import { newTask, updateTask } from "../project/task.ts";
import { capture, workspaceOrigin } from "./workspace.ts";
import { verificationStatus } from "../verification/status.ts";
import { claimRepair } from "../verification/repair.ts";
import { experiment } from "./experiment.ts";
import { RunUsage } from "./usage.ts";
import { activity } from "./activity.ts";
import type { Activity } from "../project/activity.ts";
import { serveEditor } from "./stdio.ts";
import { gitPatch } from "../project/export.ts";
import { architecture, options, release, usage, version } from "./options.ts";
import { workspaceName } from "../project/banner.ts";
import type { Startup } from "../project/banner.ts";
import { toolTrace } from "../project/tool-trace.ts";
import type { ToolTrace } from "../project/tool-trace.ts";
import type { CompletionSource } from "../project/presentation.ts";

type ScreenFactory = (model: string, host: string, selection: string, mono: boolean, info: Startup, output: Hull.MainOutput) => {
    enter(): boolean
    leave(): void
    show(label: string, value: unknown): void
    trace?(row: ToolTrace): void
    activity?(read: () => Activity): void
    suggestions?(source: CompletionSource): void
    read(initial?: boolean): Promise<string | null>
    live: LiveTurn
};

type StreamBudget = { maxLifeMs?: number, deadlineAt?: () => number | undefined };
type Transport = (sql: Hull.DbConnection, id: string, host: string, key: string, model: string, limits?: StreamBudget) => Open;

export async function run(ctx: Hull.MainContext, sql: Hull.DbConnection, screen: ScreenFactory, transport: Transport) {
    const stop = new Stop();
    ctx.signal.onabort = () => stop.cancel();
    const started = Date.now();
    const output = (data: unknown) => ctx.stdout.write(JSON.stringify(data) + "\n");
    const display = (s: string) => { ctx.stderr.write(printable(s)); ctx.stderr.flush(); };
    let id = "";
    let panel: ReturnType<ScreenFactory> | undefined;
    function leave() {
        panel?.leave();
        panel = undefined;
    }
    try {
        if (ctx.args.length === 1 && ctx.args[0] === "--version") { ctx.stdout.write(version + "\n"); return 0; }
        if (ctx.args.includes("--help") && !ctx.args.includes("--stdio")) { ctx.stdout.write(usage + "\n"); return 0; }
        if (ctx.args[0] === "--sessions" || ctx.args[0] === "--history") {
            const [action, value] = ctx.args;
            check(ctx.args.length <= 2 && (action === "--sessions" ? value === undefined || /^\d+$/.test(value)
                : value && !value.startsWith("-")), "invalid_arguments");
            const saved = archive(sql, ctx.env.PWD);
            output(action === "--sessions" ? saved.list(Number(value ?? 0)) : saved.history(value));
            return 0;
        }
        const opt = options(ctx.args, ctx.env.FORGE_MODEL ?? "");
        const { model, provider, writable, headless } = opt;
        const { files, baseline, index } = opt.probe ? { files: [], baseline: "", index: undefined } :
            capture(opt.roots, writable, !!opt.limits);
        const paths = index?.paths() ?? files.map(f => f.path);
        if (opt.inspection) { output({ baseline, ...inspect(index ?? new Snapshot(files), opt.inspection, opt.locate) }); return 0; }
        if (opt.list) {
            const preview = opt.projectTokens && projectContext(new Snapshot(files), { tokens: opt.projectTokens },
                "", writable, undefined, writable);
            output({ baseline, paths, indexed: index ? true : undefined, instructionPreview: preview ? {
                guidance: preview.guidance, estimatedTokens: preview.estimatedTokens } : undefined });
            return 0;
        }
        const host = ctx.env.FORGE_HOST ?? "";
        const local = loopback(host);
        check((local && provider === "compatible") || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host), "invalid_host");
        check(/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model), "invalid_model");
        const origin = workspaceOrigin(ctx.env.PWD, baseline, provider, host);
        const directory = new ProjectStore(sql, "catalog", origin, model);
        const resume = !!(opt.resume || opt.latest || opt.exportPatch || opt.review);
        id = opt.resume || (resume ? directory.search().entries[0]?.id : crypto.randomToken(16));
        check(id, "no_matching_session");
        const store = directory.sibling(id);
        const context = { auto: 3, mapTokens: 256, scoped: !!opt.projectTokens,
            tokens: opt.projectTokens ?? Math.min(2048, Math.floor(opt.window / 4)) };
        const parent = opt.reconcile ? archive(sql, ctx.env.PWD).source(opt.reconcile, provider, host, model) : undefined;
        if (parent && index) {
            const pinned = new Set(files.map(f => f.path));
            const modified = new Set([...parent.working.changed, ...parent.approved.changed]);
            for (const path of modified) {
                if (pinned.has(path)) continue;
                const entry = index.get(path);
                if (entry) files.push({ path, content: entry.content });
            }
            files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
        }
        const plan = parent ? reconcile(parent, opt.reconcile, files, baseline) : undefined;
        if (plan && !opt.acceptPlan) { output(plan.preview); return 0; }
        const seed = plan ? plan.accept(opt.acceptPlan, writable, context, opt.prompt) : opt.carry ? continuation(directory.sibling(opt.carry).read(), opt.carry, baseline) : undefined;
        if (opt.exportPatch || opt.review) {
            const saved = store.read();
            if (opt.review) {
                output(reviewSaved(saved, index ? saved.input.files : files, id, baseline, (overlay, approved, dirty) =>
                    verificationStatus(sql, id, ctx.env.PWD, baseline, overlay, approved.get("tsconfig.json")?.content, dirty)));
            } else ctx.stdout.write(exportSaved(saved, index ? saved.input.files : files, paths));
            return 0;
        }
        if (!opt.stdio && !headless && !opt.probe) {
            display("Forge · " + id + " · " + model + " @ " + host + "\nOverlay only · " + paths.length +
                " files · baseline " + baseline.slice(0, 12) + "\n");
            if (!opt.roots.length) {
                display(JSON.stringify(paths) + "\nAllow sending selected files and session data to this endpoint? [y/N] ");
                if (ctx.stdin.read()?.trim() !== "y") return 2;
            }
        }
        let key = local ? "" : ctx.stdin.readSecret(opt.stdio ? "" : "Provider key> ")?.trim();
        if (opt.stdio && !local) {
            check(key && /^Bearer \S+$/.test(key), "missing_key");
            key = key.slice(7);
        }
        check(local || key, "missing_key");
        if (!opt.stdio && !headless && !opt.probe && !opt.line && ctx.env.TERM !== "dumb") {
            const view = screen(model, host, "Overlay  /  " + paths.length + " files  /  " + baseline.slice(0, 10),
                ctx.env.NO_COLOR !== undefined, {
                    version: release, architecture, model,
                    provider: provider === "herding" ? "Herding Sparks" : "OpenAI-compatible",
                    workspace: workspaceName(ctx.env.PWD, ctx.env.HOME),
                    execution: writable.length ? "Supervised" : "Supervised (read-only)"
                }, ctx.stdout);
            if (view.enter()) panel = view;
        }
        let prompt = opt.repairFrom && !resume
            ? claimRepair(sql, opt.repairFrom, id, ctx.env.PWD, baseline, files[0].content) : opt.prompt;
        if (!opt.stdio && !resume && !prompt && !opt.probe) {
            if (panel) {
                prompt = await panel.read(true) ?? "";
                if (!prompt) return 0;
            } else {
                display("Task> ");
                prompt = ctx.stdin.read()?.trim() ?? "";
            }
        } else if (panel && prompt) {
            panel.show("You", prompt);
        }
        check(!/^\/verify(?:\s|$)/.test(prompt.trim()), "verification_requires_idle_session");
        let task = opt.stdio || resume || opt.probe ? undefined : newTask(baseline, prompt);
        for (const note of opt.constraints) task = updateTask(task!, "constraint", note, "");
        const endpoint = (local ? "http://" : "https://") + host;
        if (opt.probe) {
            const probeDeadline = Date.now() + 60000;
            const open = transport(sql, id, host, key!, model, { maxLifeMs: 60000, deadlineAt: () => probeDeadline });
            const meter = new RunUsage();
            void hull.sleep(60000).then(() => stop.cancel());
            await new Compatible(endpoint, model, opt.window, opt.output, open, { meter }).checkSchema(stop);
            output({ host, model, toolProbe: "passed", readinessSchema: "passed", usage: meter.report(), identities: meter.identities });
            return 0;
        }
        const campaign = opt.experiment ? experiment(sql, opt.experiment, model) : undefined;
        if (campaign) {
            const remaining = campaign.balance().ends - Date.now();
            check(remaining > 0, "campaign_expired");
            void hull.sleep(remaining).then(() => stop.cancel());
        }
        const runId = crypto.randomToken(16);
        const qualificationSession = new QualificationSession();
        const credentialFingerprint = key ? encoding.hex.encode(crypto.sha256(key)) : undefined;
        const baseImpl = opt.limits?.rounds ?? Math.max(1, (opt.requests ?? 4) - 1);
        const baseGross = opt.requests ?? 4;
        const baseRepair = Math.max(0, baseGross - 1 - baseImpl);
        const baseCalls = opt.limits?.calls ?? 8;
        const adaptive = opt.adaptiveBudget ? new AdaptiveBudgetController({
            enabled: true,
            baseRequests: baseGross,
            baseImplRequests: baseImpl,
            baseRepairRequests: baseRepair,
            baseToolCalls: baseCalls,
            hardMaxRequests: Math.min(96, baseGross + 3),
            hardMaxImplRequests: Math.min(96, baseImpl + 2),
            hardMaxRepairRequests: Math.max(baseRepair, 2),
            hardMaxToolCalls: Math.min(128, baseCalls + 6),
            hardMaxTokens: 64000,
            hardMaxWallMs: opt.seconds * 1000,
            hardMaxVerifications: 2
        }) : undefined;
        let adaptiveVerifications = 0;
        let activeTurnKind: "impl" | "repair" = "impl";
        let turnStartRequests = 0;
        const segments: Segment[] = [];
        const tokens = opt.tokenBudget === undefined ? undefined : new TokenBudget(opt.tokenBudget);
        let exportBase = files;
        const launcher: StartSession = (input, grants, notify, prior, switched) => {
            if (index && prior) exportBase = prior.input.files;
            const meter = new RunUsage(campaign, opt.requests, tokens);
            const turnDeadline = Date.now() + opt.seconds * 1000;
            const open = transport(sql, id, host, key!, model, {
                maxLifeMs: opt.streamLife * 1000,
                deadlineAt: () => turnDeadline
            });
            const segment = { id, meter, tools: [], errors: 0, dispatchRounds: 0 };
            segments.push(segment);
            const snapshotUsage = () => ({
                usedRequests: meter.identities.length,
                usedToolCalls: segment.tools.length,
                usedTokens: meter.totalTokens,
                usedWallMs: Math.max(0, Date.now() - started),
                usedVerifications: adaptiveVerifications
            });
            const start = projectRuntime(model, {
                limits: opt.limits, index, engineering: opt.engineering,
                remainingRequests: opt.requests ? () => meter.remainingRequests : undefined,
                onRoundEnd: adaptive ? ({ observations }) => {
                    if (activeTurnKind !== "impl") return undefined;
                    const signals = extractAdaptiveSignals(observations);
                    let addRounds = 0, addCalls = 0;
                    // Grant at most one implementation extension per round so multi-file
                    // read batches on easy tasks never burst +2 requests simultaneously.
                    for (const sig of signals) {
                        const decision = adaptive.evaluate(sig, snapshotUsage());
                        if (decision.granted && decision.addedImplRequests > 0) {
                            meter.extendRequestLimit(decision.addedImplRequests, adaptive.config.hardMaxRequests);
                            addRounds += decision.addedImplRequests;
                            addCalls += decision.addedToolCalls;
                            break;
                        }
                    }
                    return addRounds > 0 || addCalls > 0 ? { addRounds, addCalls } : undefined;
                } : undefined,
                onTurnEnd: adaptive ? state => {
                    const snap = snapshotUsage();
                    // Subtract probe(s) executed during the first turn so turnRequestsUsed measures net task requests.
                    const probesThisTurn = activeTurnKind === "impl" && turnStartRequests === 0
                        ? qualificationSession.stats().probesExecuted : 0;
                    const turnTaskReqs = Math.max(0, meter.identities.length - turnStartRequests - probesThisTurn);
                    const outcome = state === "completed" ? "accepted"
                        : state === "cancelled" ? "cancelled"
                        : meter.remainingRequests <= 0 ? "exhausted" : "failed";
                    const settled = adaptive.settlePending(outcome, snap, { kind: activeTurnKind, turnRequestsUsed: turnTaskReqs });
                    if (settled.reclaimedRequests > 0) meter.reclaimUnusedRequestLimit(settled.reclaimedRequests);
                    turnStartRequests = meter.identities.length;
                } : undefined,
                requireFinalTool: opt.requireFinalTool,
                finalBatch: (headless || opt.stdio) && !!opt.limits && opt.batches,
                readLines: opt.readLines, planner: opt.planner, batches: opt.batches, reuse: opt.reuse, experimentalCalls: campaign?.limits.calls, maxOutput: campaign?.limits.output ?? opt.output, taskWindow: opt.window,
                provider: (confirmTarget, tools) => provider === "compatible"
                    ? new Compatible(endpoint, model, opt.window, opt.output, open, { confirmTarget, meter, qualificationSession, credentialFingerprint })
                    : new HerdingSparks(host, tools, undefined, open, { confirmTarget, meter, qualificationSession, credentialFingerprint,
                        maxContext: opt.window, maxOutput: opt.output, reasoningEffort: opt.reasoningEffort })
            });
            const trace = panel?.trace && toolTrace(panel.trace);
            const counters = panel?.activity && activity(meter, opt.window, opt.limits?.calls ?? 8, prior?.events);
            if (counters) panel?.activity?.(counters.read);
            return start(input, grants, event => {
                if (event.type === "state" && event.state === "dispatching") segment.dispatchRounds++;
                notify(event);
                counters?.observe(event);
                trace?.(event);
            }, prior, switched);
        };
        const input = { files, prompt, task, context };
        const session: SessionOptions = {
            timeoutMs: opt.seconds * 1000,
            tasks: true, seed, continuation: opt.repairFrom && resume
                ? saved => claimRepair(sql, opt.repairFrom, id, ctx.env.PWD, baseline, files[0].content, saved)
                : prompt,
            selected(sessionId) { id = sessionId; },
            operation(tool) {
                const segment = segments[segments.length - 1];
                segment.tools.push(tool);
                if (tool.phase !== "completed") segment.errors++;
            }
        };
        const request = { start: launcher, model, input, writable, stop, options: session, store, resume };
        const outcome = opt.stdio ? await serveEditor(request, {
            baseline, read: () => ctx.stdin.read(),
            usage: () => ({
                ...segments[segments.length - 1].meter.report(),
                qualification: qualificationSession.stats(),
                ...(adaptive ? { adaptiveBudget: adaptive.summary() } : {})
            }),
            authorizeRepair: adaptive ? overlayDigest => {
                const seg = segments[segments.length - 1];
                activeTurnKind = "repair";
                turnStartRequests = seg.meter.identities.length;
                adaptiveVerifications++;
                const decision = adaptive.evaluate({
                    kind: "genuine_verification_rejection",
                    overlayDigest,
                    verified: true,
                    accepted: false,
                    verificationAttempt: adaptiveVerifications
                }, {
                    usedRequests: seg.meter.identities.length,
                    usedToolCalls: seg.tools.length,
                    usedTokens: seg.meter.totalTokens,
                    usedWallMs: Math.max(0, Date.now() - started),
                    usedVerifications: adaptiveVerifications
                });
                if (decision.granted && decision.addedRepairRequests > 0) {
                    seg.meter.extendRequestLimit(decision.addedRepairRequests, adaptive.config.hardMaxRequests);
                }
                return { granted: decision.granted, reason: decision.reason, addedRequests: decision.addedRequests };
            } : undefined,
            send(frame) { output(frame); ctx.stdout.flush(); },
            patch: approved => gitPatch(exportBase, approved.patch, approved.digest, paths)
        }) : headless
            ? await headlessSession(request)
            : await interactiveProject(launcher, model, input, writable, stop, {
                ...session, selectedPaths: paths, live: panel?.live, suggestions: panel?.suggestions,
                usage: () => segments[segments.length - 1].meter.report(),
                read() { if (panel) return panel.read(); display("forge> "); return ctx.stdin.read(); },
                show(label, value) {
                    if (panel) return panel.show(label, value);
                    display(label + "  " + (typeof value === "string" ? value : JSON.stringify(value)) + "\n");
                }
            }, store, resume);
        leave();
        if (!outcome) return stop.cancelled ? 130 : 0;
        const { rc: code, answer } = outcome;
        const proposal = code ? undefined : outcome.proposal;
        const receipt = runReceipt(outcome, segments, {
            id, runId, carriedFrom: seed && segments.length === 1 ? opt.carry || opt.reconcile : undefined,
            reuseReads: opt.reuse, planContext: opt.planner, repairFrom: opt.repairFrom || undefined,
            experiment: campaign && { ...campaign.limits, trace: campaign.trace, remaining: campaign.balance() },
            baseline, provider, host, model, elapsedMs: Date.now() - started
        });
        recordRun(sql, receipt);
        if (!opt.stdio) output(headless ? { ...receipt, ...(adaptive ? { adaptiveBudget: adaptive.summary() } : {}), answer, citations: outcome.citations, proposal } : receipt);
        return code;
    } catch (e) {
        leave();
        const exit = stop.cancelled ? 130 : 1;
        const failure = { id, exit, error: e instanceof Fault ? e.message : "workspace_or_runtime_error" };
        if (ctx.args.includes("--stdio")) output({ v: 1, event: "fatal", session: id, error: failure.error, exit });
        else if (ctx.args.includes("--export")) display(JSON.stringify(failure) + "\n");
        else output(failure);
        return exit;
    } finally { leave(); }
}
