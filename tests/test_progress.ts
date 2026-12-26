// SPDX-License-Identifier: AGPL-3.0-or-later
import { Observations } from "../lib/project/evidence.ts";
import { Snapshot } from "../lib/project/snapshot.ts";
import { reuseReads } from "../lib/project/reuse.ts";
import type { Message } from "../lib/protocol/types.ts";
import { assess, verifyJob } from "../lib/verification/development.ts";
import type { DevelopmentJobs, Prepared, Terminal } from "../lib/verification/development.ts";
import { Stop } from "../lib/protocol/cancel.ts";

test("session reads reuse exact results, survive reopen and invalidate on edit and undo", () => {
    const snapshot = new Snapshot([{path: "file", content: "a"}]);
    let progress = new Observations(snapshot);
    const original = snapshot.copy();
    let executions = 0;
    function read(offset = 1) {
        return progress.run({ kind: "read", path: "file", offset }, () => {
            executions++;
            return { ok: true, text: snapshot.get("file")!.content, bytes: 1 };
        });
    }
    read();
    progress = new Observations(snapshot, JSON.parse(JSON.stringify(progress.save())));
    for (let n = 0; n < 3; n++) read();
    test.eq(progress.summary().strategy, "reassess");
    test.eq(executions, 1);
    test.eq(progress.summary().cacheHits, 3);
    progress.resolve("check independent result");
    test.eq(progress.summary().resolved, 1);
    test.eq(progress.summary().strategy, "continue");
    read(2);
    test.eq(executions, 2);
    test.eq(Object.keys(progress.save().blobs).length, 1);
    progress.run({ kind: "edit", path: "file" }, () => {
        snapshot.put("file", "b", 1);
        return {ok:true, text:"ok", bytes:2};
    });
    test.eq(progress.summary().changes, 1);
    test.eq(progress.save().entries.length, 0);
    const result = read();
    test.ok(result.ok && result.text === "b");
    snapshot.restore(original);
    read();
    test.eq(executions, 4);
    const saved = progress.save();
    saved.blobs[saved.entries[0].digest] = "incorrect";
    new Observations(snapshot, saved).run({kind:"read",path:"file"}, () => {
        executions++;
        return {ok:true, text:"a", bytes:1};
    });
    test.eq(executions, 5);
});

test("projection keeps an exact reachable result, never a dangling reference", () => {
    const body = "source text ".repeat(120);
    const pair = (id: string, args = "a", name = "read", error = false): Message[] => [
        { role: "assistant", content: "", calls: [{ id, name, arguments: args }], finish: "tool_calls" },
        { role: "tool", error, callId: id, content: body }
    ];
    const history = [...pair("one"), ...pair("two")];
    const projected = reuseReads(history);
    test.eq(projected[1].content, body);
    test.eq(JSON.parse(projected[3].content).identical_read_result_above, "one");
    test.eq(history[3].content, body);
    test.eq(reuseReads(history.slice(2))[1].content, body);
    for (const other of [pair("two", "b"), pair("two", "a", "edit"), pair("two", "a", "read", true)])
        test.eq(reuseReads([...pair("one"), ...other])[3].content, body);
});

const plan: Prepared = { operation: "op", workspace: "sealed", tree: "a".repeat(64), overlay: "b".repeat(64),
    recipe: "c".repeat(64), toolchain: "sdk", policy: "v1", intent: "intent", expected: ["build","tests"],
    expires: Date.now() + 60000 };
const receipt: Terminal = { operation: plan.operation, intent: plan.intent, tree: plan.tree, overlay: plan.overlay,
    recipe: plan.recipe, exit: 0, signal: null, reason: "exit", cleaned: true, truncated: false,
    checks: plan.expected.map(id => ({id, passed:true})) };

test("development job evidence requires complete matching checks and revision", () => {
    const classify = (change: Partial<Terminal>) => assess(plan, {kind:"terminal", receipt: {...receipt,...change}}, plan);
    test.eq(classify({}), "accepted");
    test.eq(classify({exit: 1}), "inconclusive");
    test.eq(classify({checks: []}), "inconclusive");
    test.eq(classify({checks: [receipt.checks[0], receipt.checks[0]]}), "inconclusive");
    test.eq(classify({checks: [receipt.checks[0], {id:"tests",passed:false}], exit:1}), "rejected");
    test.eq(classify({cleaned:false}), "uncertain");
    test.eq(classify({intent:"other"}), "uncertain");
    test.eq(classify({truncated:true}), "inconclusive");
    test.eq(classify({reason:"timeout"}), "inconclusive");
    test.eq(assess(plan, {kind:"terminal",receipt}, {...plan, tree:"different"}), "stale");
});

test("lost launch response permits observation only and no host fallback", async () => {
    let calls = 0;
    const port: DevelopmentJobs = {
        async submit() { calls++; throw Error("ack lost"); },
        async reconcile() { return {kind:"terminal",receipt}; },
        async cancel() {}
    };
    const stop = new Stop();
    const start = {kind:"start" as const, grant:"operator"};
    test.eq((await verifyJob(undefined, plan, () => plan, stop, start)).outcome, "blocked_environment");
    test.eq((await verifyJob(port, plan, () => plan, stop, start)).outcome, "uncertain");
    test.eq((await verifyJob(port, plan, () => plan, stop, {kind:"observe"})).outcome, "accepted");
    stop.cancel();
    test.eq((await verifyJob(port, plan, () => plan, stop, start)).outcome, "cancelled");
    test.eq(calls, 1);
});

test("read projections require a matching source span and an in-request project anchor", () => {
    const line = "source text ".repeat(120);
    const anchor: Message = { role:"user", content: JSON.stringify({ guidance:false,
        path:"file", revision:1, content:"first\n" + line + "\nlast" }) };
    const pair = (revision: number, offset: number, text: string): Message[] => [
        { role:"assistant", finish:"tool_calls", content:"", calls:[
            {id:"c",name:"read",arguments:JSON.stringify({path:"file", offset})}] },
        { role:"tool", callId:"c", error:false, content:JSON.stringify({ revision, lines:[text], next_offset:3 }) }
    ];
    const valid = pair(1,2,line);
    const content = JSON.parse(reuseReads(valid, [anchor])[1].content);
    test.eq(content.identical_lines_in_project.first, 2);
    test.eq(content.next_offset, 3);
    test.eq(content.revision, 1);
    test.eq(reuseReads([anchor, ...valid])[2].content, valid[1].content);
    for (const other of [pair(2,2,line), pair(1,1,line), pair(1,2,line+"x")])
        test.eq(reuseReads(other,[anchor])[1].content, other[1].content);
});
test("an interrupted observer cannot cancel the job or credit a late pass", async () => {
    const stop = new Stop();
    let cancels = 0;
    const port: DevelopmentJobs = {
        async submit() { throw Error("unexpected submission"); },
        async reconcile() { stop.cancel(); return {kind:"terminal", receipt}; },
        async cancel() { cancels++; }
    };
    test.eq((await verifyJob(port, plan, () => plan, stop, {kind:"observe"})).outcome, "uncertain");
    test.eq(cancels, 0);
});

test("job client refuses unknown runtime actions and outcomes", async () => {
    let calls = 0;
    const port: DevelopmentJobs = {
        async submit() { calls++; return {kind:"running"}; },
        async cancel() { calls++; },
        async reconcile() { calls++; return {kind:"accepted"} as never; }
    };
    let refused = false;
    try { await verifyJob(port, plan, () => plan, new Stop(), {kind:"resume"} as never); }
    catch { refused = true; }
    test.ok(refused);
    test.eq(calls, 0);
    test.eq((await verifyJob(port, plan, () => plan, new Stop(), { kind:"observe" })).outcome, "uncertain");
    test.eq(calls, 1);
    test.eq(assess(plan, {kind:"terminal"} as never, plan), "uncertain");
});

test("engineering read reuse preserves mixed ranges and requires visible matching source", () => {
    const row = "    return left + right; ".repeat(20);
    const anchor: Message = {role:"user", content:JSON.stringify({guidance:false, path:"a", revision:2,
        content:"first\n" + row + "\n\nlast\n"})};
    const page = {path:"a", revision:2, offset:2, total:4, lexicalFunction:{name:"f",first:2,last:4},
        source:row+"\n", next_offset:4};
    const other = {...page, path:"b"};
    const pair = (p = page, rev = 2): Message[] => [
        {role:"assistant", finish:"tool_calls", content:"", calls:[{id:"r", name:"read",
            arguments:JSON.stringify({reads:[{path:"a",revision:rev,offset:2},{path:"b"}]})}]},
        {role:"tool", callId:"r", error:false, content:JSON.stringify([p,other])}
    ];
    const history = pair(), before = JSON.stringify(history);
    const projected = reuseReads(history,[anchor]);
    const [ref,raw] = JSON.parse(projected[1].content);
    test.eq(JSON.stringify(ref.identical_lines_in_project), JSON.stringify({path:"a",first:2,count:2}));
    test.eq(Object.hasOwn(ref,"source"),false);
    test.eq(ref.next_offset,4);
    test.eq(ref.revision,2);
    test.eq(JSON.stringify(ref.lexicalFunction),JSON.stringify(page.lexicalFunction));
    test.eq(JSON.stringify(raw),JSON.stringify(other));
    test.eq(JSON.stringify(history),before);
    test.eq(reuseReads([anchor,...history])[2].content,history[1].content);
    for (const input of [pair({...page,revision:1},1), pair(page,1),pair({...page,total:3}),
        pair({...page,source:row+"x"}),pair({...page,offset:1}),pair({...page,path:"b"})])
        test.eq(reuseReads(input,[anchor])[1].content,input[1].content);
    const denied: Message = {role:"tool",callId:"r",error:true,content:history[1].content};
    test.eq(reuseReads([history[0],denied],[anchor])[1].content,denied.content);
});
