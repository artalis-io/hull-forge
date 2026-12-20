// SPDX-License-Identifier: AGPL-3.0-or-later
import { Snapshot } from "../lib/project/snapshot.ts";
import { planContext } from "../lib/project/planner.ts";
import { prepare } from "../lib/project/prepare.ts";
import { locate } from "../lib/project/lookup.ts";
import { Changes } from "../lib/project/changes.ts";
import { options } from "../lib/standalone/options.ts";

const files = [
    {path:"AGENT.md", content:"root"},
    {path:"src/CLAUDE.md", content:"shadowed"},
    {path:"src/AGENTS.md", content:"nested"},
    {path:"tests/AGENTS.md", content:"sibling"},
    {path:"src/x.ts", content:"// unrelated line\n".repeat(90) + "export function discoverThing() {}\n"},
    {path:"main.c", content:"discoverThingExtra(); discoverThing();"}
];

test("planner preserves scoped guidance, trims automatic source and invalidates on change and restart", () => {
    const input = { files, prompt:"discoverThing", context:{auto:2, mapTokens:128} };
    const {snapshot, context, prompt} = prepare(input, ["src/x.ts"], undefined, true);
    test.eq(context.guidance.join(), "AGENT.md,src/AGENTS.md");
    test.eq(prepare(input, ["src/x.ts"], ["read"], true).context.guidance.join(), context.guidance.join());
    test.eq(prepare(input, ["src/x.ts"]).context.guidance.join(), "AGENT.md");
    const plan = (s: Snapshot) => planContext(context.messages, s, context.automatic, prompt);
    const first = plan(snapshot);
    test.eq(first.summary.excerpts.join(), "src/x.ts");
    test.ok(first.summary.projectedEstimate < first.summary.originalEstimate);
    test.ok(JSON.stringify(first.messages).includes("function discoverThing()"));
    test.ok(JSON.stringify(first.messages).includes("nested"));
    test.ok(!JSON.stringify(first.messages).includes("shadowed"));
    const before = snapshot.copy();
    snapshot.put("src/x.ts","changed",1);
    const reopened = Snapshot.load(snapshot.serialize());
    test.ok(plan(reopened).summary.invalidated.includes("src/x.ts"));
    test.ok(plan(reopened).summary.invalidated.includes("symbolMap"));
    test.ok(!JSON.stringify(plan(reopened).messages).includes("function discoverThing()"));
    reopened.restore(before);
    test.ok(plan(reopened).summary.invalidated.includes("src/x.ts"));
    test.ok(!plan(before).summary.invalidated.length);
});

test("locate uses current revisions, whole identifiers and only selected guidance", () => {
    const s = new Snapshot(files);
    const result = locate(s, "discoverThing");
    test.eq(result.total, 2);
    test.eq(result.definitionHints[0].line, 91);
    test.eq(result.matches[0].column, 23);
    test.eq(result.matches[1].guidance.join(), "AGENT.md,src/AGENTS.md");
    s.put("src/x.ts", "renamed", 1);
    test.eq(locate(s, "discoverThing").total, 1);
    test.eq(locate(s, "renamed").matches[0].revision, 2);
    test.eq(options(["--locate","thing"], "").locate, "thing");
});

test("previewing pending files never confers approval", () => {
    const original = new Snapshot(files), s = original.copy();
    const changes = new Changes(original, s);
    const before = changes.begin();
    s.put("main.c", "edit", 1);
    changes.complete(before);
    test.eq(changes.preview().patch.length, 1);
    test.eq(changes.approve(["main.c"]).status, "unreviewed");
    changes.inspect();
    test.eq(changes.approve(["main.c"]).status, "approved");
});
