// SPDX-License-Identifier: AGPL-3.0-or-later
import { copper, muted, red } from "./display.ts";
import type { Span } from "./display.ts";

export type Activity = {
    context?: number, window?: number, estimated: boolean,
    calls: number, allowance: number, failures: number, compactions: number,
    input: number, output: number, unreported: number
};

function digits(n: number) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function short(n: number) {
    if (n < 1000) return String(n);
    const scale = n < 1000000 ? 1000 : 1000000;
    return (n / scale).toFixed(1) + (scale === 1000 ? "k" : "M");
}

// Prefer exact counts when space permits. Never imply complete usage on a missing report.
export function activityRows(a: Activity, width: number): Span[][] {
    const fraction = a.window && a.context !== undefined ? a.context / a.window : undefined;
    const prefix = a.estimated ? "~" : "";
    const used = a.context === undefined ? "–" : prefix + digits(a.context);
    const tools = a.calls + "/" + a.allowance;
    const context = used + (a.window ? " / " + digits(a.window) : "");
    const accent = fraction !== undefined && fraction >= 0.9 ? red : copper;
    const issues = a.failures ? "  " + a.failures + " failed" : "";
    const missing = a.unreported ? "  " + a.unreported + " unreported" : "";
    const tokens = "  Tokens   " + digits(a.input) + " in · " + digits(a.output) + " out";
    const compact = "   Compactions  " + a.compactions;
    const first = "  Context  " + context + "   Tools  " + tools + issues;
    const rows: Span[][] = [];
    if (first.length <= width) {
        const bar = fraction === undefined || first.length + 12 > width ? "" :
            "█".repeat(Math.min(10, Math.floor(fraction * 10))).padEnd(10, "░") + "  ";
        rows.push([{ text: "  Context  ", color: muted }, { text: bar, color: accent }, { text: context },
            { text: "   Tools  ", color: muted }, { text: tools }, { text: issues, color: red }]);
    } else {
        const pct = fraction === undefined ? "–" : prefix + Math.round(fraction * 100) + "%";
        rows.push([{ text: "Ctx " + pct, color: accent }, { text: "  Tools " + tools, color: a.failures ? red : undefined }]);
    }
    const full = tokens.length + compact.length + missing.length <= width;
    const detail = short(a.input) + " in " + short(a.output) + " out";
    const tiny = detail.length + 6 + String(a.compactions).length > width;
    rows.push([{ text: full ? tokens + compact :
        (tiny ? "↑" + short(a.input) + " ↓" + short(a.output) : detail) + " C " + a.compactions, color: muted },
        { text: full ? missing : a.unreported ? " *" : "", color: copper }]);
    return rows;
}
