// SPDX-License-Identifier: AGPL-3.0-or-later
import { updateTask } from "./task.ts";
import type { TaskState } from "./task.ts";
import { review } from "./review.ts";
import { progress } from "./events.ts";
import type { Progress } from "./events.ts";
import type { State } from "../protocol/types.ts";
import { check, Fault } from "../protocol/types.ts";
import type { Stop } from "../protocol/cancel.ts";
import type { SessionStore, StartSession } from "./ports.ts";
import { Changes } from "./changes.ts";
import { changedLines } from "./lines.ts";
import { navigate } from "./navigation.ts";
import { toolNames } from "./input.ts";
import { expandPrompt } from "../resources/prompts.ts";

export type LiveTurn = (run: (observe: (event: Progress) => void) => Promise<State>,
    enqueue: (kind: "steering" | "follow", text: string) => void, stop: Stop) => Promise<State>;

type Console = {
    live?: LiveTurn
    tasks?: boolean
    continuation?: string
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
    { result: ReturnType<typeof review>, rc: number, proposal: ReturnType<typeof review>, pending: number } | { store: SessionStore, writable: string[] }
> {
    const prior = resume ? store?.read() : undefined;
    if (store) ui.selected?.(store.id);
    if (prior) input = prior.input;
    else store?.ensureNew();
    let observe: ((event: Progress) => void) | undefined;
    const pendingDisplay: [string, unknown][] = [];
    function show(label: string, value: unknown) {
        if (observe) pendingDisplay.push([label, value]);
        else ui.show(label, value);
    }
    const { prepared, agent, journal, target, select, enqueue } = start(input, writable, e => {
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
    let notice = prior?.notice ?? "";
    function save() {
        if (!store) return;
        store.save({ input: { files: input.files, prompt: input.prompt, context: input.context,
            task: ui.tasks ? input.task : undefined },
            target: target()!, events: journal.history(), ...changes.serialize(), notice });
    }
    let rc = 0;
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
            }, enqueue, stop) : await run();
            observe = undefined;
            for (const [label, value] of pendingDisplay.splice(0)) ui.show(label, value);
            notice = "";
            if (state !== "completed") { rc = stop.cancelled ? 130 : 1; return; }
            if (enabled !== defaults) { select(); enabled = defaults; }
            const pending = changes.complete(before);
            if (pending) ui.show("Pending files · /diff to review", pending);
            save();
        } finally { active = false; }
    }

    const commands = "/tools /skills /prompts /diff /approve /reject /undo /session /compact /quit" + (store ? " /sessions [query] /tree [ID] /fork ID [turn] /resume ID" : "");
    ui.show("Project", { id: store?.id, model, mapped: context.mapped, automatic: context.automatic, omitted: context.omitted, writable });
    ui.show("Commands", commands);
    if (ui.tasks) ui.show("Task", "/task /objective /constraint /decision /evidence /obligation /resolve NUMBER");
    if (!prior) await turn(prepared.prompt);
    else {
        ui.show("Resumed", { id: store?.id, pendingTurns: changes.pendingTurns });
        if (ui.continuation && !switched) await turn(ui.continuation);
    }
    while (!rc && !stop.cancelled) {
        const line = ui.read();
        if (line === null || stop.cancelled) break;
        const text = line.trim();
        if (!text) continue;
        if (text === "/quit" || text === "/q") break;
        if (/^\/(sessions|tree|resume|fork)(?:\s|$)/.test(text)) {
            if (!store) { ui.show("Saved profile required", "forge-hs-project-session"); continue; }
            try {
                const result = navigate(store, text, writable);
                if (result.store) {
                    const paths = ui.selectedPaths;
                    check(!paths || result.writable.every(path => paths.includes(path)), "select_editable_files");
                    return result;
                }
                ui.show(result.label, result.data);
                continue;
            } catch (e) {
                ui.show("Session unavailable", e instanceof Fault ? e.message : "storage_error");
                continue;
            }
        }
        if (ui.tasks && /^\/(task|objective|constraint|decision|evidence|obligation|resolve)(?:\s|$)/.test(text)) {
            const task = input.task as TaskState;
            const field = text.split(/\s/)[0].slice(1);
            if (field !== "task") {
                try { input.task = updateTask(task, field, text.slice(field.length + 1).trim(), review(original, snapshot).digest); }
                catch (e) { ui.show("Task update refused", e instanceof Fault ? e.message : "invalid_note"); continue; }
                save();
            }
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
            for (const { path, before, after } of diff.patch) {
                const { removed, added, ...range } = changedLines(before ?? "", after);
                ui.show(before === null ? "Create" : "Modify", { path, ...range });
                for (const line of removed) ui.show("-", line);
                for (const line of added) ui.show("+", line);
            }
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
    return { rc: stop.cancelled ? 130 : rc, result: changes.result(),
        proposal: review(original, snapshot), pending: changes.pendingTurns };
}
