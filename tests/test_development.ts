// SPDX-License-Identifier: AGPL-3.0-or-later
import { catalog } from "../lib/standalone/catalog.ts";
import { options } from "../lib/standalone/options.ts";
import { Snapshot } from "../lib/project/snapshot.ts";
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
