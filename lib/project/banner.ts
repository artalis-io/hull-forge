// SPDX-License-Identifier: AGPL-3.0-or-later
import { cells, clip, copper, green, muted, red } from "./display.ts";
import type { Span } from "./display.ts";

export type Startup = {
    version: string
    provider: string
    model: string
    workspace: string
    architecture: string
    execution: string
};
export type ColorMode = "rgb" | "indexed" | "ansi" | "mono";

export function colorMode(caps: { truecolor: boolean, color256: boolean, color: boolean }, suppress: boolean): ColorMode {
    return suppress ? "mono" : caps.truecolor ? "rgb" : caps.color256 ? "indexed" : caps.color ? "ansi" : "mono";
}

export function workspaceName(path?: string, home?: string) {
    if (!path) return ".";
    if (home && (path === home || path.startsWith(home + "/"))) return "~" + path.slice(home.length);
    return path;
}

export const anvil = [
    "       __________________",
    "  ____/                 /",
    "  \\____________________/",
    "         \\_______/",
    "          |     |       F O R G E",
    "       ___/     \\___    by Hull",
    "      /_____________\\"
];

export function startup(info: Startup, width: number, height: number, ready: boolean): Span[][] {
    const lines: Span[][] = [];
    if (height >= 18 && width >= 33) {
        for (const text of anvil) {
            if (text.endsWith("by Hull")) lines.push([{ text: text.slice(0, -7), color: copper }, { text: "by Hull", color: muted }]);
            else lines.push([{ text, color: copper }]);
        }
    } else lines.push([{ text: "  F O R G E", color: copper }, { text: "  by Hull", color: muted }]);
    if (height >= 18) lines.push([]);
    lines.push([{ text: "  Agent harness · v" + info.version, color: muted }]);
    if (height >= 11) lines.push([]);
    const fields = [
        ["Provider", info.provider], ["Model", info.model],
        ["Runtime", info.architecture ? "Hull · " + info.architecture : "Hull"],
        ["Workspace", info.workspace], ["Execution", info.execution]
    ];
    for (const [label, value] of fields) {
        const name = "  " + label.padEnd(width < 36 ? 10 : 12);
        lines.push([{ text: name, color: muted }, { text: clip(value, width - name.length) }]);
    }
    if (height >= 10) lines.push([]);
    if (ready) lines.push([{ text: "  ● ", color: green }, { text: "Session ready" }]);
    return lines;
}

// Hull 0.30.3's JS style API accepts only RGB. Emit fixed style sequences
// from this fixed palette after terminal acquisition. Escape all span text.
export function paint(spans: Span[], width: number, mode: ColorMode) {
    let line = "", remaining = width;
    for (const { text, color, bold, italic } of spans) {
        const s = clip(text, remaining);
        remaining -= Array.from(s).reduce((n, c) => n + cells(c), 0);
        if (mode === "mono") { line += s; continue; }
        const styled = (bold ? "\x1b[1m" : "") + (italic ? "\x1b[3m" : "") + s +
            (italic ? "\x1b[23m" : "") + (bold ? "\x1b[22m" : "");
        if (color === undefined) { line += styled; continue; }
        const [index, ansi] = color === copper ? [179, 33] : color === green ? [108, 32] :
            color === red ? [167, 31] : [246, 90];
        const code = mode === "rgb" ? "38;2;" + (color >> 16) + ";" + ((color >> 8) & 255) + ";" + (color & 255) :
            mode === "indexed" ? "38;5;" + index : ansi;
        line += "\x1b[" + code + "m" + styled + "\x1b[39m";
    }
    return line;
}
