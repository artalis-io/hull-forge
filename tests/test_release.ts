// SPDX-License-Identifier: AGPL-3.0-or-later
import { authorizeDisclosure } from "../lib/disclosure/kernel.ts";
import type { Release, ReleasePolicy } from "../lib/disclosure/kernel.ts";
import { parseReview, reviewFailure } from "../lib/delegation/review.ts";
import { outputLimit } from "../lib/delegation/output.ts";

test("release policy denies absent, mismatched and cross-purpose evidence", () => {
    const policy: ReleasePolicy = { host: "recording.invalid", model: "fixture",
        revision: 1, scope: "status-only", fingerprint: "a".repeat(64) };
    const status: Release = { destination: "https://recording.invalid/v1/chat/completions",
        model: policy.model, origin: "status-projection", classification: "terminal-status",
        purpose: "progress", provenance: policy.fingerprint, bodyDigest: policy.fingerprint };
    test.ok(authorizeDisclosure(status, policy).allow);
    for (const k of Object.keys(status)) {
        const input = { ...status, [k]: undefined };
        test.ok(!authorizeDisclosure(input, policy).allow);
    }
    for (const k of Object.keys(policy)) test.ok(!authorizeDisclosure(status, { ...policy, [k]: undefined }).allow);
    const worker: ReleasePolicy = { ...policy, scope: "scoped-worker" };
    for (let mask = 0; mask < 32; mask++) {
        const release: Release = { ...status, origin: mask & 1 ? "worker-session" : "status-projection",
            purpose: mask & 2 ? "worker-inference" : "progress",
            classification: mask & 4 ? "project-only" : "terminal-status",
            provenance: mask & 8 ? "b".repeat(64) : policy.fingerprint,
            destination: mask & 16 ? status.destination + "/other" : status.destination };
        test.eq(authorizeDisclosure(release, policy).allow, mask === 0);
        test.eq(authorizeDisclosure(release, worker).allow, mask === 7);
    }
    test.ok(!authorizeDisclosure({ ...status, bodyDigest: "b".repeat(64) }, policy).allow);
    test.ok(!authorizeDisclosure({ ...status, model: "other" }, policy).allow);
});

test("reviews require explicit completion, bounded findings and scoped line numbers", () => {
    const files = [{ path: "a.ts", content: "function a() {}\n" }];
    const finding = { code: "LOW", path: "a.ts", line: 1, severity: "medium", message: "Lower bound" };
    const decode = (findings: unknown[]) => parseReview(JSON.stringify({ kind: "complete", findings }), files);
    test.eq(decode([]).kind, "complete");
    test.eq(decode([finding]).kind, "complete");
    for (const answer of ["", "[]", "{}", '{"kind":"cancelled"}', '{"kind":"complete","findings":[1],"findings":[]}'])
        test.eq(parseReview(answer, files).kind, "invalid_output");
    for (const change of [{ path: "b.ts" }, { line: 2 }, { line: 0 }, { severity: "unknown" },
        { message: " " }, { message: "a".repeat(241) }, { code: " " }, { other: true }])
        test.eq(decode([{ ...finding, ...change }]).kind, "invalid_output");
    test.eq(decode([finding, finding]).kind, "invalid_output");
    test.eq(reviewFailure("output_exhausted", false).kind, "budget_exhausted");
    test.eq(reviewFailure("deadline_exceeded", false).kind, "budget_exhausted");
    test.eq(reviewFailure("aborted", true).kind, "cancelled");
    test.eq(reviewFailure("transport_error", false).kind, "failed");
    test.eq(outputLimit("review"), 2048);
    test.eq(outputLimit("edit"), 1024);
    test.eq(outputLimit("explain"), 1024);
    test.eq(outputLimit("locate"), 512);
    test.eq(outputLimit("review", 700), 700);
});

test("all finite origin, scope, classification and purpose combinations match the release model", () => {
    const fingerprint = "c".repeat(64);
    const scopes = ["operator", "scoped-worker", "status-only"] as const;
    const origins = ["operator-session", "worker-session", "status-projection"] as const;
    const purposes = ["session-inference", "worker-inference", "progress"] as const;
    for (const scope of scopes) for (const origin of origins) for (const purpose of purposes)
        for (const classification of ["project-only", "terminal-status", "unknown"] as const) {
            const policy: ReleasePolicy = { host: "recording.invalid", model: "fixture", revision: 1, scope, fingerprint };
            const input = { destination: "https://recording.invalid/v1/chat/completions", model: policy.model,
                provenance: fingerprint, bodyDigest: fingerprint, origin, purpose, classification };
            const k = scopes.indexOf(scope);
            const expected = k === origins.indexOf(origin) && k === purposes.indexOf(purpose) &&
                classification === (k === 2 ? "terminal-status" : "project-only");
            test.eq(authorizeDisclosure(input as Release, policy).allow, expected);
        }
});
