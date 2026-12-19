// SPDX-License-Identifier: AGPL-3.0-or-later
import { Agent } from "../lib/agent/engine.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";
import { Scripted, reply } from "../lib/providers/mock.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { Snapshot, bytes } from "../lib/project/snapshot.ts";
import { expandPrompt } from "../lib/resources/prompts.ts";
import { projectContext } from "../lib/project/context.ts";
import { codingTools } from "../lib/project/tools.ts";

const file = (path: string, content: string) => ({ path, content });
const call = (name: string, args: unknown) => ({ id: name, name, arguments: JSON.stringify(args) });
const ctx = () => ({ sessionId: "test", stop: new Stop(), emit() {} });
function rejects(fn: () => unknown) {
    let rejected = false;
    try { fn(); } catch { rejected = true; }
    test.ok(rejected);
}

test("snapshot limits, path conflicts and immutable input", () => {
    const original = file("a", "initial");
    const s = new Snapshot([original]);
    original.content = "later";
    test.eq(s.get("a")?.content, "initial");
    for (const path of ["", ".", "../a", "/a", "a//b", "a/./b", "a\\b", "a/b", "a"])
        rejects(() => new Snapshot([original, file(path, "")]));
    test.eq(bytes("é"), 2);
    rejects(() => new Snapshot([file("big", "é".repeat(16385))]));
});

test("psi scoped context precedence, selection budget and required guidance", () => {
    const s = new Snapshot([file("AGENTS.md", "ignored"), file("AGENTS.override.md", "\uFEFFroot"),
        file("src/CLAUDE.md", "nested"), file("other/AGENTS.md", "excluded"), file("big", "a".repeat(4096)),
        file("small", "ok")]);
    const options = { focus: "src", tokens: 256, selected: ["big", "small", "small"] };
    const context = projectContext(s, options);
    test.eq(context.messages.slice(1).map(m => JSON.parse(m.content).content).join(), "root,nested,ok");
    test.eq(context.omitted.join(), "big");
    test.eq(projectContext(s, { instructions: false }).messages.length, 1);
    rejects(() => projectContext(s, { focus: "absent" }));
    rejects(() => projectContext(new Snapshot([file("AGENT.md", "a".repeat(2000))]), { tokens: 256 }));
});

test("psi prompt arguments stay literal and frontmatter stays out of the prompt", () => {
    const s = new Snapshot([file(".psi/prompts/review.md", "---\ndescription: review\n---\n$1|$2|$@|$ARGUMENTS|${@:2:1}")]);
    test.eq(expandPrompt(s, '/review "a b" $1 c'), "a b|$1|a b $1 c|a b $1 c|$1");
    rejects(() => expandPrompt(s, "/unknown"));
    rejects(() => expandPrompt(s, '/review "oops'));
});

test("one-based read, directory listing, recursive glob and literal search", async () => {
    const s = new Snapshot([file("src/a.ts", "1\n2\n3\n"), file("src/b/b.ts", "a.b\na.b"), file("x", "axb")]);
    const results = await codingTools(s).dispatch(ctx(), [
        call("read", { path: "src/a.ts", offset: 2, limit: 1 }), call("ls", { path: "src" }),
        call("find", { path: ".", pattern: "**/?.ts" }), call("grep", { path: ".", pattern: "a.b", limit: 1 }),
        call("grep", { path: ".", pattern: "missing" })
    ], "q");
    const [read, ls, find, grep, empty] = results.map(o => JSON.parse(o.result.content));
    test.eq(read.lines.join(), "2");
    test.eq(read.next_offset, 3);
    test.eq(ls.items.join(), "a.ts,b/");
    test.eq(find.items.join(), "src/a.ts,src/b/b.ts");
    test.eq(grep.items[0].path, "src/b/b.ts");
    test.ok(grep.truncated);
    test.eq(empty.items.length, 0);
});

test("serialized exact edit preserves mixed endings and stale writes fail", async () => {
    const s = new Snapshot([file("a", "x\r\ny\nx\n")]);
    const tools = codingTools(s, ["a", "lib/b"]);
    const edit = (oldText: string) => call("edit", { path: "a", revision: 1, oldText, newText: "$&" });
    const batch = await tools.dispatch(ctx(), [
        edit("x"), edit("missing"), edit("y"), call("read", { path: "a" }),
        call("write", { path: "a", revision: 1, content: "stale" }),
        call("write", { path: "lib/b", revision: 0, content: "new" })
    ], "m");
    const [ambiguous, absent, edited, read, stale] = batch.map(o => o.result.content);
    test.eq(ambiguous, "ambiguous_match");
    test.eq(absent, "no_match");
    test.eq(JSON.parse(edited).firstChangedLine, 2);
    test.eq(JSON.parse(edited).removed.join(), "y");
    test.eq(JSON.parse(read).revision, 2);
    test.eq(stale, "stale_revision");
    test.eq(s.changes()[0].content, "x\r\n$&\nx\n");
    test.eq(s.changes()[1].path, "lib/b");
    test.eq((await tools.dispatch(ctx(), [edit("x")], "m"))[0].result.content, "already_used");
});

test("denied, invalid and oversized mutations leave the snapshot intact", async () => {
    const s = new Snapshot([file("a", "old")]);
    const tools = codingTools(s, ["a"]);
    const batch = await tools.dispatch(ctx(), [
        call("write", { path: "b", revision: 0, content: "" }),
        call("edit", { path: "a", newText: "x", oldText: "old" }),
        call("read", { path: "a", offset: 0 }),
        { name: "read", id: "dup", arguments: '{"path":"a","path":"a"}' },
        call("write", { path: "a", revision: 1, content: "x".repeat(32769) })
    ], "d");
    test.eq(batch.map(o => o.result.content).join(), "deny,invalid_arguments,invalid_arguments,invalid_arguments,snapshot_limit");
    test.eq(s.changes().length, 0);
});

test("project context survives agent tool rounds and compaction outside journal history", async () => {
    const s = new Snapshot([file("AGENTS.md", "project-specific"), file("a", "old")]);
    const provider = new Scripted([[
        { kind: "delta", calls: [{ index: 0, id: "one", name: "edit",
            args: JSON.stringify({ path: "a", revision: 1, oldText: "old", newText: "done" }) }] },
        { kind: "finish", reason: "tool_calls" }, { kind: "done" }
    ], reply("done"), reply("summary"), reply("continued")]);
    const journal = new MemoryJournal("test", () => 1);
    const agent = new Agent({ provider, journal, project: projectContext(s, {}, "", ["a"]).messages,
        dispatch: codingTools(s, ["a"]), sleep: async () => {} });
    test.eq(await agent.run("change", "scripted", new Stop()), "completed");
    test.eq(s.get("a")?.content, "done");
    test.ok(await agent.compact("scripted"));
    test.eq(await agent.run("continue", "scripted", new Stop()), "completed");
    test.eq(provider.requests[0].tools.length, 6);
    test.ok(provider.requests[3].messages[1].content.includes("project-specific"));
    test.ok(!JSON.stringify(provider.requests[2]).includes("project-specific"));
    test.ok(!JSON.stringify(journal.history()).includes("project-specific"));
});

test("diff reports creation, newline-only changes and bounded results", async () => {
    const s = new Snapshot([]);
    const tools = codingTools(s, ["a"]);
    const write = (revision: number, content: string) => call("write", { path: "a", revision, content });
    const batch = await tools.dispatch(ctx(), [
        write(0, "a"), write(1, "a\n"), write(2, "é".repeat(3000)), call("read", { path: "a" })
    ], "diff");
    const [create, newline, large] = batch.slice(0, 3).map(o => JSON.parse(o.result.content));
    test.eq(create.removedLines, 0);
    test.eq(newline.firstChangedLine, 1);
    test.ok(newline.afterFinalNewline && !newline.beforeFinalNewline);
    test.ok(large.truncated);
    test.eq(batch[3].result.content, "line_too_large");
    test.eq(s.changes()[0].content.length, 3000);
});

test("project context counts against model limits before streaming", async () => {
    const s = new Snapshot([file("AGENTS.md", "x".repeat(6000))]);
    const provider = new Scripted([reply("unused")]);
    const agent = new Agent({ provider, journal: new MemoryJournal("test", () => 1),
        project: projectContext(s).messages, dispatch: codingTools(s), maxContext: 1800, sleep: async () => {} });
    test.eq(await agent.run("start", "scripted", new Stop()), "failed");
    test.eq(provider.requests.length, 0);
});

test("automatic selection uses expanded query, focus and explicit files first", () => {
    const s = new Snapshot([file("src/a.ts", "computeTotal"), file("other/a.ts", "computeTotal"),
        file("src/AGENTS.md", "rules"), file("other/AGENTS.md", "computeTotal"),
        file("manual", "explicit"), file(".psi/prompts/check.md", "computeTotal")]);
    const prompt = expandPrompt(s, "/check");
    const result = projectContext(s, { auto: 1, focus: "src", selected: ["manual"] }, prompt);
    test.eq(result.automatic.join(), "src/a.ts");
    test.eq(JSON.parse(result.messages[2].content).path, "manual");
    test.eq(projectContext(s, {}, prompt).automatic.length, 0);
    rejects(() => projectContext(s, { auto: 17 }, prompt));
});

test("automatic selection skips oversized candidates and continues within budget", () => {
    const s = new Snapshot([file("large.ts", "x".repeat(8000)), file("small", "computeTotal")]);
    const result = projectContext(s, { tokens: 200, auto: 1 }, "large.ts computeTotal");
    test.eq(result.omitted.join(), "large.ts");
    test.eq(result.automatic.join(), "small");
});

test("snapshot restoration advances revisions after undo and recreation", async () => {
    const s = new Snapshot([file("a", "initial")]);
    const start = s.copy();
    s.put("a", "changed", 1);
    s.put("b", "first", 0);
    s.restore(start);
    test.eq(s.get("a")?.revision, 3);
    test.eq(s.changes().length, 0);
    test.ok(!s.get("b"));
    rejects(() => s.put("a", "stale", 1));
    const batch = await codingTools(s, ["b"]).dispatch(ctx(), [
        call("write", { path: "b", revision: 0, content: "second" }),
        call("write", { path: "b", revision: 1, content: "stale" })
    ], "restore");
    test.eq(JSON.parse(batch[0].result.content).revision, 2);
    test.eq(batch[1].result.content, "stale_revision");
    test.eq(start.get("a")?.revision, 1);
});

test("selected tools share grants and cannot dispatch excluded calls", async () => {
    const s = new Snapshot([file("a", "initial")]);
    const all = codingTools(s, ["a"]);
    const selected = all.select(["read"]);
    test.eq(selected.schemas().map(t => t.name).join(), "read");
    test.eq(codingTools(s).schemas().length, 4);
    rejects(() => selected.select(["write"]));
    rejects(() => all.select(["read", "read"]));
    const phases: string[] = [];
    const result = await selected.dispatch({ ...ctx(), emit(e) {
        if (e.type === "operation") phases.push(e.phase);
    } }, [call("write", { path: "a", revision: 1, content: "changed" })], "disabled");
    test.eq(phases.join(), "proposed,denied");
    test.eq(result[0].result.content, "unavailable");
    test.eq(s.changes().length, 0);
    const read = call("read", { path: "a" });
    await selected.dispatch(ctx(), [read], "shared");
    test.eq((await all.dispatch(ctx(), [read], "shared"))[0].result.content, "already_used");
});

test("review permission is per path and delegation quota resets on a new turn", async () => {
    const snapshot = new Snapshot([file("a", "initial"), file("b", "other")]);
    let calls = 0;
    const tools = codingTools(snapshot, [], { paths: ["a"], async run() {
        calls++;
        return { ok: true, text: "ok", bytes: 2 };
    } });
    const allowed = call("delegate_review", { path: "a" });
    const blocked = await tools.select(["read"]).dispatch(ctx(), [allowed], "hidden");
    test.eq(blocked[0].result.content, "unavailable");
    const first = await tools.dispatch({ ...ctx(), turn: 1 }, [
        call("delegate_review", { path: "b" }), allowed, allowed
    ], "first");
    test.eq(first.map(o => o.result.content).join(), "deny,ok,review_limit");
    const second = await tools.dispatch({ ...ctx(), turn: 2 }, [allowed], "second");
    test.eq(second[0].result.content, "ok");
    test.eq(calls, 2);
});
