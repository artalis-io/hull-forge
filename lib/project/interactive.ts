// SPDX-License-Identifier: AGPL-3.0-or-later
import { checkCommand } from "../verification/commands.ts";
import { pendingFiles, contextSummary } from "./presentation.ts";
import { Browser } from "./browsing.ts";
import type { Progress } from "./events.ts";
import type { State } from "../protocol/types.ts";
import { check, Fault } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import type { SessionStore, StartSession } from "./ports.ts";
import { openSession } from "./session.ts";
import type { Notice, SessionOptions } from "./session.ts";
import { changedLines } from "./lines.ts";
import { navigate } from "./navigation.ts";
import { inspections, toolNames } from "./input.ts";
import type { CompletionSource } from "./presentation.ts";

export type LiveTurn = (run: (observe: (event: Progress) => void) => Promise<State>,
    enqueue: (kind: "steering" | "follow", text: string) => void, stop: Stop, usage?: Console["usage"]) => Promise<State>;

type Console = SessionOptions & {
    suggestions?(source: CompletionSource): void
    live?: LiveTurn
    usage?(): { input: number, output: number, unreported: number, requests: number }
    selectedPaths?: readonly string[]
    read(): string | null | Promise<string | null>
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

function render(ui: Console, event: Notice) {
    switch (event.kind) {
    case "operation": return ui.show("Tool", event.operation);
    case "answer": return ui.show("Assistant", event.content);
    case "citations": return ui.show("Source checks", event.report.items.map(c =>
        c.status + "  " + c.path + (c.line === undefined ? "" : ":" + c.line + (c.end === c.line ? "" : "-" + c.end)) +
        "  " + c.reason.replaceAll("_", " ")).join("\n") + (event.report.truncated ? "\nMore references unchecked" : ""));
    case "failure": return ui.show("Turn failed", event.code);
    case "refused": return ui.show(event.code === "turn_limit" ? "Turn limit reached" : "Prompt too long", event.limit);
    case "suspended": return ui.show("Budget suspended", { id: event.id, reason: event.reason });
    case "pending": return ui.show("Pending files · /diff to review", event.files);
    case "reassess": return ui.show("Reassess strategy", "Three consecutive repeated observations. Review the current diff and remaining obligations before continuing.");
    }
}

async function session(start: StartSession, model: string, input: Record<string, unknown>,
    writable: string[], stop: Stop, ui: Console, store?: SessionStore, resume = false, switched = false) {
    const queue: Notice[] = [];
    let streaming = false;
    const api = openSession({ start, model, input, writable, stop, options: ui, store, resume, switched }, {
        notify: event => streaming ? queue.push(event) : render(ui, event),
        drive: ui.live && (async (run, enqueue, signal) => {
            streaming = true;
            try { return await ui.live!(run, enqueue, signal, ui.usage); }
            finally {
                streaming = false;
                for (const event of queue.splice(0)) render(ui, event);
            }
        })
    });
    const { context, catalog } = api.workspace;
    function displayDiff(patch: ReturnType<typeof api.changes.preview>) {
        for (const { path, before, after } of patch) {
            const { removed, added, ...range } = changedLines(before ?? "", after);
            ui.show(before === null ? "Create" : "Modify", { path, ...range });
            for (const line of removed) ui.show("-", line);
            for (const line of added) ui.show("+", line);
        }
    }

    const browser = new Browser();
    const commands = "/tools /skills /prompts /diff /approve [PATH] /reject [PATH] /undo /session /compact /quit" +
        (ui.tasks ? " /status /files /usage /context /diff PATH /next /prev /pick N /verify repair OP /" + inspections.join(" /") : "") +
        (store ? " /sessions [query] /tree [ID] /fork ID [turn] /resume ID" : "");
    ui.show("Project", { id: store?.id, model, mapped: context.mapped, automatic: context.automatic, omitted: context.omitted, writable });
    ui.show("Commands", commands);
    const taskCommands = ui.tasks ? "/task /objective /constraint /decision /evidence /obligation /resolve NUMBER /plan [STEP] /done N /reopen N /blocked REASON /unblock /progress /verify [export RECIPE | import JSON]" : "";
    if (taskCommands) ui.show("Task", taskCommands);
    ui.suggestions?.({
        commands: [...new Set(["help", ...Array.from((commands + " " + taskCommands).matchAll(/(?:^| )\/([\w-]+)/g), m => m[1]),
            ...catalog.prompts.map(p => "prompt:" + p.name), ...catalog.skills.map(s => "skill:" + s.name)])],
        paths: ui.selectedPaths ?? [],
        pending: () => api.changes.preview().map(file => file.path)
    });
    if (resume || ui.seed)
        ui.show(resume ? "Resumed" : "Continued task", { id: store?.id, pendingTurns: api.changes.pendingTurns });
    await api.begin();
    while (!api.closed) {
        const line = await ui.read();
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
        if (/^\/(approve|reject)\s/.test(text)) {
            const action = text.startsWith("/approve") ? "approve" : "reject";
            const path = text.slice(action.length + 1).trim();
            try { ui.show("File decision", { path, ...api.changes.decide(path, action) }); }
            catch (e) {
                if (api.closed || !(e instanceof Fault)) throw e;
                ui.show("File decision refused", e.message);
            }
            continue;
        }
        if (ui.tasks && text === "/context") {
            ui.show("Project context", contextSummary(api.workspace));
            continue;
        }
        const command = text.split(/\s/, 1)[0];
        const query = ui.tasks && inspections.find(name => command === "/" + name);
        if (query) {
            try { ui.show("Overlay " + query, api.workspace.inspect(query, text.slice(query.length + 1).trim())); }
            catch (e) { ui.show("Inspection refused", e instanceof Fault ? e.message : "invalid_query"); }
            continue;
        }
        if (ui.tasks && text === "/usage") {
            ui.show("Provider usage", { ...ui.usage?.(), estimatedProjectTokens: api.workspace.context.estimatedTokens,
                turnsLeft: api.turns.turnsLeft });
            continue;
        }
        if (ui.tasks && text === "/files") {
            ui.show("Pending files", pendingFiles(api.changes));
            continue;
        }
        if (ui.tasks && text === "/status") {
            const task = api.tasks.read();
            const pending = pendingFiles(api.changes);
            const approved = api.result().result;
            ui.show("Session", { id: store?.id, model, turnsLeft: api.turns.turnsLeft, suspended: api.turns.suspended,
                objective: task.objective, segmentUsage: ui.usage?.(),
                blocker: task.blocker, next: task.steps?.find(step => !step.done)?.text,
                obligations: task.obligations.length, approvedFiles: approved.patch.length,
                external: api.checks.read().status });
            for (const file of pending) ui.show("Pending span", { path: file.path, first: file.firstChangedLine,
                beforeLines: file.removedLines, afterLines: file.addedLines });
            if (pending.length) ui.show("Review all files", "/diff then /approve");
            continue;
        }
        if (ui.tasks && (text === "/next" || text === "/prev")) {
            const file = browser.step(api.changes.preview(), text === "/next");
            if (file) displayDiff([file]);
            ui.show(file ? "Preview only" : "No pending edits", "Use /diff to review all files");
            continue;
        }
        if (ui.tasks && /^\/diff\s/.test(text)) {
            const path = text.slice(6).trim();
            const file = api.changes.preview().find(item => item.path === path);
            if (file) displayDiff([file]);
            ui.show(file ? "Preview only" : "No pending edit for this path", "Use /diff to review all files");
            continue;
        }
        if (ui.tasks && /^\/verify(?:\s|$)/.test(text)) {
            if (text.startsWith("/verify repair ")) {
                let attempt;
                try { attempt = api.checks.repair(text.slice(15).trim()); }
                catch (e) {
                    if (api.closed || !(e instanceof Fault)) throw e;
                    ui.show("Verification refused", e.message);
                    continue;
                }
                await attempt;
                continue;
            }
            if (text !== "/verify") {
                try { api.checks.verify(checkCommand(text.slice(8).trim())); }
                catch (e) {
                    if (api.closed || !(e instanceof Fault)) throw e;
                    ui.show("Verification refused", e.message);
                    continue;
                }
            }
            const external = api.checks.read();
            ui.show("External verification (untrusted)", external);
            if (!external.handedOff && external.status === "reported_failure")
                ui.show("Send diagnostic to the session provider for one repair turn", "/verify repair " + external.request!.operation);
            continue;
        }
        if (ui.tasks && /^\/(task|objective|constraint|decision|evidence|obligation|resolve|plan|done|reopen|blocked|unblock|progress)(?:\s|$)/.test(text)) {
            const field = text.split(/\s/)[0].slice(1);
            if (field !== "task" && field !== "progress" && text !== "/plan") {
                try { api.tasks.update(field, text.slice(field.length + 1).trim()); }
                catch (e) {
                    if (api.closed || !(e instanceof Fault)) throw e;
                    ui.show("Task update refused", e.message);
                    continue;
                }
            }
            const current = api.tasks.read(), result = api.result();
            ui.show("Progress", { ...result.progress, suspended: api.turns.suspended, pending: api.changes.pendingTurns,
                revision: result.proposal.digest, blocker: current.blocker,
                steps: current.steps?.map((step, i) => ({ number: i + 1, ...step })) });
            ui.show("Task state", current);
            continue;
        }
        if (text === "/tools" || text.startsWith("/tools ")) {
            try {
                const value = text.slice(6).trim();
                ui.show("Tools", api.turns.tools(value === "reset" ? null : value ? toolNames(value) : undefined));
            } catch { ui.show("Invalid tool selection", api.turns.tools().defaults); }
            continue;
        }
        switch (text) {
        case "/compact": {
            try { ui.show("Compacted", await api.turns.compact()); }
            catch (e) {
                if (api.closed) throw e;
                ui.show("Compaction failed", e instanceof Fault ? e.message : "provider_failed");
            }
            break;
        }
        case "/skills":
            ui.show("Skills", { skills: catalog.skills, advertised: api.workspace.context.advertised, diagnostics: catalog.diagnostics });
            break;
        case "/prompts":
            ui.show("Prompts", catalog.prompts);
            break;
        case "/help":
            ui.show("Commands", commands);
            break;
        case "/session":
            ui.show("Session", { id: store?.id, model, turnsLeft: api.turns.turnsLeft, pendingTurns: api.changes.pendingTurns });
            break;
        case "/diff": {
            const diff = api.changes.review();
            displayDiff(diff.patch);
            ui.show("Pending patch", { files: diff.patch.length, digest: diff.digest });
            break;
        }
        case "/approve": {
            const diff = api.changes.approve();
            if (diff.status === "empty") { ui.show("Nothing pending", 0); break; }
            if (diff.status === "unreviewed") { ui.show("Review first", "/diff"); break; }
            if (diff.status === "denied") { ui.show("Approval requires fresh write grants", "/diff"); break; }
            ui.show(store ? "Approved and saved" : "Approved in memory", diff.digest);
            break;
        }
        case "/reject":
        case "/undo": {
            const pendingFiles = api.changes.rollback(text === "/undo" ? "undo" : "reject");
            if (pendingFiles === undefined) { ui.show("Nothing pending", 0); break; }
            ui.show(text === "/undo" ? "Undid last editing turn" : "Rejected pending patch",
                { pendingFiles });
            break;
        }
        default: {
            let prompt;
            try { prompt = api.workspace.expand(text); }
            catch (e) { ui.show("Invalid prompt", e instanceof Fault ? e.message : "invalid_prompt"); break; }
            await api.turns.submit(prompt);
        }
        }
    }
    if (api.changes.pendingTurns) ui.show(store ? "Saved pending turns" : "Discarding unapproved turns", api.changes.pendingTurns);
    return api.result();
}
