// SPDX-License-Identifier: AGPL-3.0-or-later
import { printable } from "../interactive.ts";
import { cells, copper, muted, wrap } from "./display.ts";
import type { Span } from "./display.ts";

type Style = Omit<Span, "text">;

// Resolve only paired delimiters on this line. Partial streamed markers stay
// literal until their matches arrive. Never interpret code as more markup.
function inline(text: string, base: Style) {
    const spans: Span[] = [];
    const open: { mark: string, index: number }[] = [];
    const tokens = /\\[\\*`_]|`[^`]+`|\*\*?|__?/g;
    let start = 0;
    for (const token of text.matchAll(tokens)) {
        const mark = token[0], i = token.index!, end = i + mark.length;
        if (start < i) spans.push({ ...base, text: text.slice(start, i) });
        start = end;
        if (mark.startsWith("\\")) spans.push({ ...base, text: mark.slice(1) });
        else if (mark.startsWith("`")) spans.push({ ...base, text: mark.slice(1, -1), color: copper });
        else {
            const prev = text[i - 1] ?? "", next = text[end] ?? "";
            const top = open[open.length - 1];
            const underscore = mark[0] === "_";
            if (top?.mark === mark && /\S/.test(prev) && !(underscore && /\w/.test(next))) {
                open.pop();
                spans[top.index].text = "";
                for (let j = top.index + 1; j < spans.length; j++)
                    spans[j][mark.length === 2 ? "bold" : "italic"] = true;
            } else {
                if (/\S/.test(next) && !(underscore && /\w/.test(prev)) && open.length < 4)
                    open.push({ mark, index: spans.length });
                spans.push({ text: mark, ...base });
            }
        }
    }
    if (start < text.length) spans.push({ ...base, text: text.slice(start) });
    return spans;
}

function measure(text: string) {
    let n = 0;
    for (const c of text) n += cells(c);
    return n;
}

// Wrap whole words across style boundaries, splitting only overlong words.
function flow(rows: Span[][], width: number, prefix: string, body: Span[]) {
    const indent = measure(prefix);
    const continuation = " ".repeat(indent);
    let row: Span[] = prefix ? [{ text: prefix, color: copper }] : [];
    let used = indent, space: Span | undefined, size = 0;
    let word: Span[] = [];
    function newline() {
        rows.push(row);
        row = indent ? [{ text: continuation }] : [];
        used = indent;
    }
    function append(span: Span) {
        const prev = row[row.length - 1];
        if (prev && prev.bold === span.bold && prev.italic === span.italic && prev.color === span.color)
            prev.text += span.text;
        else row.push({ ...span });
    }
    function flush() {
        if (!word.length) return;
        const gap = space?.text.length ?? 0;
        if (used > indent && used + gap + size > width) newline();
        if (space && used > indent) { append(space); used += gap; }
        for (const span of word) {
            const length = measure(span.text);
            if (used + length <= width) {
                append(span);
                used += length;
                continue;
            }
            for (const c of span.text) {
                if (used + cells(c) > width && used > indent) newline();
                append({ ...span, text: c });
                used += cells(c);
            }
        }
        word = [];
        size = 0;
        space = undefined;
    }
    for (const span of body) {
        for (const chunk of span.text.match(/ +|[^ ]+/g) ?? []) {
            if (chunk[0] === " ") { flush(); space = { ...span, text: chunk }; }
            else { word.push({ ...span, text: chunk }); size += measure(chunk); }
        }
    }
    flush();
    rows.push(row);
}

// Small, display-only Markdown subset. No HTML, terminal links or external I/O.
export function markdown(source: string, width: number): Span[][] {
    const rows: Span[][] = [];
    let fence = "";
    for (const raw of printable(source.replace(/\r\n/g, "\n")).split("\n")) {
        const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
        if (fence) {
            if (marker && marker[1].startsWith(fence) && !marker[2].trim()) { fence = ""; continue; }
            for (const text of wrap(raw, Math.max(2, width - 2)))
                rows.push([{ text: "│ ", color: muted }, { text }]);
            continue;
        }
        if (marker) {
            fence = marker[1];
            if (marker[2].trim()) flow(rows, width, "│ ", [{ text: marker[2].trim(), color: muted }]);
            continue;
        }
        const heading = /^ {0,3}#{1,6} +(.+)$/.exec(raw);
        const item = /^( *)([-+*]|\d{1,9}[.)]|>) +(.+)$/.exec(raw);
        if (heading) flow(rows, width, "", inline(heading[1], { bold: true, color: copper }));
        else if (item) {
            const symbol = item[2] === ">" ? "│" : item[2].length === 1 ? "•" : item[2];
            const prefix = item[1].slice(0, 6) + symbol + " ";
            flow(rows, width, measure(prefix) <= width - 2 ? prefix : "", inline(item[3], {}));
        } else flow(rows, width, "", inline(raw, {}));
    }
    return rows;
}
