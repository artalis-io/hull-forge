// SPDX-License-Identifier: AGPL-3.0-or-later
import { printable } from "../interactive.ts";
import { copper, green, muted, red, wrap } from "./display.ts";
import { toolText } from "./tool-trace.ts";
import type { ToolTrace } from "./tool-trace.ts";
import type { Span } from "./display.ts";
import { markdown } from "./markdown.ts";

type Row = Span & { answer?: boolean, spans?: Span[], tool?: ToolTrace };

export function message(label: string, value: unknown): Row {
    if (label === "Assistant" && typeof value === "string") return { text: value, answer: true };
    const diff = label === "+" || label === "-";
    const color = label === "+" ? green : label === "-" || /fail|refused/i.test(label) ? red :
        label === "You" ? copper : undefined;
    const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    return { text: printable(label + (diff ? " " : "  ") + body), color };
}

export class Transcript {
    private entries: Row[] = [];
    private width = 0;
    private lines: Row[] = [];
    private characters = 0;
    private running = new Map<string, Row>();
    private reveal = false;
    clear() {
        this.entries = [];
        this.running.clear();
        this.reveal = false;
        this.characters = 0;
        this.width = 0;
    }
    add(row: Row) {
        this.characters += row.text.length;
        this.entries.push(row);
        this.width = 0;
    }
    trace(tool: ToolTrace) {
        const row = this.running.get(tool.id) ?? { text: "" };
        if (!this.running.has(tool.id)) this.add(row);
        this.characters -= row.text.length;
        row.tool = tool;
        row.text = toolText(tool, false);
        this.characters += row.text.length;
        row.color = tool.phase === "completed" ? muted : tool.phase === "started" ? copper : red;
        if (tool.phase === "started") this.running.set(tool.id, row);
        else this.running.delete(tool.id);
        this.width = 0;
    }
    togglePatterns() {
        this.width = 0;
        return this.reveal = !this.reveal;
    }
    // Trim only between exchanges so one large review remains scrollable.
    trim() {
        if (this.characters > 262144) {
            this.clear();
            this.add({ text: "Earlier output cleared from view. Use /diff to review changes again." });
        }
    }
    view(width: number) {
        if (width !== this.width) {
            this.lines = this.entries.flatMap<Row>(row => row.answer
                ? markdown(row.text, width).map(spans => ({ spans, text: spans.map(s => s.text).join("") }))
                : wrap(row.tool ? toolText(row.tool, this.reveal) : row.text, width).map(text => ({ color: row.color, text })));
            this.width = width;
        }
        return this.lines;
    }
}
