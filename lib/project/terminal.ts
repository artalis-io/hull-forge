// SPDX-License-Identifier: AGPL-3.0-or-later
import { tui } from "hull:tui";
import type { TuiEvent } from "hull:tui";
import type { LiveTurn } from "./interactive.ts";
import { Fault } from "../protocol/types.ts";
import { Composer } from "./composer.ts";
import { accent, banner, clip, colors, gold, message, Transcript, wrap } from "./screen.ts";

export function terminalScreen(model: string, host: string, selection: string, mono: boolean) {
    const log = new Transcript();
    let input = new Composer();
    let status = "Ready", feedback = "", output = "", tokens = "", tools = "";
    let scroll = 0, page = 1, active = false, first = true, project = "";
    let commands = "";
    function show(label: string, value: unknown) {
        if (label === "Project") {
            if (project) { log.clear(); input = new Composer(); tokens = tools = commands = ""; }
            const data = value as { id: string, writable: string[] };
            project = data.id + "  /  " + data.writable.length + " writable";
            return;
        }
        if (label === "Commands" && !commands) { commands = String(value); return; }
        if (label === "Task" && typeof value === "string" && value.startsWith("/task ")) {
            commands += " " + value;
            return;
        }
        log.add(message(label, label === "Commands" ? commands : value));
    }
    function draw() {
        const { cols, rows } = tui.size();
        const width = Math.max(2, cols - 4);
        tui.clear();
        function put(y: number, text: string, color?: number, bold = false) {
            tui.style({ fg: mono ? undefined : color, bold });
            tui.print(2, y, clip(text, width));
        }
        if (rows < 10 || cols < 28) {
            tui.style();
            tui.print(1, 1, "Resize terminal".slice(0, Math.max(0, cols - 1)));
        } else {
            let y = 1;
            const large = rows >= 20 && width >= 50 && !active && !project;
            if (large) banner.forEach((text, i) => put(y++, text, colors[i], true));
            put(y++, (large ? "" : "FORGE   ") + status + "   /   " + model + " @ " + host, gold, true);
            put(y++, selection + (project ? "   /   " + project : ""), accent);
            const history = log.view(width);
            const stream = output ? wrap(output, width) : [];
            const count = history.length + stream.length;
            page = rows - 4 - y;
            scroll = Math.min(scroll, Math.max(0, count - page));
            const end = count - scroll;
            for (let i = Math.max(0, end - page); i < end; i++) {
                const row = history[i];
                if (row) put(y++, row.text, row.color);
                else put(y++, stream[i - history.length]);
            }
            if (!count && !active) put(y, first ? "Describe a task to begin.  /quit to exit" : "Try /status, /files or /help");
            const hint = active ? "Enter: steer   /follow TEXT   Ctrl+C: cancel" :
                first ? "Enter  start    Esc  clear    Ctrl+C  quit" : "/help  commands    Up/Down  history    Ctrl+B/F  scroll    /quit";
            put(rows - 4, (scroll ? "↑ " + scroll + " lines   " : "") + (feedback || tools + tokens), gold);
            put(rows - 3, "─".repeat(width), accent);
            const left = clip(input.left, input.right ? Math.floor(width * 0.6) : width - 4, true);
            put(rows - 2, "› " + left + "▏" + input.right, undefined, true);
            put(rows - 1, "─".repeat(width), accent);
            put(rows, hint, accent);
        }
        tui.style();
        tui.flush();
    }
    function edit(event: TuiEvent) {
        feedback = "";
        let insert = "";
        if (event.kind === "paste") insert = event.text;
        if (event.kind === "key") {
            if (event.key === "ctrl+b" || event.key === "pageup") { scroll += Math.max(1, page - 1); return; }
            if (event.key === "ctrl+f" || event.key === "pagedown") { scroll = Math.max(0, scroll - page + 1); return; }
            if (event.codepoint && !event.ctrl && !event.alt && event.codepoint >= 32)
                insert = String.fromCodePoint(event.codepoint);
            else input.key(event.key);
        }
        if (insert && !input.insert(insert)) feedback = "Input over 8192 characters";
    }
    async function read(initial = false) {
        first = initial;
        for (;;) {
            draw();
            const event = await tui.poll(-1);
            if (!event) continue;
            if (event.kind === "hangup" || (event.kind === "key" && (event.key === "ctrl+c" || event.key === "ctrl+d"))) return null;
            if (event.kind === "key" && event.key === "enter") {
                const text = input.text.trim();
                if (!text) continue;
                if (initial && text.startsWith("/") && !text.startsWith("/prompt:") && !text.startsWith("/skill:")) {
                    if (text === "/q" || text === "/quit") return null;
                    feedback = "Start with a task. Commands become available after the first turn.";
                    continue;
                }
                scroll = 0;
                feedback = "";
                log.trim();
                input.remember();
                show("You", text);
                return text;
            }
            edit(event);
        }
    }
    const live: LiveTurn = async (run, enqueue, stop, usage) => {
        active = true;
        status = "Preparing";
        tools = output = feedback = "";
        let done = false, dirty = true, completed = 0, refused = 0;
        const pending = run(event => {
            dirty = true;
            if (event.type === "text") output = (output + event.delta).slice(-8192);
            if (event.type === "state") status = event.state;
            if (event.type === "operation") {
                status = event.name + " " + event.phase;
                if (event.phase === "completed") completed++;
                if (event.phase === "denied" || event.phase === "failed") refused++;
                tools = "Tools " + completed + " done  " + refused + " refused/failed   ";
            }
        }).finally(() => { done = true; });
        try {
            while (!done && !stop.cancelled) {
                if (dirty) { draw(); dirty = false; }
                const event = await tui.poll(40);
                if (done || !event || event.kind === "none") continue;
                dirty = true;
                if (event.kind === "hangup" || (event.kind === "key" && event.key === "ctrl+c")) {
                    stop.cancel();
                    break;
                }
                if (event.kind !== "key" || event.key !== "enter") { edit(event); continue; }
                const text = input.text.trim();
                if (!text) continue;
                const follow = text.startsWith("/follow ");
                if (text.startsWith("/") && !follow) { feedback = "Only /follow is available during a turn"; continue; }
                try {
                    enqueue(follow ? "follow" : "steering", follow ? text.slice(8).trim() : text);
                    feedback = follow ? "Follow-up queued" : "Steering queued";
                    input.remember();
                } catch (e) { feedback = e instanceof Fault ? e.message : "Queue unavailable"; }
            }
        } catch (e) {
            stop.cancel();
            await pending;
            throw e;
        } finally {
            active = false;
            output = feedback = "";
            status = "Ready";
            scroll = 0;
            const totals = usage?.();
            if (totals) tokens = "Reported " + totals.input + " in " + totals.output + " out  unreported " + totals.unreported;
        }
        return await pending;
    };
    return {
        show, read, live,
        enter() { tui.enter(); try { tui.enablePaste(true); } catch (e) { tui.leave(); throw e; } },
        leave() { tui.leave(); }
    };
}

// The legacy snapshot client still uses a line console between turns.
export const liveTurn: LiveTurn = async (...args) => {
    const screen = terminalScreen("Gateway", "session", "Overlay", false);
    screen.enter();
    try { return await screen.live(...args); }
    finally { screen.leave(); }
};
