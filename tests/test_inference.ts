// SPDX-License-Identifier: AGPL-3.0-or-later
import { confirm, decide, initial, provision, revoke } from "../lib/inference/admission.ts";
import type { Grant, TerminalRecord } from "../lib/inference/admission.ts";
import { encode, decode, reply, reconcile } from "../lib/inference/wire.ts";

const principal = "a".repeat(32);
const record: TerminalRecord = { source: "b".repeat(32), job: "c".repeat(32), principal, status: "completed" };
const policy = provision({ revision: 1, purpose: "terminal-status", principal, source: record.source, job: record.job,
    grant: "d".repeat(32), operation: "e".repeat(32), destination: "f".repeat(32), deployment: "0".repeat(32),
    issuedAt: 100, expiresAt: 200 });
const intent = { grant: policy.grant, operation: policy.operation, action: "release" as const };
const release = encode(intent);
const inspect = encode({ ...intent, action: "inspect" });
const unused = initial(policy);

test("Hull inference requests carry references only and require authenticated channel identity", () => {
    test.eq(decode(release)?.operation, policy.operation);
    for (const raw of ["", "null", " ".repeat(129), release + " ", release.replace('"v":1', '"v":2'),
        release.replace('"v":1', '"v":1,"v":1'), release.replace("release", "revoke"),
        encode({ ...intent, operation: policy.grant }), encode({ ...intent, grant: policy.operation }),
        ...["principal", "source", "status", "prompt", "url", "token", "classification", "model", "job"].map(
            key => JSON.stringify({ ...JSON.parse(release), [key]: "x" }))]) {
        const result = decide(policy, unused, principal, 100, raw, record);
        test.eq(result.outcome, "denied");
        test.ok(!result.proposal && result.state === unused);
    }
    for (const peer of [undefined, "", policy.source])
        test.eq(decide(policy, unused, peer, 100, release, record).outcome, "denied");
});

test("only an independent, scoped terminal record supplies the projection", () => {
    for (const evidence of [undefined, { ...record, principal: policy.source }, { ...record, job: policy.source },
        { ...record, source: policy.job }, { ...record, status: "running" } as unknown as TerminalRecord])
        test.eq(decide(policy, unused, principal, 100, release, evidence).outcome, "denied");
    for (const status of ["completed", "failed", "cancelled"] as const) {
        const source = { ...record, status, description: "private details" };
        const { proposal } = decide(policy, unused, principal, 100, release, source);
        test.eq(proposal?.content, JSON.stringify({ status }));
        test.eq(proposal?.destination, policy.destination);
        test.eq(proposal?.deployment, policy.deployment);
        test.eq(proposal?.maxTokens, 64);
    }
});

test("revocation and expiry block new attempts while reconciliation never repeats an effect", () => {
    for (const now of [99, 200, NaN, 100.5])
        test.eq(decide(policy, unused, principal, now, release, record).outcome, "denied");
    test.eq(decide(policy, revoke(unused), principal, 100, release, record).outcome, "denied");
    test.eq(decide(policy, unused, principal, 100, inspect).outcome, "unused");
    const result = decide(policy, unused, principal, 199, release, record);
    test.ok(result.proposal);
    const pending = revoke(result.state);
    test.eq(pending.outcome, "unconfirmed");
    const done = confirm(pending);
    test.ok(done.revoked && done.outcome === "confirmed");
    for (const state of [result.state, pending, done]) for (const action of [inspect, release]) {
        const retry = decide(policy, state, principal, 200, action, record);
        test.eq(retry.outcome, state.outcome);
        test.ok(!retry.proposal);
        test.eq(decide(policy, state, policy.job, 199, action).outcome, "denied");
    }
});

test("provisioning refuses unknown policy, invalid references and unbounded grants", () => {
    for (const change of [{ revision: 2 }, { purpose: "free-text" }, { deployment: "" }, { grant: "x" },
        { issuedAt: -1 }, { expiresAt: 100 }, { expiresAt: 600101 }, { expiresAt: Infinity }]) {
        let refused = false;
        try { provision({ ...policy, ...change } as Grant); } catch { refused = true; }
        test.ok(refused);
    }
});

test("an unrelated grant ledger cannot supply an unused operation", () => {
    for (const change of [{ grant: policy.job }, { operation: policy.job }]) {
        const other = initial(provision({ ...policy, ...change }));
        test.eq(decide(policy, other, principal, 101, release, record).outcome, "denied");
    }
});

test("reply correlation rejects lost, cross-operation, cross-action and extended acknowledgements", () => {
    const query = { ...intent, action: "inspect" as const };
    const ok = reply(intent, "confirmed");
    test.eq(reconcile(intent, ok), "confirmed");
    test.eq(reconcile(query, reply(query, "unused")), "unused");
    test.eq(reconcile(intent, reply(intent, "unconfirmed")), "unconfirmed");
    test.eq(reconcile(intent, reply(intent, "denied")), "denied");
    for (const raw of [null, "", ok.slice(1), ok + " ", reply(query, "confirmed"),
        ok.replace(intent.grant, policy.source), ok.replace(intent.operation, policy.job),
        ok.replace("confirmed", "unused"), ok.replace("confirmed", "sent"),
        JSON.stringify({ ...JSON.parse(ok), content: "private" })])
        test.eq(reconcile(intent, raw), "unknown");
});
