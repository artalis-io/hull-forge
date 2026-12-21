// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Composer } from "./composer.ts";
import type { CompletionSource } from "./presentation.ts";
import { verificationPrefixes } from "../verification/commands.ts";

type Mode = "initial" | "idle" | "active";
type Suggestion = { value: string, detail: string };
const help: Record<string, string> = {
    help: "List session commands", status: "Session and current work", diff: "Review pending edits",
    files: "List changed files", usage: "Tokens and remaining turns", task: "Show task state",
    context: "Inspect context selection", tools: "Inspect or select tools", compact: "Summarize history",
    session: "Current session", sessions: "Browse saved sessions", tree: "Show session tree",
    resume: "Open session by ID", pick: "Open listed session by number", fork: "Fork from a session",
    next: "Next changed file", prev: "Previous changed file", undo: "Undo last editing turn",
    approve: "Approve reviewed changes", reject: "Discard pending changes", quit: "Exit Forge",
    progress: "Show engineering progress", verify: "External verification", skills: "List skills",
    prompts: "List templates", locate: "Find a symbol", definition: "Find declarations",
    references: "Find symbol uses", callers: "Find possible callers", impact: "Find affected files",
    dependencies: "Inspect file imports", instructions: "Show applicable guidance", plan: "View or add a step",
    objective: "Set the task goal", constraint: "Add a constraint", decision: "Record a decision",
    evidence: "Record evidence", obligation: "Add an open check", resolve: "Resolve check by number",
    done: "Complete step by number", reopen: "Reopen step by number", blocked: "Record a blocker",
    unblock: "Clear blocker", follow: "Queue a follow-up"
};
const needsArgument = new Set("pick resume fork locate definition references callers impact dependencies instructions objective constraint decision evidence obligation resolve done reopen blocked follow".split(" "));
const starters = [
    "Give me a quick summary of this project.",
    "Explain the architecture and identify the main entry points.",
    "Review the selected files for correctness and missing tests."
];

function choices(text: string, mode: Mode, source?: CompletionSource): Suggestion[] {
    if (!text && mode !== "active") return starters.map(value => ({ value, detail: "" }));
    if (!text.startsWith("/")) return [];
    const space = text.indexOf(" ");
    if (space >= 0) {
        const name = text.slice(1, space);
        if (mode !== "idle" || !source?.commands.includes(name)) return [];
        const values = ["diff", "approve", "reject"].includes(name) ? source.pending()
            : ["instructions", "impact", "dependencies"].includes(name) ? source.paths
            : name === "verify" ? verificationPrefixes : name === "tools" ? ["reset"] : [];
        const prefix = text.slice(space + 1);
        return values.filter(arg => arg.startsWith(prefix) && arg !== prefix && (name === "verify" || arg === arg.trim()))
            .map(arg => ({ value: "/" + name + " " + arg, detail: "" }));
    }
    if (mode === "initial" && text === "/") return [...choices("", mode), { value: "/quit", detail: help.quit }];
    const names = mode === "active" ? ["follow"] : mode === "initial" ? ["quit"] : source?.commands ?? [];
    const prefix = text.slice(1).toLowerCase();
    return names.filter(name => name.startsWith(prefix)).map(name => ({
        value: "/" + name + (needsArgument.has(name) ? " " : ""),
        detail: help[name] ?? (name.startsWith("skill:") ? "Use project skill" : "Expand project prompt")
    }));
}

// Completion only edits the composer. The session owns all dispatch and approval.
export class Completion {
    private source?: CompletionSource;
    private items: Suggestion[] = [];
    private selected = 0;
    private draft?: string;
    private mode?: Mode;
    setSource(source: CompletionSource) {
        this.source = source;
        this.dismiss();
    }
    dismiss() {
        this.items = [];
        this.draft = undefined;
    }
    refresh(input: Composer, mode: Mode, explicit = false) {
        this.dismiss();
        if (input.right || (!input.text && !explicit)) return;
        this.items = choices(input.text, mode, this.source);
        this.draft = input.text;
        this.mode = mode;
        this.selected = 0;
    }
    visible(mode: Mode, height: number) {
        if (this.mode !== mode) this.dismiss();
        const first = Math.max(0, this.selected - height + 1);
        return this.items.slice(first, first + height).map((item, i) => ({
            ...item, selected: first + i === this.selected, index: first + i + 1, total: this.items.length
        }));
    }
    key(name: string, input: Composer, mode: Mode) {
        if (input.text !== this.draft || mode !== this.mode || input.right) this.dismiss();
        if (name === "tab" && !this.items.length) {
            this.refresh(input, mode, true);
            return true;
        }
        if (!this.items.length) return false;
        if (name === "up" || name === "down") {
            this.selected = (this.selected + (name === "up" ? -1 : 1) + this.items.length) % this.items.length;
            return true;
        }
        if (name === "escape") { this.dismiss(); return true; }
        if (name !== "tab") return false;
        const value = this.items[this.selected].value;
        input.reset();
        input.insert(value);
        this.dismiss();
        if (value.endsWith(" ")) this.refresh(input, mode);
        return true;
    }
}
