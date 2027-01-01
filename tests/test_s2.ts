// SPDX-License-Identifier: AGPL-3.0-or-later
import { reviewSaved, exportSaved } from "../lib/project/saved.ts";
import { checkSelection } from "../lib/standalone/verifier.ts";
import { Changes } from "../lib/project/changes.ts";
import { Browser } from "../lib/project/browsing.ts";
import { codingTools } from "../lib/project/tools.ts";
import { Snapshot } from "../lib/project/snapshot.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { newTask, updateTask, taskMessage } from "../lib/project/task.ts";
import { exchange, externalStatus, repairHandoff } from "../lib/verification/external.ts";
import { boundedFailureExcerpt } from "../lib/verification/records.ts";
import { options } from "../lib/standalone/options.ts";

function rejects(fn: () => unknown) {
    let refused = false;
    try { fn(); } catch { refused = true; }
    test.ok(refused);
}

test("edit_batch checks every grant and revision before publishing either file", async () => {
    const s = new Snapshot(["a", "b"].map(path => ({ path, content: "x\r\nyy" })));
    const before = JSON.stringify(s.serialize());
    const edit = (path: string) => ({ path, revision: 1, oldText: "x", newText: "z" });
    const a = edit("a"), b = edit("b");
    async function run(edits: unknown[], paths = ["a","b"], enabled = true) {
        const tools = codingTools(s, paths, undefined, undefined, enabled);
        const ctx = { sessionId: "test", stop: new Stop(), emit() {} };
        const call = { id: "batch", name: "edit_batch", arguments: JSON.stringify({ edits }) };
        return (await tools.dispatch(ctx, [call], "m"))[0].result;
    }
    test.eq((await run([a,b], ["a","b"], false)).content, "unavailable");
    test.eq((await run([a,b], ["a"])).content, "deny");
    test.eq((await run([a,a])).content, "invalid_arguments");
    test.eq((await run([a,{ ...b, revision: 2 }])).content, "stale_revision");
    test.eq((await run([a,{ ...b, oldText: "y" }])).content, "ambiguous_match");
    test.eq((await run([a,{ ...b, newText: "x".repeat(32768) }])).content, "snapshot_limit");
    test.eq((await run([b, a, { ...a, oldText: "x\r\n" }])).content, "overlapping_edits");
    test.eq((await run([a, { ...a, oldText: "yy", revision: 2 }])).content, "stale_revision");
    test.eq(JSON.stringify(s.serialize()), before);
    test.ok(!(await run([a,b])).error);
    for (const path of s.paths()) {
        test.eq(s.get(path)?.revision, 2);
        test.eq(s.get(path)?.content, "z\r\nyy");
    }
    const first = { ...a, revision: 2, oldText: "z", newText: "yy" };
    test.ok(!(await run([{ ...first, oldText: "yy", newText: "z" }, first])).error);
    test.eq(s.get("a")?.content, "yy\r\nz");
    test.eq(s.get("a")?.revision, 3);
    rejects(() => options(["--batch-edits"], "fixture"));
    test.ok(options(["--batch-edits","--allow-write","a"], "fixture").batches);
});

test("conditional empty edit_batch finalization requires valid unfinalized turn overlay without prior failures", async () => {
    const completion = { complete: true, summary: "done", questions: [] };
    const mkTools = (s: Snapshot, writable: string[], base?: Snapshot) =>
        codingTools(s, writable, undefined, undefined, true, undefined, s, undefined, false, true, false, base);
    const run = async (tools: ReturnType<typeof codingTools>, name: string, args: unknown, id: string, turn = 1) =>
        (await tools.dispatch({ sessionId: "fin", turn, stop: new Stop(), emit() {} },
            [{ id, name, arguments: JSON.stringify(args) }], id))[0];

    // 1. Unchanged overlay refused.
    const unchanged = new Snapshot([{ path: "a", content: "old" }]);
    const tUnchanged = mkTools(unchanged, ["a"]);
    const rUnchanged = await run(tUnchanged, "edit_batch", { edits: [], completion }, "u1");
    test.eq(rUnchanged.result.content, "invalid_arguments");
    test.ok(!rUnchanged.terminate);

    // 2. Incremental edit followed by empty finalization succeeds once; repeated finalization refused.
    const inc = new Snapshot([{ path: "a", content: "old" }]);
    const tInc = mkTools(inc, ["a"]);
    test.ok(!(await run(tInc, "edit", { path: "a", revision: 1, oldText: "old", newText: "new" }, "e1")).result.error);
    const rFin = await run(tInc, "edit_batch", { edits: [], completion }, "f1");
    test.ok(!rFin.result.error && rFin.terminate && rFin.answer === "done");
    test.eq(JSON.parse(rFin.result.content).finalized[0].path, "a");
    test.eq(JSON.parse(rFin.result.content).finalized[0].revision, 2);
    const rRepeat = await run(tInc, "edit_batch", { edits: [], completion }, "f2");
    test.eq(rRepeat.result.content, "already_finalized");
    test.ok(!rRepeat.terminate);

    // 3. Edit reverted back to baseline is unchanged and refused.
    const rev = new Snapshot([{ path: "a", content: "old" }]);
    const tRev = mkTools(rev, ["a"]);
    test.ok(!(await run(tRev, "edit", { path: "a", revision: 1, oldText: "old", newText: "tmp" }, "r1")).result.error);
    test.ok(!(await run(tRev, "edit", { path: "a", revision: 2, oldText: "tmp", newText: "old" }, "r2")).result.error);
    const rRev = await run(tRev, "edit_batch", { edits: [], completion }, "r3");
    test.eq(rRev.result.content, "invalid_arguments");
    test.ok(!rRev.terminate);

    // 4. Failed edit in the same turn blocks empty finalization (never hides prior mutation failure).
    const failSnap = new Snapshot([{ path: "a", content: "old" }, { path: "b", content: "old" }]);
    const tFail = mkTools(failSnap, ["a", "b"]);
    test.ok(!(await run(tFail, "edit", { path: "a", revision: 1, oldText: "old", newText: "new" }, "m1")).result.error);
    test.eq((await run(tFail, "edit", { path: "b", revision: 1, oldText: "missing", newText: "new" }, "m2")).result.content, "no_match");
    const rAfterFail = await run(tFail, "edit_batch", { edits: [], completion }, "m3");
    test.eq(rAfterFail.result.content, "mutation_failed");
    test.ok(!rAfterFail.terminate);

    // 5. Stale / externally mutated / prior-turn overlay refused.
    const staleSnap = new Snapshot([{ path: "a", content: "old" }]);
    const tStale = mkTools(staleSnap, ["a"]);
    test.ok(!(await run(tStale, "edit", { path: "a", revision: 1, oldText: "old", newText: "new" }, "s1", 1)).result.error);
    // Different turn without new mutation -> stale_overlay.
    test.eq((await run(tStale, "edit_batch", { edits: [], completion }, "s2", 2)).result.content, "stale_overlay");
    // External mutation outside tool pipeline -> stale_overlay.
    staleSnap.put("a", "external", 2);
    test.eq((await run(tStale, "edit_batch", { edits: [], completion }, "s3", 1)).result.content, "stale_overlay");

    // 6. Pending change outside writable grants refused with deny.
    const preBase = new Snapshot([{ path: "a", content: "old" }, { path: "b", content: "old" }]);
    const preWork = preBase.copy();
    preWork.put("b", "other", 1);
    const tScope = mkTools(preWork, ["a"], preBase);
    test.ok(!(await run(tScope, "edit", { path: "a", revision: 1, oldText: "old", newText: "new" }, "p1")).result.error);
    test.eq((await run(tScope, "edit_batch", { edits: [], completion }, "p2")).result.content, "deny");
});

test("task steps remain separate from obligations and revision-scoped evidence", () => {
    let task = newTask("a".repeat(64), "fix it");
    for (const [field, value] of [["plan","inspect"],["done","1"],["blocked","need tests"],
        ["constraint","keep ABI"],["obligation","verify"],["evidence","old result"]])
        task = updateTask(task, field, value, "old");
    const text = taskMessage(JSON.parse(JSON.stringify(task)), "new", 4096).content;
    for (const part of ["inspect","need tests","keep ABI","verify"]) test.ok(text.includes(part));
    test.ok(!text.includes("old result"));
    rejects(() => updateTask(task, "done", "1", ""));
    rejects(() => updateTask(task, "reopen", "0", ""));
    task = updateTask(task, "reopen", "1", "");
    task = updateTask(task, "unblock", "", "");
    test.ok(!task.blocker && !task.steps![0].done && task.obligations.length === 1);
});

test("external verification correlates one untrusted report and never establishes acceptance", () => {
    const scope = { session: "s", baseline: "a".repeat(64), overlay: "b".repeat(64) };
    const open = exchange(undefined, scope, false, "export suite");
    const report = { ...open.request, exit: 0, result: "passed", diagnostic: "" };
    const cmd = "import " + JSON.stringify(report);
    rejects(() => exchange(open, scope, true, cmd));
    for (const key of ["session","baseline","overlay","recipe","operation","version","exit","result","extra"])
        rejects(() => exchange(open, scope, false, "import " + JSON.stringify({ ...report, [key]: "other" })));
    const saved = exchange(open, scope, false, cmd);
    test.eq(externalStatus(saved, scope, false), "reported_pass");
    rejects(() => exchange(saved, scope, false, cmd));
    for (const key of ["session","baseline","overlay"]) {
        const stale = { ...scope, [key]: "c".repeat(64) };
        test.eq(externalStatus(saved, stale, false), "stale");
        rejects(() => exchange(open, stale, false, cmd));
    }
    test.eq(exchange(open, scope, false, "import " + JSON.stringify({ ...report,
        result: "interrupted", exit: null })).report?.outcome, "inconclusive");
});

test("bounded failure excerpts enforce limits and reject invalid input", () => {
    const within = boundedFailureExcerpt("short", 5);
    test.ok(within && within.text === "short" && within.clipped === false);
    const clipped = boundedFailureExcerpt("123456789", 6);
    test.ok(clipped && clipped.text === "123..." && clipped.clipped === true);
    const minimum = boundedFailureExcerpt("123456789", 4);
    test.ok(minimum && minimum.text === "1..." && minimum.clipped === true);
    test.eq(boundedFailureExcerpt("a\0b", 10), undefined);
    for (const maxChars of [3, 4.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
        test.eq(boundedFailureExcerpt("abcdef", maxChars), undefined);
});

test("repair requires an explicit matching failure and consumes only one handoff", () => {
    const scope = { session: "s", baseline: "a".repeat(64), overlay: "b".repeat(64) };
    const open = exchange(undefined, scope, false, "export suite");
    const op = open.request.operation;
    const failed = exchange(open, scope, false, "import " + JSON.stringify({
        ...open.request, exit: 1, result: "failed", diagnostic: "expected one probe" }));
    rejects(() => repairHandoff(open, scope, false, op));
    rejects(() => repairHandoff(failed, scope, true, op));
    rejects(() => repairHandoff(failed, scope, false, "other"));
    rejects(() => repairHandoff(failed, { ...scope, overlay: "c".repeat(64) }, false, op));
    const { saved, prompt } = repairHandoff(failed, scope, false, op);
    test.ok(prompt.includes("expected one probe") && !prompt.includes(op));
    rejects(() => repairHandoff(JSON.parse(JSON.stringify(saved)), scope, false, op));
    const next = exchange(saved, { ...scope, overlay: "c".repeat(64) }, false, "export suite");
    test.ok(next.request.operation !== op && !next.report);
    rejects(() => exchange(next, { ...scope, overlay: next.request.overlay }, false, "import " + JSON.stringify({
        ...open.request, exit: 0, result: "passed", diagnostic: "" })));
    rejects(() => options(["--carry","a","--resume","b","--include","a","first"], "fixture"));
});

test("review navigation wraps and follows paths across changes to the pending set", () => {
    const browser = new Browser();
    const files = [{ path: "a" }, { path: "b" }];
    test.eq(browser.step(files, true)?.path, "a");
    test.eq(browser.step(files, false)?.path, "b");
    test.eq(browser.step(files, true)?.path, "a");
    test.eq(browser.step(files.slice(1), true)?.path, "b");
    test.eq(browser.step([], false), undefined);
});

test("host selection stays independent of session grants and agent switches", () => {
    const selection = checkSelection(["--resume","abc","--include","tsconfig.json","--provider","herding",
        "--context","4096","--output","1024"], "local");
    test.eq(selection.model, "local");
    test.eq(selection.resume, "abc");
    test.eq(selection.provider, "herding");
    test.eq(selection.roots.join(","), "tsconfig.json");
    for (const invalid of [["--allow-write","a"],["--carry","id"],["--experiment","B1"],["--context","1024"]])
        rejects(() => checkSelection(invalid, "local"));
});

test("saved review, export and verification agree on the approved revision and pending state", () => {
    const files = [{ path: "a.ts", content: "base" }];
    const approved = new Snapshot(files);
    approved.put("a.ts","approved",1);
    const saved = { input: { files }, events: [], target: "test", notice: "", undo: [],
        approved: approved.serialize(), working: approved.serialize() };
    const read = () => reviewSaved(saved, files, "s", "a".repeat(64), (overlay, image, dirty) =>
        ({ overlay, text: image.get("a.ts")?.content, dirty }));
    test.eq(read().approved.digest, read().verification.overlay);
    test.ok(exportSaved(saved, files, ["a.ts"]).includes("+approved"));
    const working = approved.copy();
    working.put("a.ts","pending",2);
    saved.working = working.serialize();
    test.eq(read().pending.patch[0].after, "pending");
    test.eq(read().verification.text, "approved");
    test.ok(read().verification.dirty);
    rejects(() => exportSaved(saved, files, ["a.ts"]));
});

test("selective decisions invalidate review and undo preserves accepted files", () => {
    const base = new Snapshot([{ path: "a", content: "a" }, { path: "b", content: "b" }]);
    const work = base.copy(), changes = new Changes(base, work);
    const before = changes.begin();
    work.put("a", "A", 1);
    work.put("b", "B", 1);
    work.put("c", "C", 0);
    changes.complete(before);
    test.eq(changes.decide("a", "approve", ["a"]).status, "unreviewed");
    changes.inspect();
    test.eq(changes.decide("a", "approve", []).status, "denied");
    test.eq(changes.decide("a", "approve", ["a"]).status, "approved");
    test.eq(changes.decide("b", "approve", ["b"]).status, "unreviewed");
    changes.inspect();
    test.eq(changes.decide("c", "reject", []).status, "rejected");
    test.ok(!work.get("c"));
    test.eq(changes.preview().patch[0].path, "b");
    changes.rollback("undo");
    test.eq(work.get("a")?.content, "A");
    test.eq(work.get("b")?.content, "b");
    test.eq(changes.result().patch.length, 1);
    test.eq(changes.pendingTurns, 0);
});

test("compact failure output requires operator selection before losing evidence, rejects controls and still requires a fresh handoff", () => {
    const scope = { session: "s", baseline: "a".repeat(64), overlay: "b".repeat(64) };
    const open = exchange(undefined, scope, false, "export suite");
    const report = (output: string, result = "failed", exit = 1) => exchange(open, scope, false,
        "import " + JSON.stringify({ ...open.request, result, exit, output }));
    const raw = "PASS\n".repeat(210) + "expected 2, got 1\n" + "PASS\n".repeat(210);
    rejects(() => report(raw));
    test.eq(open.report, undefined);
    const text = "expected 2, got 1";
    const failed = report(text);
    test.eq(failed.report!.outcome, "reported_failure");
    test.eq(failed.report!.exit, 1);
    test.eq(report("x".repeat(2046) + "𐐀").report!.diagnostic.length, 2048);
    rejects(() => report("x".repeat(2047) + "𐐀"));
    const op = open.request.operation;
    rejects(() => repairHandoff(failed, { ...scope, baseline: "f".repeat(64) }, false, op));
    const handoff = repairHandoff(failed, scope, false, op);
    test.ok(handoff.prompt.includes(text));
    rejects(() => repairHandoff(handoff.saved, scope, false, op));
    test.eq(report("first\r\nlast\tline").report?.diagnostic, "first | last line");
    rejects(() => report("hidden\x1b[2J"));
    rejects(() => report("broken\ud800"));
    rejects(() => report("ok", "passed", 0));
    rejects(() => report("x".repeat(8200)));
    rejects(() => exchange(open, scope, false, "import " + JSON.stringify({
        ...open.request, result: "failed", exit: 1, diagnostic: raw })));
});
