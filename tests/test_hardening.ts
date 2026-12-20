// SPDX-License-Identifier: AGPL-3.0-or-later
import { Snapshot } from "../lib/project/snapshot.ts";
import { prepare } from "../lib/project/prepare.ts";
import { inspect } from "../lib/project/inspection.ts";
import { inspectGuidance } from "../lib/project/guidance.ts";
import { codingTools } from "../lib/project/tools.ts";
import { Observations } from "../lib/project/evidence.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { options } from "../lib/standalone/options.ts";

function rejects(fn: () => unknown) {
    let refused = false;
    try { fn(); } catch { refused = true; }
    test.ok(refused);
}

test("large guidance is mandatory, scoped and complete with an explicit project allocation", () => {
    const content = "# Root\n~~~md\n## sample\n~~~\n" + "é".repeat(30000) + "\n## Last\nKeep this.";
    const files = [{path:"AGENTS.md",content},{path:"src/CLAUDE.md",content:"# Local"},
        {path:"src/a.ts",content:"x"},{path:"src/sub/AGENTS.md",content:"sibling"}];
    const input = { files, prompt:"task", context:{scoped:true, tokens:16000} };
    const { original, context } = prepare(input, ["src/a.ts"]);
    test.eq(context.guidance.join(), "AGENTS.md,src/CLAUDE.md");
    test.eq(JSON.parse(context.messages[1].content).content, content);
    const info = inspectGuidance(original, "src/a.ts");
    test.eq(info.instructions[0].sections.map(s => s.title).join(), "Root,Last");
    test.eq(info.instructions[0].sections[1].line, 6);
    test.eq(Snapshot.load(original.serialize()).get("AGENTS.md")?.content, content);
    rejects(() => prepare({...input, context:{tokens:2048}}, ["src/a.ts"]));
    rejects(() => new Snapshot([{path:"x.ts",content}]));
    rejects(() => new Snapshot([{path:"AGENTS.md",content:"é".repeat(32769)}]));
    rejects(() => options(["--project-tokens","8192"], "fixture"));
    rejects(() => options(["--locate","a","--definition","a"], "fixture"));
});

test("repository queries follow the live overlay and mask comments and strings", () => {
    const s = new Snapshot([
        {path:"src/a.ts",content:"export function run() {}"},
        {path:"b.js",content:'import { run } from "./src/a.ts";\n// run()\n"run()"; run();'},
        {path:"src/a.c",content:'#include <lib/a.h>\nvoid *make(int x) {\nreturn make(x);\n}'},
        {path:"include/lib/a.h",content:"void *make(int x);"}
    ]);
    const result = (kind: Parameters<typeof inspect>[1], target: string) => {
        const r = inspect(s,kind,target);
        if (!("matches" in r)) throw Error("missing results");
        return r;
    };
    test.eq(result("definition","run").total,1);
    test.eq(result("references","run").total,2);
    test.eq(result("callers","run").total,1);
    test.eq(result("callers","make").total,1);
    test.eq(result("definition","make").total,1);
    test.eq(result("impact","include/lib/a.h").total,1);
    test.eq(result("impact","src/a.ts").total,1);
    s.put("b.js","// removed",1);
    test.eq(result("impact","src/a.ts").total,0);
    test.eq(result("callers","run").total,0);
});

test("bounded reads preserve exact lines and reject stale continuations before cache hits", async () => {
    const s = new Snapshot([{path:"a",content:"a\nb\nc\nd\ne\n"}]);
    const observations = new Observations(s);
    const tools = codingTools(s, [], undefined, observations, false, 2);
    let count = 0;
    async function read(offset: number, revision?: number) {
        const id = String(++count);
        const call = { id, name:"read", arguments: JSON.stringify({path:"a",offset,limit:99,revision}) };
        return (await tools.dispatch({sessionId:"test",stop:new Stop(),emit(){}},[call],id))[0].result;
    }
    const first = JSON.parse((await read(1)).content);
    const second = JSON.parse((await read(first.next_offset,first.revision)).content);
    const last = JSON.parse((await read(second.next_offset,second.revision)).content);
    test.eq([...first.lines,...second.lines,...last.lines].join(""),"abcde");
    test.eq(last.next_offset, undefined);
    await read(3,1);
    test.eq(observations.summary().cacheHits,1);
    s.put("a","u\nv\nw",1);
    await read(3,2);
    test.eq((await read(3,1)).content,"stale_revision");
    test.eq(observations.summary().cacheHits,1);
    rejects(() => options(["--read-lines","0"],"fixture"));
    rejects(() => options(["--read-lines","101"],"fixture"));
});
