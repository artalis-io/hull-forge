// SPDX-License-Identifier: AGPL-3.0-or-later
import { authorizeDisclosure, loopback } from "../lib/disclosure/kernel.ts";
import type { Release, ReleasePolicy } from "../lib/disclosure/kernel.ts";
import { newTask, taskMessage, updateTask } from "../lib/project/task.ts";
import { options } from "../lib/standalone/options.ts";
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
    usage.reserve(request);
    first.settle({ prompt_tokens: 10, completion_tokens: 12 });
    rejects(() => first.settle({ prompt_tokens: 1, completion_tokens: 1 }));
    test.eq(usage.report().input, 10);
    test.eq(usage.report().unreported, 1);
});
