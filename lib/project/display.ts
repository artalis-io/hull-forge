// SPDX-License-Identifier: AGPL-3.0-or-later
import { printable } from "../interactive.ts";

export const copper = 0xe5a05b;
export const muted = 0x929292;
export const green = 0x78b48a;
export const red = 0xd77868;

// Reserve two cells for potentially wide characters. Never split a surrogate pair.
export function cells(c: string) {
    if (c >= "\u2000" && c <= "\u206f") return 1;
    return c.codePointAt(0)! >= 0x1100 && !(c >= "─" && c <= "▿") ? 2 : 1;
}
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

export type Span = { text: string, color?: number, bold?: boolean, italic?: boolean };
