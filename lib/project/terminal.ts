// SPDX-License-Identifier: AGPL-3.0-or-later
import { tui } from "hull:tui";
import { printable } from "../interactive.ts";
import type { LiveTurn } from "./interactive.ts";
import { Fault } from "../protocol/types.ts";

// Only the active turn owns raw mode. Idle review stays in the line console.
export const liveTurn: LiveTurn = async (run, enqueue, stop, usage) => {
    let draft = "", status = "Preparing", feedback = "", output = "";
    let completed = 0, refused = 0;
    function draw() {
        const { cols, rows } = tui.size();
        const width = Math.max(1, cols - 2);
        const totals = usage?.();
        const tokens = totals ? "  Reported " + totals.input + " in " + totals.output + " out  unreported " + totals.unreported : "";
        tui.clear();
        if (rows < 6 || cols < 24) tui.print(1, 1, "Resize terminal");
        else {
            tui.print(1, 1, ("Forge  /  " + printable(status) + tokens).slice(0, width));
            tui.print(1, 2, ("Tools completed " + completed + "  refused/failed " + refused).slice(0, width));
            const lines = printable(output).split("\n").flatMap(line => {
                const chunks = [];
                for (let i = 0; i < line.length; i += width) chunks.push(line.slice(i, i + width));
                return chunks;
            });
            lines.slice(-(rows - 5)).forEach((line, i) => tui.print(1, i + 3, line));
            tui.print(1, rows - 2, "Enter: steer   /follow TEXT   Ctrl+C: cancel".slice(0, width));
            tui.print(1, rows - 1, feedback.slice(0, width));
            tui.print(1, rows, "> " + printable(draft).slice(-(width - 2)));
        }
        tui.flush();
    }
    function submit() {
        const text = draft.trim();
        if (!text) return;
        const follow = text.startsWith("/follow ");
        if (text.startsWith("/") && !follow) {
            feedback = "Only /follow is available during a turn";
            return;
        }
        try {
            enqueue(follow ? "follow" : "steering", follow ? text.slice(8).trim() : text);
            feedback = follow ? "Follow-up queued" : "Steering queued";
            draft = "";
        } catch (e) { feedback = e instanceof Fault ? e.message : "Queue unavailable"; }
    }
    tui.enter();
    try {
        tui.enablePaste(true);
        let done = false;
        const pending = run(event => {
            if (event.type === "text") output = (output + event.delta).slice(-4096);
            if (event.type === "state") status = event.state;
            if (event.type === "operation") {
                status = event.name + " " + event.phase;
                if (event.phase === "completed") completed++;
                if (event.phase === "denied" || event.phase === "failed") refused++;
            }
        }).finally(() => { done = true; });
        try {
            let dirty = true;
            let previous = "";
            while (!done && !stop.cancelled) {
                const frame = status + "\n" + output;
                if (dirty || previous !== frame) draw();
                previous = frame;
                dirty = false;
                const event = await tui.poll(40);
                if (done || !event) continue;
                dirty = true;
                if (event.kind === "hangup" || (event.kind === "key" && event.key === "ctrl+c")) {
                    stop.cancel();
                    break;
                }
                let insert = "";
                if (event.kind === "paste") insert = event.text.replace(/[\r\n]/g, " ");
                if (event.kind === "key") {
                    if (event.key === "enter") submit();
                    else if (event.key === "escape") draft = "";
                    else if (event.key === "backspace") draft = Array.from(draft).slice(0, -1).join("");
                    else if (event.codepoint && !event.ctrl && !event.alt && event.codepoint >= 32)
                        insert = String.fromCodePoint(event.codepoint);
                }
                if (draft.length + insert.length <= 8192) draft += insert;
                else feedback = "Input over 8192 characters";
            }
        } catch (e) {
            stop.cancel();
            await pending;
            throw e;
        }
        return await pending;
    } finally { tui.leave(); }
};
