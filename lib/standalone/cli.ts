// SPDX-License-Identifier: AGPL-3.0-or-later
import { claimRepair } from "../verification/repair.ts";
import { crypto } from "hull:crypto";
import { Fault, check } from "../protocol/types.ts";
import { Stop } from "../protocol/cancel.ts";
import { printable } from "../interactive.ts";
import { loopback } from "../disclosure/kernel.ts";
import type { Open } from "../providers/chat.ts";
import { Compatible } from "../providers/compatible.ts";
import { projectLauncher } from "../project/gateway.ts";
import { interactiveProject } from "../project/interactive.ts";
import type { StartSession } from "../project/ports.ts";
import type { LiveTurn } from "../project/interactive.ts";
import { ProjectStore } from "../project/store.ts";
import { Snapshot } from "../project/snapshot.ts";
import { review } from "../project/review.ts";
import { gitPatch } from "../project/export.ts";
import { newTask, updateTask } from "../project/task.ts";
import { capture } from "./workspace.ts";
import { RunUsage } from "./usage.ts";
import { options, usage } from "./options.ts";

type Transport = (sql: Hull.DbConnection, id: string, host: string, key: string, model: string) => Open;

export async function run(ctx: Hull.MainContext, sql: Hull.DbConnection, live: LiveTurn, transport: Transport) {
    const stop = new Stop();
    ctx.signal.onabort = () => stop.cancel();
    const started = Date.now();
    const output = (data: unknown) => ctx.stdout.write(JSON.stringify(data) + "\n");
    const display = (s: string) => { ctx.stderr.write(printable(s)); ctx.stderr.flush(); };
    let id = "";
    try {
        if (ctx.args.includes("--help")) { ctx.stdout.write(usage + "\n"); return 0; }
        const opt = options(ctx.args, ctx.env.FORGE_MODEL ?? "");
        const { model, provider, writable, headless } = opt;
        const { files, baseline } = opt.probe ? { files: [], baseline: "" } : capture(opt.roots, writable);
        const paths = files.map(f => f.path);
        if (opt.list) { output({ baseline, paths }); return 0; }
        const host = ctx.env.FORGE_HOST ?? "";
        const local = loopback(host);
        check((local && provider === "compatible") || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host), "invalid_host");
        check(/^[a-zA-Z0-9_][\w./:@-]{0,159}$/.test(model), "invalid_model");
        const origin = JSON.stringify(["forge-v1", ctx.env.PWD, baseline, provider, host]);
        const directory = new ProjectStore(sql, "catalog", origin, model);
        const resume = !!(opt.resume || opt.latest || opt.exportPatch || opt.review);
        id = opt.resume || (resume ? directory.search().entries[0]?.id : crypto.randomToken(16));
        check(id, "no_matching_session");
        const store = directory.sibling(id);
        if (opt.exportPatch || opt.review) {
            const saved = store.read();
            const base = new Snapshot(files);
            const approved = Snapshot.load(saved.approved);
            const result = review(base, approved);
            if (opt.review) {
                output({ id, baseline, approved: result, pending: review(approved, Snapshot.load(saved.working)),
                    task: saved.input.task });
            } else {
                check(!saved.undo.length && result.patch.length, "approval_required");
                ctx.stdout.write(gitPatch(files, result.patch, result.digest, paths));
            }
            return 0;
        }
        if (!headless && !opt.probe) {
            display("Forge · " + id + " · " + model + " @ " + host + "\nOverlay only · " + paths.length +
                " files · baseline " + baseline.slice(0, 12) + "\n");
            if (!opt.roots.length) {
                display(JSON.stringify(paths) + "\nAllow sending selected files and session data to this endpoint? [y/N] ");
                if (ctx.stdin.read()?.trim() !== "y") return 2;
            }
        }
        const key = local ? "" : ctx.stdin.readSecret("Provider key> ")?.trim();
        check(local || key, "missing_key");
        let prompt = opt.repairFrom
            ? claimRepair(sql, opt.repairFrom, id, ctx.env.PWD, baseline, files[0].content) : opt.prompt;
        if (!resume && !prompt && !opt.probe) {
            display("Task> ");
            prompt = ctx.stdin.read()?.trim() ?? "";
        }
        let task = resume || opt.probe ? undefined : newTask(baseline, prompt);
        for (const note of opt.constraints) task = updateTask(task!, "constraint", note, "");
        const endpoint = (local ? "http://" : "https://") + host;
        if (opt.probe) {
            const open = transport(sql, id, host, key!, model);
            const meter = new RunUsage();
            void hull.sleep(60000).then(() => stop.cancel());
            await new Compatible(endpoint, model, opt.window, opt.output, open, { meter }).checkSchema(stop);
            output({ host, model, toolProbe: "passed", readinessSchema: "passed", usage: meter.report() });
            return 0;
        }
        const runId = crypto.randomToken(16);
        const segments: { id: string, meter: RunUsage, tools: unknown[], errors: number }[] = [];
        const launcher: StartSession = (input, grants, notify, prior, switched) => {
            const meter = new RunUsage();
            const open = transport(sql, id, host, key!, model);
            segments.push({ id, meter, tools: [], errors: 0 });
            const start = projectLauncher(host, model, open, {
                meter, maxOutput: opt.output, taskWindow: opt.window,
                provider: provider === "compatible" ? confirmTarget => new Compatible(endpoint, model,
                    opt.window, opt.output, open, { confirmTarget, meter }) : undefined
            });
            return start(input, grants, notify, prior, switched);
        };
        let answer = "", error = "";
        const outcome = await interactiveProject(launcher, model, {
            files, prompt, task, context: { auto: 3, mapTokens: 256, tokens: Math.min(2048, Math.floor(opt.window / 4)) }
        }, writable, stop, {
            tasks: true, selectedPaths: paths, continuation: prompt, live: headless || opt.line ? undefined : live,
            selected(session) { id = session; answer = ""; error = ""; },
            read() {
                if (headless) return null;
                display("forge> ");
                return ctx.stdin.read();
            },
            show(label, value) {
                if (label === "Assistant") answer = String(value);
                if (label === "Tool") {
                    const segment = segments[segments.length - 1];
                    segment.tools.push(value);
                    if ((value as { phase: string }).phase !== "completed") segment.errors++;
                }
                if (label === "Turn failed" || label === "Turn limit reached" || label === "Prompt too long")
                    error = label + " " + String(value);
                if (!headless) display(label + "  " + (typeof value === "string" ? value : JSON.stringify(value)) + "\n");
            }
        }, store, resume);
        const code = outcome.rc || (error ? 1 : 0);
        const proposal = code ? undefined : outcome.proposal;
        const { tools, errors: toolErrors, meter } = segments[segments.length - 1];
        const receipt = { version: 1, id, runId,
            segments: segments.map(s => ({ id: s.id, usage: s.meter.report(), tools: s.tools, toolErrors: s.errors })), baseline, provider, host, model, elapsedMs: Date.now() - started,
            repairFrom: opt.repairFrom || undefined,
            exit: code, error: error || undefined, status: code === 130 ? "cancelled" : code ? "failed" :
                toolErrors ? "completed_with_tool_errors" : "completed", toolErrors,
            usage: meter.report(), verification: "not_run", applied: false, approvedDigest: outcome.result.digest,
            pending: outcome.pending, proposalDigest: proposal?.digest, tools };
        sql.exec("CREATE TABLE IF NOT EXISTS forge_runs_v1 (id TEXT, receipt TEXT)");
        sql.exec("INSERT INTO forge_runs_v1 VALUES (?,?)", [id, JSON.stringify(receipt)]);
        output(headless ? { ...receipt, answer, proposal } : receipt);
        return code;
    } catch (e) {
        const exit = stop.cancelled ? 130 : 1;
        const failure = { id, exit, error: e instanceof Fault ? e.message : "workspace_or_runtime_error" };
        if (ctx.args.includes("--export")) display(JSON.stringify(failure) + "\n");
        else output(failure);
        return exit;
    }
}
