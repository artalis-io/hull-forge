// SPDX-License-Identifier: AGPL-3.0-or-later
import { selectionMessage, withSelection } from "../lib/project/inventory.ts";
import { catalog } from "../lib/standalone/catalog.ts";
import { options } from "../lib/standalone/options.ts";
import { Snapshot, bytes } from "../lib/project/snapshot.ts";
import { repositoryView } from "../lib/project/repository.ts";
import { codingTools } from "../lib/project/tools.ts";
import { inspect } from "../lib/project/inspection.ts";
import { Stop } from "../lib/protocol/cancel.ts";

test("development limits and explicit qualification are independent of provider identity", () => {
    const d = options(["--provider", "herding"], "a");
    test.eq([d.limits?.calls,d.limits?.rounds,d.seconds,d.window,d.output].join(), "64,48,900,65536,4096");
    const q = options(["--provider","herding","--profile","qualification"], "a");
    test.eq(q.limits, undefined);
    test.eq([q.seconds,q.window,q.output].join(), "180,8192,1024");
    const c = options(["--tool-calls","17","--rounds","8","--timeout","75"], "a");
    test.eq([c.limits?.calls,c.limits?.rounds,c.seconds,c.window,c.output].join(), "17,8,75,8192,1024");
    for (const invalid of [["--rounds","1"], ["--tool-calls","-1"], ["--timeout","901"],
        ["--profile","qualification","--rounds","12"], ["--profile","other"], ["--tool-calls","1.5"]]) {
        let rejected = false;
        try { options(invalid, "a"); } catch { rejected = true; }
        test.ok(rejected);
    }
});

test("indexed reads page immutable source, follow overlays and reject same-size replacement", async () => {
    const bodies = new Map([["AGENTS.md", "constraints"], ["a.ts", "old"],
        ["b.ts", "export function example() {}\n" + "line\n".repeat(9000)]]);
    let reads = 0;
    const select = (writable: string[]) => catalog([...bodies.keys()], writable, path => {
        reads++;
        return bodies.get(path)!;
    }, true);
    const initial = select(["a.ts"]);
    test.eq(initial.baseline, select([]).baseline);
    test.eq(initial.files.map(f => f.path).join(), "AGENTS.md,a.ts");
    const snapshot = new Snapshot(initial.files);
    const source = repositoryView(snapshot, initial.index);
    const dispatcher = codingTools(snapshot, ["a.ts"], undefined, undefined, false, 3, source);
    let id = 0;
    async function run(name: string, values: object) {
        const ctx = { sessionId: "dev", stop: new Stop(), emit() {} };
        const call = { id: String(++id), name, arguments: JSON.stringify(values) };
        return (await dispatcher.dispatch(ctx, [call], String(id)))[0].result;
    }
    reads = 0;
    test.ok((await run("ls", { path: "." })).content.includes("b.ts"));
    test.eq(reads, 0);
    for (const name of ["ls", "find", "grep"]) {
        const args = { path: ".", limit: 1, ...(name === "ls" ? {} : { pattern: name === "grep" ? "line" : "*" }) };
        const first = JSON.parse((await run(name, args)).content);
        test.eq(first.next_offset, 2);
        const second = JSON.parse((await run(name, { ...args, offset: first.next_offset })).content);
        test.eq(name === "grep" ? second.items[0].line : second.items[0], name === "grep" ? 3 : "a.ts");
    }
    test.eq(JSON.parse((await run("read", { path: "b.ts" })).content).next_offset, 4);
    test.eq((await run("write", { path: "b.ts", content: "x", revision: 1 })).content, "deny");
    snapshot.put("a.ts", "updated", 1);
    test.eq(source.get("a.ts")?.content, "updated");
    test.ok(JSON.stringify(inspect(source, "definition", "example")).includes("b.ts"));
    bodies.set("b.ts", bodies.get("b.ts")!.replace("example", "changed"));
    test.ok(initial.baseline !== select([]).baseline);
    test.eq((await run("read", { path: "b.ts", revision: 1, offset: 4 })).content, "workspace_changed");
    test.eq((await run("read", { path: "outside.ts" })).content, "missing_file");
    test.ok(!JSON.stringify(snapshot.serialize()).includes("b.ts"));
});

test("gross request cap is opt-in and separate from rounds", () => {
    const job = ["--headless", "--include", "a", "task"];
    test.eq(options(job, "a").requests, undefined);
    const bounded = options(["--requests","4",...job], "a");
    test.eq(bounded.requests, 4);
    test.eq(bounded.limits?.rounds, 48);
    for (const args of [["--requests","4"], ["--requests","1",...job], ["--requests","97",...job],
        ["--requests","2.5",...job], ["--requests","4","--requests","4",...job],
        ["--profile","qualification","--requests","4",...job]]) {
        let rejected = false;
        try { options(args, "a"); } catch { rejected = true; }
        test.ok(rejected);
    }
});

test("required final selection is explicitly scoped to bounded writable Herding Sparks jobs", () => {
    const job = ["--headless", "--allow-write", "a", "--include", "a", "task"];
    const flags = ["--provider", "herding", "--requests", "4", "--batch-edits"];
    test.eq(options([...flags, ...job], "a").requireFinalTool, false);
    test.eq(options(["--required-final-tool", ...flags, ...job], "a").requireFinalTool, true);
    for (const invalid of [flags.slice(2), flags.slice(0, 4), [...flags.slice(0, 2), flags[4]]]) {
        let denied = false;
        try { options(["--required-final-tool", ...invalid, ...job], "a"); } catch { denied = true; }
        test.ok(denied);
    }
});

test("engineering inventory is bounded, lazy and reflects the live overlay", () => {
    const job = ["--headless", "--include", "a", "task"];
    test.eq(options(job, "a").engineering, false);
    test.eq(options(["--engineering", ...job], "a").engineering, true);
    for (const flags of [[], ["--profile","qualification",...job]]) {
        let denied = false;
        try { options(["--engineering", ...flags], "a"); } catch { denied = true; }
        test.ok(denied);
    }
    const snapshot = new Snapshot([{ path: "a", content: "secret" }]);
    const paths = ["a","b"];
    const source = repositoryView(snapshot, { paths: () => paths, get() { throw Error("unexpected read"); } });
    const describe = () => selectionMessage(source, snapshot, ["a"]);
    test.eq(describe().role, "user");
    test.ok(!describe().content.includes("secret"));
    test.eq(JSON.parse(describe().content).files[1].editable, false);
    snapshot.put("a", "new", 1);
    test.eq(JSON.parse(describe().content).files[0].revision, 2);
    paths.push(...Array.from({ length: 60 }, (_, i) => String(i)));
    test.eq(JSON.parse(describe().content).complete, false);
    test.eq(JSON.parse(describe().content).selectedFiles, 62);
});

test("engineering read pages compact ranges in order under one byte cap and rejects stale or invalid input", async () => {
    const snapshot = new Snapshot([{ path: "a", content: "x\n".repeat(300) },
        { path: "b", content: "é💡\n".repeat(800) }]);
    test.ok(!codingTools(snapshot).schemas().some(s => s.name === "read_batch"));
    const dispatcher = codingTools(snapshot, [], undefined, undefined, false, undefined, snapshot, undefined, false, false, true);
    let id = 0;
    async function run(reads: object[] | string) {
        const call = { id: String(++id), name: "read", arguments: typeof reads === "string" ? reads : JSON.stringify({ reads }) };
        return (await dispatcher.dispatch({ sessionId: "test", stop: new Stop(), emit() {} }, [call], String(id)))[0].result;
    }
    const pages = JSON.parse((await run([{ path: "a" }, { path: "b", offset: 2, limit: 2 }])).content);
    test.eq(pages[0].next_offset, 257);
    test.eq(pages[1].source, "é💡\né💡");
    const result = await run(Array(4).fill({ path: "b" }));
    test.ok(!result.error && JSON.parse(result.content).every((p: any) => p.next_offset === p.source.split("\n").length + 1));
    test.eq((await run([{path:"a"},{path:"outside"}])).content, "outside_selection");
    snapshot.put("a","new",1);
    test.eq((await run([{path:"a", revision:1}])).content, "stale_revision");
    test.eq((await run([{path:"a",offset:2}])).content, "invalid_offset");
    for (const invalid of [[], Array(5).fill({path:"a"}), [{path:"../a"}], [{path:"a",limit:0}],
        '{"reads":[{"path":"b","path":"a"}]}']) test.eq((await run(invalid)).content, "invalid_arguments");
});

function rangeReader(snapshot: Snapshot, cap?: number) {
    const tools = codingTools(snapshot, [], undefined, undefined, false, cap, snapshot, undefined, false, false, true);
    let id = 0;
    return async (reads: object[]) => {
        const call = { id: String(++id), name: "read", arguments: JSON.stringify({ reads }) };
        return (await tools.dispatch({ sessionId: "ranges", stop: new Stop(), emit() {} }, [call], String(id)))[0].result;
    };
}

test("distinct files receive bounded pages while repeated paths share their allocation", async () => {
    const paths = ["a","b","c","d"].map(path => ({ path }));
    const read = rangeReader(new Snapshot(paths.map(row => ({ ...row, content: "ü".repeat(34).concat("\n").repeat(200) }))));
    for (const n of [2,3,4]) {
        const result = await read(paths.slice(0,n));
        test.ok(!result.error && bytes(result.content) <= 12288 && bytes(result.content) > 7000);
        for (const page of JSON.parse(result.content)) {
            test.ok(bytes(JSON.stringify(page)) <= 4096);
            test.eq(page.next_offset, page.source.split("\n").length + 1);
        }
    }
    const [a,b,c] = JSON.parse((await read([paths[0],paths[1],paths[0]])).content);
    test.ok(bytes(JSON.stringify(a)) + bytes(JSON.stringify(c)) <= 4096);
    test.ok(b.next_offset > a.next_offset);
});

test("C navigation binds lexical definitions to current source and observes absolute continuation offsets", async () => {
    const content = ['int f(int x);', '/* int f() { } */', '#define f(x) {x}', 'static int',
        'f(int x)', '{', '  if (x) { puts("}"); }', '  return x;', '}', 'int g(void) { return f(1); }'].join("\r\n");
    const snapshot = new Snapshot([{path:"a.c",content},{path:"b.ts",content}]);
    const read = rangeReader(snapshot, 2);
    const f = {path:"a.c", functionName:"f", revision:1};
    const hints = JSON.parse(selectionMessage(snapshot,snapshot,[]).content).files[0].cFunctionHints;
    test.eq(hints[0].join(), "f,4,9");
    const first = JSON.parse((await read([f])).content)[0];
    test.eq(first.offset, 4);
    test.eq(first.next_offset, 6);
    const tail = JSON.parse((await read([{...f,offset:8}])).content)[0];
    test.eq(tail.next_offset, undefined);
    test.ok(!tail.source.includes("int g"));
    test.eq((await read([{...f,offset:10}])).content,"invalid_offset");
    test.eq((await read([{...f,path:"b.ts"}])).content,"function_unresolved");
    test.eq((await read([{...f,functionName:"f.*"}])).content,"invalid_arguments");
    snapshot.put("a.c", content + "\nint f(void) { return 2; }",1);
    test.eq((await read([f])).content,"stale_revision");
    test.eq((await read([{...f,revision:2}])).content,"function_unresolved");
});

test("C navigation skips attribute groups and preserves nested callback parameters", async () => {
    const content = [
        "static __attribute__((unused)) void real_function(void) {}",
        "int suffix(int x) __attribute__((unused)) { return x; }",
        "static void visit(void (*callback)(int)) { callback(1); }"
    ].join("\n");
    const snapshot = new Snapshot([{path:"attrs.c", content}]);
    const read = rangeReader(snapshot);
    const hints = JSON.parse(selectionMessage(snapshot, snapshot, []).content).files[0].cFunctionHints;
    test.eq(JSON.stringify(hints), JSON.stringify([["visit",3,3]]));
    for (const functionName of ["__attribute__", "real_function", "suffix"]) {
        test.eq((await read([{path:"attrs.c", functionName}])).content, "function_unresolved");
    }
    const result = await read([{path:"attrs.c", functionName:"visit"}]);
    test.eq(JSON.parse(result.content)[0].source, content.split("\n")[2]);
});

test("selection fits remaining serialized project allocation without displacing guidance", () => {
    const snapshot = new Snapshot(Array.from({ length: 25 }, (_, n) =>
        ({ path: "src/filename_for_testing" + n + ".c", content: "int a(void) { return 1; }" })));
    const project = [{ role: "system" as const, content: "mandatory guidance" }];
    const small = withSelection(project, snapshot, snapshot, [], 128);
    test.ok(JSON.stringify(small).length <= 128 * 4);
    test.eq(small[0].content, project[0].content);
    test.eq(JSON.parse(small[1].content).complete, false);
    test.eq(withSelection(project, snapshot, snapshot, [], 24).length, 1);
    test.eq(project.length, 1);
});

test("timer reads accept current revisions across profiles and refuse stale or mixed shapes", async () => {
    const paths = ["include/keel/timer.h", "src/timer.c", "tests/test_timer.c"];
    for (const engineering of [false, true]) for (const cap of [undefined, 1]) {
        const snapshot = new Snapshot(paths.map(path => ({ path, content: "first\nsecond\n" })));
        const tools = codingTools(snapshot, [], undefined, undefined, false, cap, snapshot, undefined, false, false, engineering);
        const schemas = tools.schemas().filter(s => s.name.startsWith("read"));
        test.eq(schemas.length, 1);
        test.eq(schemas[0].name, "read");
        const properties = schemas[0].parameters.properties as Record<string, unknown>;
        test.ok(Object.hasOwn(properties, "revision"));
        test.eq(Object.hasOwn(properties, "reads"), engineering);
        let seq = 0;
        async function run(...args: object[]) {
            const calls = args.map(a => ({ name: "read", id: String(++seq), arguments: JSON.stringify(a) }));
            return (await tools.dispatch({sessionId:"timer",stop:new Stop(),emit(){}}, calls, String(seq))).map(o => o.result);
        }
        const original = paths.map(path => ({ path, revision: 1 }));
        const results = await run(...original);
        for (const result of results) {
            const page = JSON.parse(result.content);
            test.eq(page.revision, 1);
            test.eq(page.lines.length, cap ?? 2);
            test.ok(page.evidence);
        }
        const batch = (await run({reads: original}))[0];
        if (engineering) test.eq(JSON.parse(batch.content)[0].source, cap ? "first" : "first\nsecond");
        else test.eq(batch.content, "invalid_arguments");
        snapshot.put(paths[1], "replaced", 1);
        test.eq((await run(original[1]))[0].content, "stale_revision");
        if (engineering) test.eq((await run({reads:original}))[0].content, "stale_revision");
        for (const bad of [{}, {reads:original, path:paths[0]}, {reads:original, revision:1},
            {path:paths[1],revision:"2"}, {path:paths[1],revision:-1}])
            test.eq((await run(bad))[0].content,"invalid_arguments");
    }
});

test("reasoning effort is opt-in and restricted to Herding Sparks", () => {
    const job = ["--provider", "herding", "--headless", "--include", "a", "task"];
    test.eq(options(job, "a").reasoningEffort, undefined);
    test.eq(options(["--reasoning-effort", "low", ...job], "a").reasoningEffort, "low");
    for (const invalid of [
        ["--reasoning-effort", "low", "--headless", "--include", "a", "task"],
        ["--reasoning-effort", "high", ...job],
        ["--reasoning-effort", "low", "--reasoning-effort", "low", ...job],
        ["--provider", "herding", "--reasoning-effort", "low", "--list", "--include", "a"]
    ]) {
        let denied = false;
        try { options(invalid, "a"); } catch { denied = true; }
        test.ok(denied);
    }
});

test("engineering read protocol adapts schema to selection, tolerates empty functionName and reports end/eof/lines", async () => {
    const tsSnap = new Snapshot([
        { path: "lib/demo.ts", content: "export function alpha() { return 1; }\nexport function beta() { return 2; }\n" },
        { path: "lib/empty.ts", content: "" }
    ]);
    const tsTools = codingTools(tsSnap, [], undefined, undefined, false, 1, tsSnap, undefined, true, false, true);
    const tsReadSchema = tsTools.schemas().find(s => s.name === "read")!.parameters as any;
    test.ok(!Object.hasOwn(tsReadSchema.properties.reads.items.properties, "functionName"));
    const inv = JSON.parse(selectionMessage(tsSnap, tsSnap, []).content);
    test.eq(inv.files[0].lines, 2);
    test.eq(inv.files[1].lines, 0);

    let id = 0;
    async function dispatch(tools: ReturnType<typeof codingTools>, reads: object[]) {
        const call = { id: String(++id), name: "read", arguments: JSON.stringify({ reads }) };
        return (await tools.dispatch({ sessionId: "proto", stop: new Stop(), emit() {} }, [call], String(id)))[0].result;
    }
    const tsPages = JSON.parse((await dispatch(tsTools, [{ path: "lib/demo.ts", offset: 1 }, { path: "lib/empty.ts" }])).content);
    test.eq(tsPages[0].end, 1);
    test.eq(tsPages[0].eof, false);
    test.eq(tsPages[0].next_offset, 2);
    test.eq(tsPages[1].end, 0);
    test.eq(tsPages[1].eof, true);
    test.eq(tsPages[1].next_offset, undefined);

    const tsTail = JSON.parse((await dispatch(tsTools, [{ path: "lib/demo.ts", offset: 2 }])).content)[0];
    test.eq(tsTail.end, 2);
    test.eq(tsTail.eof, true);
    test.eq(tsTail.next_offset, undefined);

    const cSnap = new Snapshot([{ path: "src/a.c", content: "int f(void) {\n  return 1;\n}\n" }]);
    const cTools = codingTools(cSnap, [], undefined, undefined, false, undefined, cSnap, undefined, true, false, true);
    const cReadSchema = cTools.schemas().find(s => s.name === "read")!.parameters as any;
    test.ok(Object.hasOwn(cReadSchema.properties.reads.items.properties, "functionName"));
    const emptyFn = await dispatch(cTools, [{ path: "src/a.c", offset: 1, functionName: "" }]);
    test.ok(!emptyFn.error);
    const cPage = JSON.parse(emptyFn.content)[0];
    test.eq(cPage.end, 3);
    test.eq(cPage.eof, true);
    test.eq((await dispatch(cTools, [{ path: "src/a.c", functionName: "bad.*" }])).content, "invalid_arguments");
});

test("stream-life option is bounded to 1-240s and clamped by task timeout", () => {
    const base = ["--provider", "herding", "--headless", "--include", "a", "task"];
    test.eq(options(base, "a").streamLife, 240);
    test.eq(options(["--timeout", "90", ...base], "a").streamLife, 90);
    test.eq(options(["--timeout", "240", "--stream-life", "120", ...base], "a").streamLife, 120);
    test.eq(options(["--timeout", "240", "--stream-life", "240", ...base], "a").streamLife, 240);
    for (const bad of [
        ["--stream-life", "0", ...base],
        ["--stream-life", "241", ...base],
        ["--stream-life", "12.5", ...base],
        ["--timeout", "60", "--stream-life", "90", ...base],
        ["--stream-life", "60", "--stream-life", "60", ...base]
    ]) {
        let denied = false;
        try { options(bad, "a"); } catch { denied = true; }
        test.ok(denied);
    }
});
