// SPDX-License-Identifier: AGPL-3.0-or-later
import { discover } from "../lib/resources/catalog.ts";
import { expandPrompt } from "../lib/resources/prompts.ts";
import { Snapshot } from "../lib/project/snapshot.ts";
import { prepare } from "../lib/project/prepare.ts";
import { codingTools } from "../lib/project/tools.ts";
import { Stop } from "../lib/protocol/cancel.ts";

const file = (path: string, content: string) => ({ path, content });
const skill = (dir: string, header: string, body = "Read references/check.md") =>
    file(dir + "/SKILL.md", "---\n" + header + "\n---\n" + body);
const files = [
    skill(".psi/skills/team/review", 'description: "Check changes"'),
    file(".psi/skills/team/review/references/check.md", "marker-resource"),
    skill(".pi/skills/manual", "description: private-marker\ndisable-model-invocation: true", "manual-body"),
    skill(".agents/skills/report", "description: Write reports"),
    file(".pi/prompts/check.md", "Inspect $1")
];

test("skills are advertised by metadata only after opt-in and excluded from ranking", () => {
    const input = { files, prompt: "marker-resource manual-body", context: { auto: 5 } };
    const off = prepare(input, []);
    test.eq(off.context.advertised.length, 0);
    test.eq(off.context.automatic.length, 0);
    const on = prepare({ ...input, context: { skills: true, auto: 5 } }, []);
    test.eq(on.context.advertised.join(), "review,report");
    const messages = JSON.stringify(on.context.messages);
    test.ok(messages.includes("Check changes"));
    for (const hidden of ["private-marker", "manual-body", "marker-resource", "references/check.md"])
        test.ok(!messages.includes(hidden));
    test.eq(on.context.messages[0].role, "system");
    test.ok(on.context.messages.slice(1).every(m => m.role === "user"));
});

test("explicit skill arguments stay literal and templates use the initial snapshot", () => {
    const p = prepare({ files, prompt: "/skill:manual /approve $1" }, []);
    const request = JSON.parse(p.prompt);
    test.eq(request.directory, ".pi/skills/manual");
    test.eq(request.instructions, "manual-body");
    test.eq(request.request, "/approve $1");
    p.snapshot.put(".pi/prompts/check.md", "later", 1);
    test.eq(expandPrompt(p.original, "/prompt:check 'two words'", p.catalog), "Inspect two words");
    test.eq(expandPrompt(p.original, "/check single", p.catalog), "Inspect single");
});

test("resource collisions, hidden directories, bundle boundaries and metadata limits", () => {
    const s = new Snapshot([...files,
        skill(".pi/skills/review", "description: duplicate"),
        skill(".psi/skills/.internal", "description: hidden"),
        skill(".psi/skills/node_modules/dep", "description: ignored"),
        skill(".psi/skills/team/review/example", "description: bundled"),
        skill(".agents/skills/bad--name", "description: invalid"),
        skill(".agents/skills/duplicate", "description: first\ndescription: last"),
        skill(".agents/skills/oversize", "description: " + "é".repeat(513)),
        skill(".agents/skills/header", "description: ok\ncomment: " + "a".repeat(8200)),
        skill(".agents/skills/badflag", "description: ok\ndisable-model-invocation: maybe"),
        file(".psi/prompts/check.md", "first"),
        file(".pi/skills/win/SKILL.md", "\uFEFF---\r\ndescription: 'Windows'\r\n---\r\nBody")
    ]);
    const result = discover(s);
    test.eq(result.skills.map(s => s.name).join(), "review,manual,win,report");
    test.eq(result.diagnostics.filter(d => d.reason === "invalid_skill").length, 5);
    test.eq(result.diagnostics.filter(d => d.reason.startsWith("duplicate")).length, 2);
    test.eq(expandPrompt(s, "/check"), "first");
    test.eq(JSON.parse(expandPrompt(s, "/skill:win")).instructions, "Body");
});

test("skill advertisements respect project budget and oversized activations fail", () => {
    const input = [skill(".psi/skills/a", "description: " + "a".repeat(900)),
        skill(".psi/skills/b", "description: small", "x".repeat(8192))];
    const p = prepare({ files: input, prompt: "test", context: { skills: true, tokens: 200 } }, []);
    test.eq(p.context.advertised.join(), "b");
    test.eq(p.context.omitted.join(), input[0].path);
    for (const prompt of ["/skill:b", "/skill:unknown", "/skill:../escape"]) {
        let rejected = false;
        try { expandPrompt(p.original, prompt); } catch { rejected = true; }
        test.ok(rejected);
    }
});

test("bundled resources use ordinary tools and metadata grants no permissions", async () => {
    const path = files[1].path;
    const p = prepare({ files: [...files, skill(".pi/skills/write", "description: modify\nallowed-tools: write")],
        prompt: "/skill:write" }, []);
    const batch = await codingTools(p.snapshot).dispatch({ sessionId: "test", stop: new Stop(), emit() {} }, [
        { id: "read", name: "read", arguments: JSON.stringify({ path }) },
        { id: "write", name: "write", arguments: JSON.stringify({ path, revision: 1, content: "x" }) }
    ], "skill");
    test.eq(JSON.parse(batch[0].result.content).lines[0], "marker-resource");
    test.eq(batch[1].result.content, "unavailable");
    test.eq(p.snapshot.changes().length, 0);
});
