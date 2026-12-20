// SPDX-License-Identifier: AGPL-3.0-or-later
import { authorizeDisclosure, loopback } from "../lib/disclosure/kernel.ts";
import type { Release, ReleasePolicy } from "../lib/disclosure/kernel.ts";
import { newTask, taskMessage, updateTask } from "../lib/project/task.ts";
import { options } from "../lib/standalone/options.ts";
import { profile, composition } from "../lib/standalone/experiment.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";
import { recover } from "../lib/sessions/recovery.ts";
import { decode } from "../lib/providers/gateway.ts";
import { completeCapture, configVerdict } from "../lib/verification/config.ts";
import { RunUsage } from "../lib/standalone/usage.ts";

function rejects(fn: () => unknown) {
    let rejected = false;
    try { fn(); } catch { rejected = true; }
    test.ok(rejected);
}

test("loopback disclosure binds operator, exact port, route, purpose and model", () => {
    const host = "127.0.0.1:8080";
    const grant: ReleasePolicy = { host, revision: 1, model: "fixture", fingerprint: "a".repeat(64), scope: "operator" };
    const release: Release = { origin: "operator-session", classification: "project-only", purpose: "session-inference",
        destination: "http://" + host + "/v1/chat/completions", model: grant.model, provenance: grant.fingerprint,
        bodyDigest: "b".repeat(64) };
    test.ok(authorizeDisclosure(release, grant).allow);
    for (const other of ["localhost", "127.0.0.1:0", "127.0.0.1:080", "127.0.0.1:65536", "127.0.0.1:80@other"])
        test.ok(!loopback(other));
    for (const destination of [release.destination + "?other", release.destination.replace("8080", "8081"),
        release.destination.replace("127.0.0.1", "localhost")])
        test.ok(!authorizeDisclosure({ ...release, destination }, grant).allow);
    test.ok(!authorizeDisclosure({ ...release, model: "other" }, grant).allow);
    test.ok(!authorizeDisclosure({ ...release, origin: "worker-session", purpose: "worker-inference" },
        { ...grant, scope: "scoped-worker" }).allow);
});

test("persistent task facts survive serialization and stale evidence drops out of the projection", () => {
    let task = newTask("b".repeat(64), "fix total");
    for (const field of ["constraint", "decision", "obligation", "evidence"])
        task = updateTask(task, field, "remember-" + field, "one");
    const saved = JSON.parse(JSON.stringify(task));
    test.ok(taskMessage(saved, "one", 8192).content.includes("remember-evidence"));
    const next = taskMessage(saved, "two", 4096).content;
    test.ok(!next.includes("remember-evidence") && next.includes("remember-obligation")
        && next.includes("remember-decision") && next.includes("remember-constraint"));
    rejects(() => updateTask(saved, "resolve", "0", "two"));
    test.eq(updateTask(saved, "resolve", "1", "two").obligations.length, 0);
    test.eq(saved.obligations.length, 1);
});

test("headless requires explicit selection and never accepts ambiguous modes", () => {
    rejects(() => options(["--headless", "fix"], "local"));
    rejects(() => options(["--export", "--review"], "local"));
    rejects(() => options(["--resume", "id", "--continue"], "local"));
    test.ok(options(["--headless", "--include", "src", "fix"], "local").headless);
});

test("usage reports unresolved calls separately and refuses duplicate settlement", () => {
    const usage = new RunUsage();
    const request = { model: "local", messages: [], tools: [], maxTokens: 512 };
    const first = usage.reserve(request);
    const interrupted = usage.reserve(request);
    interrupted.observeModel("served");
    test.eq(usage.identities[0].served, null);
    test.eq(usage.identities[1].served, "served");
    first.settle({ prompt_tokens: 10, completion_tokens: 12 });
    rejects(() => first.settle({ prompt_tokens: 1, completion_tokens: 1 }));
    test.eq(usage.report().input, 10);
    test.eq(usage.report().unreported, 1);
});

test("host check requires both literal flags and agrees with converter", () => {
    const good = '{"compilerOptions":{"strict":true,"noEmit":true}}';
    const bad = '{"compilerOptions":{"strict":"true","noEmit":true}}';
    test.eq(configVerdict(good, good), "passed");
    test.eq(configVerdict(bad, bad), "failed");
    test.eq(configVerdict(good, bad), "inconclusive");
    test.eq(configVerdict(good, ""), "inconclusive");
    test.eq(configVerdict("{}", "{}"), "inconclusive");
});
test("host check requires a complete, quiet conversion", () => {
    const facts = { status: 0, signal: null, timedOut: false, idleTimedOut: false, stdoutTruncated: false,
        stderrTruncated: false, stdoutLength: 20, stderrLength: 0 };
    test.ok(completeCapture(facts, 20, 0));
    test.ok(!completeCapture(facts, 19, 0));
    test.ok(!completeCapture({ ...facts, stderrLength: 1 }, 20, 0));
    test.ok(!completeCapture({ ...facts, stderrLength: 1 }, 20, 1));
    for (const flag of ["timedOut", "idleTimedOut", "stdoutTruncated", "stderrTruncated"])
        test.ok(!completeCapture({ ...facts, [flag]: true }, 20, 0));
});
test("experiment isolates independent allowances and context recurrence", () => {
    const seen = new Set<string>();
    const message = { role: "user" as const, content: '{"guidance":false,"content":"private"}' };
    const tool = { role: "tool" as const, content: "same", callId: "a", error: false };
    const request = { messages: [message, tool], tools: [], model: "fixture", maxTokens: 32 };
    const first = composition(request, seen);
    tool.callId = "b";
    const next = composition(request, seen);
    test.eq(first.source, next.repeatedSource);
    test.eq(first.tool, next.repeatedTool);
    test.ok(first.source > 0 && first.tool > 0 && !next.tool && !next.source);
    test.eq(profile("B1").output, profile("B0").output);
    test.eq(profile("B2").calls, profile("B0").calls);
    test.eq(profile("B3").calls, 16);
    test.eq(profile("B4").output, 6144);
    rejects(() => profile("B5"));
    rejects(() => options(["--experiment", "B4", "--include", "a", "--headless", "fix"], "fixture"));
});

test("reasoning usage stays optional and never exceeds completion tokens", () => {
    for (const n of [undefined, 0, 7, 11]) {
        const [frame] = decode(JSON.stringify({ choices: [], usage: { completion_tokens: 10,
            completion_tokens_details: { reasoning_tokens: n } } }));
        test.ok(frame.kind === "usage");
        if (frame.kind === "usage") test.eq(frame.usage.reasoning_tokens, n === 11 ? undefined : n);
    }
});

test("repair is single-file, explicitly writable and cannot carry arbitrary prompts", () => {
    const args = ["--repair-from", "a".repeat(64), "--include", "tsconfig.json", "--headless"];
    rejects(() => options(args, "fixture"));
    args.push("--allow-write", "tsconfig.json");
    test.ok(options(args, "fixture").repairFrom);
    rejects(() => options([...args, "override"], "fixture"));
    rejects(() => options([...args, "--include", "other"], "fixture"));
    test.eq(options([...args, "--resume", "existing"], "fixture").resume, "existing");
    rejects(() => options([...args, "--continue"], "fixture"));
});
test("suspension cannot close an uncertain operation or a provider error", () => {
    for (const reason of ["uncertain", "provider", "unpaired"]) {
        const journal = new MemoryJournal("project", () => 1);
        journal.append(1, 0, { type: "state", state: "preparing" });
        journal.append(1, 0, { type: "message", message: { role: "user", content: "inspect" } });
        journal.append(1, 1, { type: "request", model: "fixture", estimatedInput: 200, maxTokens: 512 });
        if (reason === "provider") journal.append(1, 1, { type: "provider", failure: {
            kind: "failure", code: "call_limit", category: "stream", retryable: false } });
        if (reason === "uncertain") journal.append(1, 1, { type: "operation", operationId: "op",
            callId: "c", name: "write", phase: "interrupted", uncertain: true });
        if (reason === "unpaired") journal.append(1, 1, { type: "message", message: { role: "assistant",
            finish: "tool_calls", content: "", calls: [{ id: "c", name: "read", arguments: "{}" }] } });
        journal.append(1, 1, { type: "state", state: "failed", code: "call_limit", suspended: true });
        rejects(() => recover(journal.history()));
    }
});

test("matched B1 context arm preserves tool schemas and the base envelope", () => {
    const args = ["--provider","herding","--headless","--include","a","--allow-write","a",
        "--context","16384","--output","1536","fix","--experiment"];
    const flags = ["--plan-context","--reuse-reads"];
    const control = options([...args,"B1"], "fixture");
    const planned = options([...args,"B1",...flags], "fixture");
    test.ok(!control.planner && !control.reuse && planned.planner && planned.reuse);
    test.eq(JSON.stringify(control), JSON.stringify({...planned, planner:false, reuse:false}));
    for (const flag of flags) rejects(() => options([...args,"B1",flag], "fixture"));
    rejects(() => options([...args,"B1",...flags,"--batch-edits"], "fixture"));
    rejects(() => options([...args,"B3",...flags], "fixture"));
    const sizes = composition({model:"fixture",tools:[],maxTokens:1536,
        messages:[{role:"user",content:'{"sourceExcerpt":"a"}'}]}, new Set());
    test.ok(sizes.source > 0 && !sizes.history);
});
