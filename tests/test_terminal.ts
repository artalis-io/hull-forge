// SPDX-License-Identifier: AGPL-3.0-or-later
import { Composer } from "../lib/project/composer.ts";
import { anvil, colorMode, paint, startup, workspaceName } from "../lib/project/banner.ts";
import { message, Transcript } from "../lib/project/screen.ts";
import { clip, wrap, cells } from "../lib/project/display.ts";
import { markdown } from "../lib/project/markdown.ts";
import { toolTrace } from "../lib/project/tool-trace.ts";

test("composer edits code points and recalls a draft without submitting pasted lines", () => {
    const input = new Composer();
    input.insert("a🔥b");
    input.key("left");
    input.key("backspace");
    input.insert("Z");
    test.eq(input.text, "aZb");
    input.remember();
    input.insert("draft\n/approve");
    input.key("up");
    test.eq(input.text, "aZb");
    input.key("down");
    test.eq(input.text, "draft /approve");
    test.eq(input.insert("x".repeat(8192)), false);
    test.eq(input.left, "draft /approve");
    input.key("home");
    input.key("delete");
    test.eq(input.right, "raft /approve");
    input.key("escape");
    test.eq(input.text, "");
});

test("banner fits and untrusted terminal controls are visible as escaped data", () => {
    test.eq(clip("a🔥b", 3, true), "🔥b");
    test.eq(clip("a🔥b", 2), "a");
    test.eq(wrap("a🔥b\n", 3).join("|"), "a🔥|b|");
    const log = new Transcript();
    log.add(message("+", "\x1b[31m\u202e"));
    test.eq(log.view(80)[0].text, "+ \\u001b[31m\\u202e");
    test.eq(log.view(4).map(r => r.text).join(""), log.view(80)[0].text);
    log.clear();
    test.eq(log.view(80).length, 0);
});

const demo = {
    version: "2.7.6", provider: "Herding Sparks", model: "review-a", architecture: "arm64",
    workspace: "~/src/project", execution: "Supervised"
};

test("startup aligns seven anvil rows and actual session values without styling the background", () => {
    const rows = startup(demo, 78, 18, true);
    const plain = rows.map(row => paint(row, 78, "mono"));
    test.eq(plain.slice(0, 7).join("\n"), anvil.join("\n"));
    test.eq(plain[4].indexOf("F O R G E"), 24);
    test.eq(plain[5].indexOf("by Hull"), 24);
    test.eq(plain.slice(7).join("\n"), [
        "", "  Agent harness · v2.7.6", "", "  Provider    Herding Sparks", "  Model       review-a",
        "  Runtime     Hull · arm64", "  Workspace   ~/src/project", "  Execution   Supervised", "", "  ● Session ready"
    ].join("\n"));
    const rgb = rows.map(row => paint(row, 78, "rgb")).join("\n");
    test.ok(rgb.includes("\x1b[38;2;229;160;91m"));
    test.ok(rgb.includes("\x1b[39mHerding Sparks"));
    test.ok(!rgb.includes("[48;") && !rgb.includes("[49m"));
});

test("color selection respects suppression and terminal capabilities", () => {
    const caps = { truecolor: true, color256: true, color: true };
    const mark = startup(demo, 78, 18, false)[0];
    test.eq(colorMode(caps, true), "mono");
    test.eq(colorMode(caps, false), "rgb");
    caps.truecolor = false;
    test.eq(colorMode(caps, false), "indexed");
    test.ok(paint(mark, 78, "indexed").startsWith("\x1b[38;5;179m"));
    caps.color256 = false;
    test.eq(colorMode(caps, false), "ansi");
    test.ok(paint(mark, 78, "ansi").startsWith("\x1b[33m"));
    caps.color = false;
    test.eq(colorMode(caps, false), "mono");
    test.ok(!paint(mark, 78, "mono").includes("\x1b"));
});

test("narrow and uninitialized sessions omit the anvil or ready indicator and sanitize metadata", () => {
    const info = { ...demo, provider: "Local", architecture: "", model: "a\x1b[31m\nother" };
    const compact = startup(info, 26, 9, false).map(row => paint(row, 26, "mono"));
    test.ok(compact[0].includes("F O R G E"));
    test.ok(compact.every(line => line.length <= 26 && !/[\n\x1b]/.test(line)));
    test.ok(compact.includes("  Runtime   Hull"));
    test.ok(compact.includes("  Provider  Local"));
    test.ok(!compact.join("").includes("Session ready"));
    test.eq(workspaceName("/home/m/src", "/home/m"), "~/src");
    test.eq(workspaceName("/home/mo/src", "/home/m"), "/home/mo/src");
    test.eq(workspaceName(undefined), ".");
});

test("assistant Markdown renders nested emphasis and code in live and completed replies", () => {
    const source = "### What it does\n\n- **Agent core** uses *tools* and **the `lib/` implementation**.";
    const live = markdown(source, 80);
    const log = new Transcript();
    log.add(message("Assistant", source));
    const saved = log.view(80);
    test.eq(JSON.stringify(saved.map(r => r.spans)), JSON.stringify(live));
    test.eq(saved.map(r => r.text).join("\n"), "What it does\n\n• Agent core uses tools and the lib/ implementation.");
    test.ok(live[0][0].bold && live[0][0].color === 0xe5a05b);
    test.ok(live[2].some(s => s.bold && s.text === "Agent core"));
    test.ok(live[2].some(s => s.italic && s.text === "tools"));
    test.ok(live[2].some(s => s.bold && s.text === "lib/" && s.color === 0xe5a05b));
    const ansi = paint(live[2], 80, "ansi");
    test.ok(ansi.includes("\x1b[1mAgent core\x1b[22m") && ansi.includes("\x1b[3mtools\x1b[23m"));
    test.eq(paint(live[2], 80, "mono"), saved[2].text);
    test.ok(log.view(21).length > saved.length);
    test.eq(log.view(80)[2].text, saved[2].text);
});

test("Markdown wraps words and indents continued list rows at the text column", () => {
    const rows = markdown("- **Agent core** handles sessions\n1. one two three\n> 界界界界界界界", 14);
    test.eq(rows.map(r => paint(r, 14, "mono")).join("|"),
        "• Agent core|  handles|  sessions|1. one two|   three|│ 界界界界界界|  界");
    for (const row of rows)
        test.ok(Array.from(row.map(s => s.text).join("")).reduce((n,c) => n + cells(c), 0) <= 14);
});

test("Markdown leaves incomplete streams, identifiers, code, diffs and terminal escapes safe to display", () => {
    const plain = (s: string) => markdown(s, 80).map(r => paint(r, 80, "mono")).join("\n");
    test.eq(plain("**Agent"), "**Agent");
    test.eq(plain("**Agent**"), "Agent");
    test.eq(plain("some_file_name `a **b**`"), "some_file_name a **b**");
    test.eq(plain("```ts\n  const a = '**b**';\n\n```\n- item"), "│ ts\n│   const a = '**b**';\n│ \n• item");
    test.eq(plain("**\x1b[2J**\u202e"), "\\u001b[2J\\u202e");
    for (const label of ["+", "-", "You", "Tool"]) {
        const log = new Transcript();
        log.add(message(label, "**literal**"));
        test.ok(log.view(80)[0].text.includes("**literal**"));
    }
});

test("tool trace updates concurrent calls in place and hides search patterns by default", () => {
    const log = new Transcript();
    const trace = toolTrace(row => log.trace(row));
    trace({ type: "message", message: { role: "assistant", content: "", finish: "tool_calls", calls: [
        { id: "a", name: "read", arguments: '{"path":"lib/a.ts","offset":4,"limit":8}' },
        { id: "b", name: "grep", arguments: '{"path":".","pattern":"private-query"}' }
    ] } });
    const read = { type: "operation", name: "read", operationId: "1", callId: "a" } as const;
    const grep = { type: "operation", name: "grep", operationId: "2", callId: "b" } as const;
    trace({ ...read, phase: "started" });
    trace({ ...grep, phase: "started" });
    test.ok(log.view(90)[0].text.includes("running  read"));
    trace({ ...grep, phase: "failed", reason: "missing_directory" });
    trace({ ...read, phase: "completed", bytes: 42 });
    const rows = log.view(90);
    test.eq(rows.length, 2);
    test.eq(rows[0].text, '  done  read(path="lib/a.ts", offset=4, limit=8)  42 B');
    test.eq(rows[1].text, '  failed  grep(path=".", pattern=<hidden>)  missing_directory');
    test.ok(log.togglePatterns());
    test.ok(log.view(90)[1].text.includes('pattern="private-query"'));
    test.eq(log.togglePatterns(), false);
    test.ok(!JSON.stringify(log.view(90)).includes("private-query"));
});

test("tool trace never projects replacement text, malformed arguments or tool output", () => {
    const shown: string[] = [];
    const trace = toolTrace(row => shown.push(JSON.stringify(row)));
    const edit = { path: "a.ts", revision: 1, oldText: "private-old", newText: "private-new" };
    for (const [name, args] of Object.entries({ edit, edit_batch: { edits: [edit] },
        write: { path: "a.ts", revision: 1, content: "private-body" }, read: { path: "a.ts", extra: "private-extra" } })) {
        trace({ type: "message", message: { role: "assistant", content: "", finish: "tool_calls",
            calls: [{ id: name, name, arguments: JSON.stringify(args) }] } });
        trace({ type: "operation", operationId: name, callId: name, name, phase: "denied", reason: "deny" });
        trace({ type: "message", message: { role: "tool", callId: name, content: "private-result", error: false } });
    }
    test.eq(shown.length, 4);
    test.ok(shown[0].includes("revision=1") && shown[1].includes("edits=1"));
    test.ok(!shown.join("").includes("private"));
});
