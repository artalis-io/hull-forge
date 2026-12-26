// SPDX-License-Identifier: AGPL-3.0-or-later
import { authorizeDisclosure, loopback } from "../lib/disclosure/kernel.ts";
import type { Release, ReleasePolicy } from "../lib/disclosure/kernel.ts";
import { newTask, taskMessage, updateTask } from "../lib/project/task.ts";
import { options } from "../lib/standalone/options.ts";
import { profile, composition, prefixTracker } from "../lib/standalone/experiment.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";
import { recover } from "../lib/sessions/recovery.ts";
import { projectFeedback } from "../lib/project/feedback.ts";
import { chatBody, decode } from "../lib/providers/gateway.ts";
import { completeCapture, configVerdict } from "../lib/verification/config.ts";
import { TokenBudget } from "../lib/protocol/token-budget.ts";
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

test("cache counts keep missing, malformed, zero and partial coverage distinct", () => {
    const meter = new RunUsage();
    const request = { model: "local", messages: [], tools: [], maxTokens: 32 };
    for (const n of [undefined, -1, 2.5, 11, "3", 0, 7]) {
        const [frame] = decode(JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 2,
            prompt_tokens_details: { cached_tokens: n } } }));
        if (frame.kind !== "usage") throw Error("missing_usage");
        meter.reserve(request).settle(frame.usage);
        if (n === 0) test.eq(meter.report().cache?.cachedInput, 0);
        else if (n !== 7) test.eq(meter.report().cache, undefined);
    }
    const report = meter.report();
    test.eq(report.input, 70);
    test.eq(report.cache?.requests, 2);
    test.eq(report.cache?.cachedInput, 7);
    test.eq(report.cache?.uncachedInput, 13);
});

test("stable task fields and exact wire prefixes survive appends and invalidate on changes", () => {
    const t = newTask("f".repeat(64), "fix");
    const message = taskMessage(t, "a", 8192);
    const { obligations, ...rest } = t;
    const reordered = { obligations, ...rest };
    test.eq(taskMessage(reordered, "a", 8192).content, message.content);
    const track = prefixTracker();
    const request = { model: "test", tools: [], messages: [message], maxTokens: 3 };
    test.eq(track(request).sharedMessages, 0);
    const next = { ...request, messages: [message, message] };
    test.eq(track(next).sharedMessages, 1);
    test.eq(track({ ...next, messages: [message, taskMessage(t, "b", 8192)] }).sharedMessages, 1);
    test.eq(track({ ...request, model: "other" }).sharedMessages, 0);
    test.eq(track({ ...request, model: "other", tools: [{ name: "test", description: "", parameters: {} }] }).sharedMessages, 0);
});

test("project recovery hints preserve error codes and leave successful tools and history untouched", () => {
    const failure = { role: "tool" as const, callId: "one", error: true, content: "stale_revision" };
    const messages = [failure, { ...failure, error: false }, { ...failure, content: "unknown", hint: "untrusted" }];
    const body = chatBody({ model: "test", maxTokens: 32, messages: projectFeedback(messages), tools: [] });
    const parsed = JSON.parse(body.messages[0].content!);
    test.eq(parsed.error, "stale_revision");
    test.ok(parsed.hint.includes("current revision"));
    test.eq(body.messages[1].content, "stale_revision");
    test.eq(body.messages[2].content, '{"error":"unknown"}');
    for (const content of ["missing_file", "missing_directory"]) {
        const [result] = projectFeedback([{ ...failure, content }]);
        test.ok(result.role === "tool" && result.hint?.includes("snapshot"));
    }
    test.ok(!Object.hasOwn(failure, "hint"));
});

test("counted admission charges even rejected timer usage", () => {
    const model = { id: "local", tools: "yes" as const, countedDeployment: "a".repeat(64) };
    const request = { model: model.id, messages: [], tools: [], maxTokens: 4096 };
    for (const output of [1240, 1528]) {
        const meter = new RunUsage(undefined, 5, new TokenBudget(16384));
        meter.confirmLimits(model, {});
        for (const [prompt_tokens, completion_tokens] of [[85,176],[2530,104],[5376,135]]) {
            meter.reserve(request).settle({ prompt_tokens, completion_tokens, cached_tokens: 80 });
        }
        const last = meter.reserve(request);
        test.eq(last.allowance?.remaining, 7978);
        const settle = () => last.settle({ prompt_tokens: 6738, completion_tokens: output });
        if (output === 1240) settle();
        else rejects(settle);
        rejects(settle);
        rejects(() => meter.reserve(request));
        const report = meter.report();
        test.eq(report.requests, 4);
        test.eq(report.unreported, 0);
        test.eq(report.input, 14729);
        test.eq(report.output, 415 + output);
        test.eq(report.tokenBudget?.used, 15144 + output);
        test.eq(report.tokenBudget?.reserved, 0);
    }
});

test("strict admission pins a direct deployment and holds uncertain charges", () => {
    const meter = new RunUsage(undefined, 4, new TokenBudget(1000));
    const model = { id: "local", tools: "yes" as const };
    const request = { model: model.id, messages: [], tools: [], maxTokens: 4096 };
    rejects(() => meter.confirmLimits(model, {}));
    rejects(() => meter.reserve(request));
    const pinned = { ...model, countedDeployment: "a".repeat(64) };
    rejects(() => meter.confirmLimits({ ...pinned, hs_serves: "another" }, {}));
    meter.confirmLimits(pinned, {});
    rejects(() => meter.confirmLimits({ ...pinned, countedDeployment: "b".repeat(64) }, {}));
    rejects(() => meter.reserve({ ...request, model: "another" }));
    const first = meter.reserve(request);
    test.eq(first.maxTokens, 999);
    rejects(() => meter.reserve(request));
    rejects(() => first.settle({ prompt_tokens: 10, completion_tokens: 1, total_tokens: 9 }));
    rejects(() => meter.reserve(request));
    test.eq(meter.report().tokenBudget?.reserved, 1000);
    test.eq(meter.report().unreported, 1);
});

test("strict token budget needs explicit Herding Sparks headless request limits", () => {
    const args = ["--headless", "--include", "src", "--token-budget", "16384", "fix"];
    rejects(() => options(["--provider", "herding", ...args], "local"));
    rejects(() => options(["--requests", "4", "--provider", "compatible", ...args], "local"));
    test.eq(options(["--requests", "4", "--provider", "herding", ...args], "local").tokenBudget, 16384);
});
