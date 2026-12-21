// SPDX-License-Identifier: AGPL-3.0-or-later
import { printable } from "../interactive.ts";

export const banner = [
    "    +   *     #####   ###   ####    ####  #####",
    "  .   *   +   #      #   #  #   #  #      #",
    " __________   ####   #   #  ####   #  ##  ####",
    " \\____  __/   #      #   #  #  #   #   #  #",
    "    /____\\    #       ###   #   #   ###   #####"
];
export const colors = [0xffda83, 0xffb354, 0xff894b, 0xff6262, 0xe96798];
export const accent = 0x49bdbc;
export const gold = colors[1];
export const red = colors[3];
export type Row = { text: string, color?: number, bold?: boolean };

// Reserve two cells for potentially wide characters. Never split a surrogate pair.
function cells(c: string) { return c.codePointAt(0)! >= 0x1100 && !(c >= "─" && c <= "▿") ? 2 : 1; }
export function wrap(text: string, width: number) {
    const rows: string[] = [];
    let line = "", size = 0;
    for (const c of printable(text)) {
        const n = cells(c);
        if (c === "\n" || size + n > width) {
            rows.push(line);
            line = "";
            size = 0;
            if (c === "\n") continue;
        }
        line += c;
        size += n;
    }
    rows.push(line);
    return rows;
}

export function clip(text: string, width: number, tail = false) {
    const chars = Array.from(printable(text).replace(/\n/g, " "));
    let out = "", size = 0;
    if (tail) chars.reverse();
    for (const c of chars) {
        size += cells(c);
        if (size > width) break;
        out = tail ? c + out : out + c;
    }
    return out;
}

export function message(label: string, value: unknown): Row {
    const diff = label === "+" || label === "-";
    const color = label === "+" ? 0x52be83 : label === "-" || /fail|refused/i.test(label) ? red :
        label === "You" ? gold : label === "Assistant" ? accent : undefined;
    const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    return { text: printable(label + (diff ? " " : "  ") + body), color };
}

export class Transcript {
    private entries: Row[] = [];
    private width = 0;
    private lines: Row[] = [];
    private characters = 0;
    clear() {
        this.entries = [];
        this.characters = 0;
        this.width = 0;
    }
    add(row: Row) {
        this.characters += row.text.length;
        this.entries.push(row);
        this.width = 0;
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
            this.lines = this.entries.flatMap(row => wrap(row.text, width).map(text => ({ ...row, text })));
            this.width = width;
        }
        return this.lines;
    }
}
