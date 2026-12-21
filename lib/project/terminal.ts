// SPDX-License-Identifier: AGPL-3.0-or-later
import { tui } from "hull:tui";
import type { TuiEvent } from "hull:tui";
import type { LiveTurn } from "./interactive.ts";
import { Fault } from "../protocol/types.ts";
import { Composer } from "./composer.ts";
import { Completion } from "./completion.ts";
import type { CompletionSource } from "./presentation.ts";
import { colorMode, paint, startup } from "./banner.ts";
import type { Startup } from "./banner.ts";
import { message, Transcript } from "./screen.ts";
import { clip, copper, muted, wrap } from "./display.ts";
import type { Span } from "./display.ts";
import { markdown } from "./markdown.ts";
import type { ToolTrace } from "./tool-trace.ts";
import { activityRows } from "./activity.ts";
import type { Activity } from "./activity.ts";

export function terminalScreen(model: string, host: string, selection: string, mono: boolean, info?: Startup, writer?: Hull.MainOutput) {
    const log = new Transcript();
    let input = new Composer();
    const menu = new Completion();
    let activity: (() => Activity) | undefined;
    const phase = () => active ? "active" : first ? "initial" : "idle";
    let status = "Ready", feedback = "", output = "", tokens = "", tools = "";
    let scroll = 0, page = 1, active = false, first = true, project = "";
    let commands = "";
    // Only the standalone adapter has a startup panel. The snapshot client
    // uses Hull's native cell display during a turn.
    let intro = true, previous: string[] = [], lastWidth = 0;
    function draw() {
        const { cols, rows } = tui.size();
        const width = Math.max(2, cols - 2);
        const mode = colorMode(tui.caps(), mono);
        const frame: string[] = [];
        function line(spans: Span[]) {
            if (!writer) {
                tui.style({ fg: mode === "rgb" ? spans[0]?.color : undefined });
                tui.print(1, frame.length + 1, paint(spans, width, "mono"));
            }
            frame.push(paint(spans, width, mode));
        }
        function put(text: string, color?: number) { line([{ text, color }]); }
        if (!writer) tui.clear();
        if (rows < 10 || cols < 28) put("Resize terminal", muted);
        else {
            const history = log.view(width);
            const stream = !output ? [] : writer ? markdown(output, width) : wrap(output, width).map(text => [{ text }]);
            const count = history.length + stream.length;
            const choices = menu.visible(phase(), Math.min(5, rows - 7));
            const welcome = info && intro && rows >= 15 && !active && !choices.length;
            if (welcome) {
                for (const spans of startup(info, width, rows - 6, !!project && !first)) line(spans);
                if (first) put("  Describe a task or press Tab for ideas.  /quit to exit", muted);
            } else {
                put("  FORGE   " + (first && !active ? "New task" : status) + "   /   " + model + " @ " + host, copper);
                put("  " + selection + (project ? "   /   " + project : ""), muted);
            }
            const meter = activity && !welcome && !choices.length && !feedback && !scroll
                ? activityRows(activity(), width) : [];
            const footer = 2 + Math.max(1, meter.length);
            page = Math.max(1, rows - footer - frame.length - choices.length);
            scroll = Math.min(scroll, Math.max(0, count - page));
            const end = count - scroll;
            for (let i = Math.max(0, end - page); i < end; i++) {
                const row = history[i];
                if (row) line(row.spans ?? [row]);
                else line(stream[i - history.length]);
            }
            const hint = active ? "Enter: steer   /follow TEXT   Ctrl+C: cancel   Ctrl+T: patterns" :
                first ? "Enter  start    Esc  clear    Ctrl+C  quit" : "/help  commands    Ctrl+T  patterns    Ctrl+B/F  scroll    Up/Down  history    /quit";
            if (!welcome) while (frame.length < rows - footer - choices.length) put("");
            for (const item of choices) {
                line([{ text: (item.selected ? "  › " : "    ") + item.value.trimEnd().padEnd(17),
                    color: item.selected ? copper : undefined, bold: item.selected },
                    { text: " " + item.detail, color: muted }]);
            }
            const selected = choices.find(item => item.selected);
            if (meter.length) for (const spans of meter) line(spans);
            else put(selected ? "  " + selected.index + "/" + selected.total + "   ↑↓ select   Tab fill   Esc dismiss" :
                (scroll ? "↑ " + scroll + " lines   " : "") + (feedback || tools + tokens), muted);
            const left = clip(input.left, input.right ? Math.floor((width - 12) / 2) : width - 12, true);
            line([{ text: "  forge ❯ ", color: copper }, { text: left + "▏" + input.right }]);
            if (!welcome || feedback) put(selected ? "  Enter submits the typed line" : hint, muted);
        }
        if (!writer) { tui.style(); tui.flush(); return; }
        // Diff rows so editing a draft never repaints the banner.
        const resize = lastWidth !== cols || previous.length !== rows;
        let delta = resize ? "\x1b[2J" : "";
        for (let i = 0; i < rows; i++) {
            const row = frame[i] ?? "";
            if (resize || row !== previous[i]) delta += "\x1b[" + (i + 1) + ";1H\x1b[K" + row;
            previous[i] = row;
        }
        previous.length = rows;
        lastWidth = cols;
        if (delta) { writer.write(delta); writer.flush(); }
    }
    function show(label: string, value: unknown) {
        if (label === "Tool" && writer) return; // Already displayed by the live trace.
        if (label === "Project") {
            if (project) { log.clear(); input = new Composer(); tokens = tools = commands = ""; }
            const data = value as { id: string, writable: string[] };
            project = data.id + "  /  " + data.writable.length + " writable";
            return;
        }
        if (label === "Commands" && !commands) { commands = String(value); return; }
        if (label === "Resumed" && intro) {
            const { pendingTurns } = value as { pendingTurns: number };
            if (pendingTurns) log.add({ text: "  Pending turns " + pendingTurns + "   /diff to review", color: muted });
            return;
        }
        if (label === "Task" && typeof value === "string" && value.startsWith("/task ")) {
            commands += " " + value;
            return;
        }
        log.add(message(label, label === "Commands" ? commands : value));
    }
    function edit(event: TuiEvent) {
        // A resize changes the menu viewport, never the draft or selection.
        if (event.kind !== "key" && event.kind !== "paste") return;
        feedback = "";
        let insert = "";
        if (event.kind === "paste") insert = event.text;
        if (event.kind === "key") {
            if (writer && menu.key(event.key, input, phase())) return;
            if (event.key === "ctrl+t" && writer && (active || !first)) {
                feedback = log.togglePatterns() ? "Search patterns visible" : "Search patterns hidden";
                return;
            }
            if (event.key === "ctrl+b" || event.key === "pageup") { if (!first) intro = false; scroll += Math.max(1, page - 1); return; }
            if (event.key === "ctrl+f" || event.key === "pagedown") { scroll = Math.max(0, scroll - page + 1); return; }
            if (event.codepoint && !event.ctrl && !event.alt && event.codepoint >= 32)
                insert = String.fromCodePoint(event.codepoint);
            else {
                input.key(event.key);
                if (event.key !== "backspace" && event.key !== "delete" && event.key !== "end") {
                    menu.dismiss();
                    return;
                }
            }
        }
        if (insert && !input.insert(insert)) feedback = "Input over 8192 characters";
        if (writer) menu.refresh(input, phase());
    }
    async function read(initial = false) {
        first = initial;
        for (;;) {
            draw();
            const event = await tui.poll(-1);
            if (!event) continue;
            if (event.kind === "hangup" || (event.kind === "key" && (event.key === "ctrl+c" || event.key === "ctrl+d"))) return null;
            if (event.kind === "key" && event.key === "enter") {
                menu.dismiss();
                const text = input.text.trim();
                if (!text) continue;
                if (initial && text.startsWith("/") && !text.startsWith("/prompt:") && !text.startsWith("/skill:")) {
                    if (text === "/q" || text === "/quit") return null;
                    feedback = "Start with a task. Commands become available after the first turn.";
                    continue;
                }
                scroll = 0;
                feedback = "";
                intro = false;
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
        intro = false;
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
                menu.dismiss();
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
        trace(tool: ToolTrace) { log.trace(tool); },
        activity(read: () => Activity) { activity = read; },
        suggestions(source: CompletionSource) { menu.setSource(source); },
        enter() {
            try { tui.enter(); }
            catch (e) {
                // Hull reports ENOTTY for either redirected descriptor.
                if (writer && e instanceof Error && e.message.startsWith("tui: not attached to a terminal")) return false;
                throw e;
            }
            try { tui.enablePaste(true); } catch (e) { tui.leave(); throw e; }
            return true;
        },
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
