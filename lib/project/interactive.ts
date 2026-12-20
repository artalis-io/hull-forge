// SPDX-License-Identifier: AGPL-3.0-or-later
import { budgetBoundary } from "../sessions/recovery.ts";
import { exchange, externalStatus, repairHandoff } from "../verification/external.ts";
import { Browser } from "./browsing.ts";
import type { Exchange } from "../verification/external.ts";
import { updateTask } from "./task.ts";
import type { TaskState } from "./task.ts";
import { inspect } from "./inspection.ts";
import { review } from "./review.ts";
import { progress } from "./events.ts";
import type { Progress } from "./events.ts";
import type { State } from "../protocol/types.ts";
import { check, Fault } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import type { Checkpoint, SessionStore, StartSession } from "./ports.ts";
import { Changes } from "./changes.ts";
import { changedLines } from "./lines.ts";
import { navigate } from "./navigation.ts";
import { inspections, toolNames } from "./input.ts";
import { expandPrompt } from "../resources/prompts.ts";

export type LiveTurn = (run: (observe: (event: Progress) => void) => Promise<State>,
    enqueue: (kind: "steering" | "follow", text: string) => void, stop: Stop, usage?: Console["usage"]) => Promise<State>;

type Console = {
    live?: LiveTurn
    tasks?: boolean
    seed?: Checkpoint
    usage?(): { input: number, output: number, unreported: number, requests: number }
    continuation?: string | ((saved: Checkpoint) => string)
    selected?(id: string): void
    selectedPaths?: readonly string[]
    read(): string | null
    show(label: string, value: unknown): void
}

export async function interactiveProject(start: StartSession, model: string, input: Record<string, unknown>,
    writable: string[], stop: Stop, ui: Console, store?: SessionStore, resume = false) {
    let switched = false;
    for (;;) {
        const next = await session(start, model, input, writable, stop, ui, store, resume, switched);
        if ("result" in next) return next;
        store = next.store;
        writable = next.writable;
        resume = true;
        switched = true;
    }
}

async function session(start: StartSession, model: string, input: Record<string, unknown>,
    writable: string[], stop: Stop, ui: Console, store?: SessionStore, resume = false, switched = false): Promise<
    { progress?: Record<string, number | string>, result: ReturnType<typeof review>, suspended: boolean, rc: number, proposal: ReturnType<typeof review>, pending: number } | { store: SessionStore, writable: string[] }
> {
    const prior = resume ? store?.read() : ui.seed;
    if (store) ui.selected?.(store.id);
    if (prior) input = prior.input;
    if (!resume) store?.ensureNew();
    let observe: ((event: Progress) => void) | undefined;
    const pendingDisplay: [string, unknown][] = [];
    function show(label: string, value: unknown) {
        if (observe) pendingDisplay.push([label, value]);
        else ui.show(label, value);
    }
    const { prepared, agent, journal, target, select, enqueue, observations, contextPlan } = start(input, writable, e => {
        if (observe) {
            const item = progress(e);
            if (item) observe(item);
        }
        if (e.type === "operation" && ["completed", "denied", "failed"].includes(e.phase))
            show("Tool", { name: e.name, phase: e.phase, reason: e.reason });
        if (e.type === "message" && e.message.role === "assistant" && e.message.content)
            show("Assistant", e.message.content);
        if (e.type === "state" && e.state === "failed") show("Turn failed", e.code);
    }, prior, switched);
    const { original, snapshot, context, catalog } = prepared;
    const changes = new Changes(original, snapshot, prior);
    let external = prior?.input.external as Exchange | undefined;
    let notice = prior?.notice ?? "";
    let suspended = prior?.events.findLast(e => e.type === "state")?.suspended === true;
    function save(events = journal.history()) {
        if (!store) return;
        store.save({ input: { files: input.files, prompt: input.prompt, context: input.context,
            carriedFrom: input.carriedFrom, external, task: ui.tasks ? input.task : undefined, observations: observations?.save() },
            target: target()!, events, ...changes.serialize(), notice });
    }
    let rc = 0;
    let notices = observations?.summary().reassessments ?? 0;
    const defaults = select();
    let enabled = defaults;
    async function turn(prompt: string) {
        if (!agent.remainingTurns) { ui.show("Turn limit reached", 16); return; }
        if (prompt.length + notice.length > 8192) { ui.show("Prompt too long", 8192 - notice.length); return; }
        const before = changes.begin();
        let active = true;
        void hull.sleep(180000).then(() => { if (active) stop.cancel(); });
        try {
            const run = () => agent.run(notice + prompt, model, stop);
            const state = ui.live ? await ui.live(listener => {
                observe = listener;
                return run();
            }, enqueue, stop, ui.usage) : await run();
            observe = undefined;
            for (const [label, value] of pendingDisplay.splice(0)) ui.show(label, value);
            notice = "";
            suspended = false;
            if (state !== "completed") {
                rc = stop.cancelled ? 130 : 1;
                if (state === "failed" && !stop.cancelled && ui.tasks && store && target()) {
                    const events = journal.history();
                    const end = events.at(-1);
                    if (end?.type === "state" && budgetBoundary(events)) {
                        changes.complete(before);
                        end.suspended = true;
                        notice = "Prior attempt exhausted its budget. Check the current overlay before continuing.\n";
                        save(events);
                        suspended = true;
                        ui.show("Budget suspended", { id: store.id, reason: end.code });
                    }
                }
                return;
            }
            if (enabled !== defaults) { select(); enabled = defaults; }
            const pending = changes.complete(before);
            if (pending) ui.show("Pending files · /diff to review", pending);
            save();
        } finally {
            active = false;
            const summary = observations?.summary();
            if (summary && summary.reassessments > notices) {
                notices = summary.reassessments;
                ui.show("Reassess strategy", "Three consecutive repeated observations. Review the current diff and remaining obligations before continuing.");
            }
        }
    }

    function displayDiff(patch: ReturnType<typeof review>["patch"]) {
        for (const { path, before, after } of patch) {
            const { removed, added, ...range } = changedLines(before ?? "", after);
            ui.show(before === null ? "Create" : "Modify", { path, ...range });
            for (const line of removed) ui.show("-", line);
            for (const line of added) ui.show("+", line);
        }
    }

    const browser = new Browser();
    const commands = "/tools /skills /prompts /diff /approve /reject /undo /session /compact /quit" +
        (ui.tasks ? " /status /context /diff PATH /next /prev /pick N /verify repair OP /" + inspections.join(" /") : "") +
        (store ? " /sessions [query] /tree [ID] /fork ID [turn] /resume ID" : "");
    ui.show("Project", { id: store?.id, model, mapped: context.mapped, automatic: context.automatic, omitted: context.omitted, writable });
    ui.show("Commands", commands);
    if (ui.tasks) ui.show("Task", "/task /objective /constraint /decision /evidence /obligation /resolve NUMBER /plan [STEP] /done N /reopen N /blocked REASON /unblock /progress /verify [export RECIPE | import JSON]");
    if (!prior) await turn(prepared.prompt);
    else {
        ui.show(resume ? "Resumed" : "Continued task", { id: store?.id, pendingTurns: changes.pendingTurns });
        if (ui.continuation && !switched)
            await turn(typeof ui.continuation === "string" ? ui.continuation : ui.continuation(prior));
    }
    while (!rc && !stop.cancelled) {
        const line = ui.read();
        if (line === null || stop.cancelled) break;
        let text = line.trim();
        if (!text) continue;
        if (text === "/quit" || text === "/q") break;
        if (ui.tasks && /^\/pick(?:\s|$)/.test(text)) {
            try { text = "/resume " + browser.pick(text.slice(5).trim()); }
            catch { ui.show("Select a listed session", "/sessions then /pick N (read-only)"); continue; }
        }
        if (/^\/(sessions|tree|resume|fork)(?:\s|$)/.test(text)) {
            if (!store) { ui.show("Saved profile required", "forge-hs-project-session"); continue; }
            try {
                const result = navigate(store, text, writable);
                if (result.store) {
                    const paths = ui.selectedPaths;
                    check(!paths || result.writable.every(path => paths.includes(path)), "select_editable_files");
                    return result;
                }
                if (ui.tasks && result.data && "entries" in result.data) {
                    ui.show(result.label, browser.sessions(result.data));
                    ui.show("Resume read-only", "/pick N");
                } else ui.show(result.label, result.data);
                continue;
            } catch (e) {
                ui.show("Session unavailable", e instanceof Fault ? e.message : "storage_error");
                continue;
            }
        }
        if (ui.tasks && text === "/context") {
            const c = prepared.context;
            ui.show("Project context", { guidance: c.guidance, automatic: c.automatic, omitted: c.omitted, mapped: c.mapped,
                estimatedTokens: c.estimatedTokens, plan: contextPlan?.() ?? "disabled" });
            continue;
        }
        const command = text.split(/\s/, 1)[0];
        const query = ui.tasks && inspections.find(name => command === "/" + name);
        if (query) {
            try { ui.show("Overlay " + query, inspect(snapshot, query, text.slice(query.length + 1).trim())); }
            catch (e) { ui.show("Inspection refused", e instanceof Fault ? e.message : "invalid_query"); }
            continue;
        }
        if (ui.tasks && text === "/status") {
            const task = input.task as TaskState;
            const pending = changes.preview().patch;
            const approved = changes.result();
            ui.show("Session", { id: store?.id, model, turnsLeft: agent.remainingTurns, suspended,
                objective: task.objective, segmentUsage: ui.usage?.(),
                blocker: task.blocker, next: task.steps?.find(step => !step.done)?.text,
                obligations: task.obligations.length, approvedFiles: approved.patch.length,
                external: externalStatus(external, { session: store?.id ?? "", baseline: task.baseline,
                    overlay: approved.digest }, !!pending.length) });
            for (const { path, before, after } of pending) {
                const delta = changedLines(before ?? "", after);
                ui.show("Pending span", { path, first: delta.firstChangedLine,
                    beforeLines: delta.removed.length, afterLines: delta.added.length });
            }
            if (pending.length) ui.show("Review all files", "/diff then /approve");
            continue;
        }
        if (ui.tasks && (text === "/next" || text === "/prev")) {
            const file = browser.step(changes.preview().patch, text === "/next");
            if (file) displayDiff([file]);
            ui.show(file ? "Preview only" : "No pending edits", "Use /diff to review all files");
            continue;
        }
        if (ui.tasks && /^\/diff\s/.test(text)) {
            const path = text.slice(6).trim();
            const file = changes.preview().patch.find(item => item.path === path);
            if (file) displayDiff([file]);
            ui.show(file ? "Preview only" : "No pending edit for this path", "Use /diff to review all files");
            continue;
        }
        if (ui.tasks && /^\/verify(?:\s|$)/.test(text)) {
            const scope = { session: store?.id ?? "", baseline: (input.task as TaskState).baseline,
                overlay: changes.result().digest };
            const pending = changes.pendingTurns > 0;
            if (text.startsWith("/verify repair ")) {
                let handoff;
                try {
                    check(store && agent.remainingTurns && writable.length, "saved_turn_and_write_grant_required");
                    handoff = repairHandoff(external, scope, pending, text.slice(15).trim());
                } catch (e) {
                    ui.show("Verification refused", e instanceof Fault ? e.message : "invalid_handoff");
                    continue;
                }
                external = handoff.saved;
                save();
                await turn(handoff.prompt);
                continue;
            }
            if (text !== "/verify") {
                try { external = exchange(external, scope, pending, text.slice(8).trim()); }
                catch (e) { ui.show("Verification refused", e instanceof Fault ? e.message : "invalid_report"); continue; }
                save();
            }
            ui.show("External verification (untrusted)", { status: externalStatus(external, scope, pending), ...external });
            if (!external?.handedOff && externalStatus(external, scope, pending) === "reported_failure")
                ui.show("Send diagnostic to the session provider for one repair turn", "/verify repair " + external!.request.operation);
            continue;
        }
        if (ui.tasks && /^\/(task|objective|constraint|decision|evidence|obligation|resolve|plan|done|reopen|blocked|unblock|progress)(?:\s|$)/.test(text)) {
            const task = input.task as TaskState;
            const field = text.split(/\s/)[0].slice(1);
            if (field !== "task" && field !== "progress" && text !== "/plan") {
                try { input.task = updateTask(task, field, text.slice(field.length + 1).trim(), review(original, snapshot).digest); }
                catch (e) { ui.show("Task update refused", e instanceof Fault ? e.message : "invalid_note"); continue; }
                if (field === "resolve") observations?.resolve(task.obligations[Number(text.slice(field.length + 1).trim()) - 1]);
                save();
            }
            const current = input.task as TaskState;
            ui.show("Progress", { ...observations?.summary(), suspended, pending: changes.pendingTurns,
                revision: review(original, snapshot).digest, blocker: current.blocker,
                steps: current.steps?.map((step, i) => ({ number: i + 1, ...step })) });
            ui.show("Task state", input.task);
            continue;
        }
        if (text === "/tools" || text.startsWith("/tools ")) {
            try {
                const value = text.slice(6).trim();
                if (value) enabled = value === "reset" ? select() : select(toolNames(value));
                ui.show("Tools", { enabled, defaults });
            } catch { ui.show("Invalid tool selection", defaults); }
            continue;
        }
        switch (text) {
        case "/compact": {
            let active = true;
            void hull.sleep(180000).then(() => { if (active) stop.cancel(); });
            let compacted = false;
            try { compacted = await agent.compact(model, stop); }
            catch (e) { ui.show("Compaction failed", e instanceof Fault ? e.message : "provider_failed"); break; }
            finally { active = false; }
            if (compacted) save();
            ui.show("Compacted", compacted);
            break;
        }
        case "/skills":
            ui.show("Skills", { skills: catalog.skills, advertised: prepared.context.advertised, diagnostics: catalog.diagnostics });
            break;
        case "/prompts":
            ui.show("Prompts", catalog.prompts);
            break;
        case "/help":
            ui.show("Commands", commands);
            break;
        case "/session":
            ui.show("Session", { id: store?.id, model, turnsLeft: agent.remainingTurns, pendingTurns: changes.pendingTurns });
            break;
        case "/diff": {
            const diff = changes.inspect();
            displayDiff(diff.patch);
            ui.show("Pending patch", { files: diff.patch.length, digest: diff.digest });
            break;
        }
        case "/approve": {
            const diff = changes.approve(writable);
            if (diff.status === "empty") { ui.show("Nothing pending", 0); break; }
            if (diff.status === "unreviewed") { ui.show("Review first", "/diff"); break; }
            if (diff.status === "denied") { ui.show("Approval requires fresh write grants", "/diff"); break; }
            save();
            ui.show(store ? "Approved and saved" : "Approved in memory", diff.digest);
            break;
        }
        case "/reject":
        case "/undo": {
            const pendingFiles = changes.rollback(text === "/undo" ? "undo" : "reject");
            if (pendingFiles === undefined) { ui.show("Nothing pending", 0); break; }
            notice = "The operator rolled back snapshot edits. Read current files before relying on earlier results.\n";
            save();
            ui.show(text === "/undo" ? "Undid last editing turn" : "Rejected pending patch",
                { pendingFiles });
            break;
        }
        default: {
            let prompt;
            try { prompt = expandPrompt(original, text, catalog); }
            catch (e) { ui.show("Invalid prompt", e instanceof Fault ? e.message : "invalid_prompt"); break; }
            await turn(prompt);
        }
        }
    }
    if (changes.pendingTurns) ui.show(store ? "Saved pending turns" : "Discarding unapproved turns", changes.pendingTurns);
    return { progress: observations?.summary(), suspended, rc: stop.cancelled ? 130 : rc, result: changes.result(),
        proposal: review(original, snapshot), pending: changes.pendingTurns };
}
