// SPDX-License-Identifier: AGPL-3.0-or-later
import { citations, currentCitations, validateCitation } from "../lib/project/citations.ts";
import { Snapshot } from "../lib/project/snapshot.ts";
import { spanRef } from "../lib/project/reference.ts";

function source() {
    return new Snapshot([{path:"src/a.ts", content:"export function run() {}\r\nconst value = run();\r\n// run()\n"},
        {path:"b.rs", content:"fn run() {}"}, {path:"c.c", content:"int run(void) { return 1; }\nint x = run();"}]);
}

test("reference scope remains distinct from semantics", () => {
    const s = source();
    const result = citations(s, "See `src/a.ts` src/a.ts:1#def=run src/a.ts:2#call=run, src/a.ts:2#quote=`run();` b.rs:1#def=run src/a.ts:3#call=run");
    test.eq(result?.items.map(it => it.status).join(), "verified,verified,verified,verified,unverified,unverified");
    test.eq(citations(s, "c.c:1#def=run c.c:2#call=run")?.items.map(it => it.status).join(), "verified,verified");
    test.eq(citations(s, "incorrect claim (src/a.ts:2)")?.items[0].reason, "location_only");
    test.eq(citations(s, "unrelated text"), undefined);
    test.eq(validateCitation(s, {path:"src/a.ts",kind:"span",line:2}).revision, 1);
});

test("contradictions never move line numbers or introduce replacement text", () => {
    const s = source();
    const result = citations(s, "src/a.ts:77 src/a.ts:81 src/a.ts:0 missing.ts:1 src/a.ts:1#def=other src/a.ts:2#quote=`hidden`");
    test.eq(result?.items.length, 6);
    test.ok(result?.items.every(it => it.status === "contradicted"));
    test.eq(result?.items[0].line, 77);
    test.ok(!JSON.stringify(result).includes("hidden"));
    test.ok(citations(s, "src/a.ts:2 ".repeat(9))?.truncated);
    test.eq(citations({paths: () => [], get() { throw Error("changed"); }}, "src/a.ts:1")?.items[0].status, "unverified");
});

test("span evidence is bound to the exact file, revision and extent", () => {
    const s = source();
    s.put("árvíz/space path", "text", 0);
    const unicode = spanRef(s.get("árvíz/space path")!, 1);
    test.eq(citations(s, unicode)?.items[0].status, "verified");
    const ref = spanRef(s.get("src/a.ts")!, 1, 2);
    test.eq(citations(s, ref)?.items[0].status, "verified");
    test.eq(citations(s, ref.replace("1-2","2"))?.items[0].status, "contradicted");
    test.eq(citations(s, ref.replace("src/a.ts","c.c"))?.items[0].status, "contradicted");
    const fresh = new Snapshot([{path:"src/a.ts",content:"one\ntwo"}]);
    test.eq(citations(fresh, ref)?.items[0].reason, "binding_mismatch");
    s.put("src/a.ts", s.get("src/a.ts")!.content, 1);
    test.eq(citations(s, ref)?.items[0].reason, "binding_mismatch");
});

test("ambiguous lexical hits and bare carriage returns do not verify", () => {
    const declarations = new Snapshot([{path:"api.ts", content:"interface I {\n  run();\n}\nclass C {\n run()\n {}\n}"}]);
    const members = citations(declarations, "api.ts:2#call=run api.ts:5#call=run")!;
    test.eq(members.items.map(row => row.status).join(), "unverified,unverified");
    const s = new Snapshot([{path:"x.ts",content:"class C { run() {} }\nconst p = /run()/;\nrun(): void;"},
        {path:"y.ts",content:"one\rtwo\nthree"}]);
    const checks = citations(s, "x.ts:1#call=run x.ts:2#call=run x.ts:3#call=run y.ts:2#quote=`two` `console.log`")!;
    test.eq(checks.items.length, 5);
    test.ok(checks.items.every(row => row.status === "unverified"));
    const checked = citations(s, "x.ts:1")!;
    const stale = currentCitations({paths: () => [], get() { throw Error("changed"); }}, checked);
    test.eq(stale.items[0].reason, "stale_source");
    test.eq(checked.items[0].status, "verified");
});
