// SPDX-License-Identifier: AGPL-3.0-or-later
import { Stop } from "../lib/protocol/cancel.ts";
import type { Catalog, Model } from "../lib/protocol/types.ts";
import { QualificationSession } from "../lib/providers/qualification-session.ts";

function makeModel(overrides: Partial<Model> = {}): Model {
    return {
        id: "qwen38-27b-nvfp4-ordinary",
        tools: "unknown",
        context_length: 32768,
        max_completion_tokens: 8192,
        countedDeployment: "a".repeat(64),
        requiredSingleTool: true,
        reasoningEfforts: ["low"],
        reasoningFields: ["hs_reasoning"],
        ...overrides
    };
}

function makeLimits(overrides: Partial<Catalog["limits"]> = {}): Catalog["limits"] {
    return {
        max_tokens: 8192,
        max_prompt_tokens: 32768,
        max_concurrent_streams: 2,
        require_stream: true,
        queue: 1,
        ...overrides
    };
}

test("in-memory qualification session reuses valid qualification and invalidates across all identity, capability, credential, TTL, and anomaly boundaries", async () => {
    let clock = 1_000_000;
    const session = new QualificationSession({ maxAgeMs: 60_000, now: () => clock });
    const stop = new Stop();
    let probes = 0;
    const runProbe = async () => { probes++; };

    const base = {
        origin: "https://api.sparks.herdingsparks.ai",
        model: makeModel(),
        limits: makeLimits(),
        reasoningEffort: undefined as "low" | undefined,
        credentialFingerprint: "1".repeat(64),
        credentialExpiresAt: clock + 300_000,
        deploymentRecipe: "recipe-v1"
    };

    // First call probes; second call within TTL reuses without probing.
    const r1 = await session.ensure(base, stop, runProbe);
    test.ok(!r1.reused && probes === 1);
    clock += 5_000;
    const r2 = await session.ensure(base, stop, runProbe);
    test.ok(r2.reused && r2.ageMs === 5_000 && probes === 1);

    // Model / served deployment change forces fresh probe.
    await session.ensure({ ...base, model: makeModel({ id: "other-model" }) }, stop, runProbe);
    test.eq(probes, 2);
    await session.ensure({ ...base, model: makeModel({ hs_serves: "served-v2" }) }, stop, runProbe);
    test.eq(probes, 3);

    // Deployment recipe or runtime change forces fresh probe.
    await session.ensure({ ...base, deploymentRecipe: "recipe-v2" }, stop, runProbe);
    test.eq(probes, 4);
    await session.ensure({ ...base, model: makeModel({ countedDeployment: "b".repeat(64) }) }, stop, runProbe);
    test.eq(probes, 5);

    // Credential change forces fresh probe.
    await session.ensure({ ...base, credentialFingerprint: "2".repeat(64) }, stop, runProbe);
    test.eq(probes, 6);

    // Route or origin change forces fresh probe.
    await session.ensure({ ...base, origin: "https://rtx-85b4-api.herdingsparks.ai" }, stop, runProbe);
    test.eq(probes, 7);
    await session.ensure({ ...base, model: makeModel({ hs_route: "auto" }) }, stop, runProbe);
    test.eq(probes, 8);

    // Capability or limit change forces fresh probe.
    await session.ensure({ ...base, limits: makeLimits({ max_tokens: 4096 }) }, stop, runProbe);
    test.eq(probes, 9);
    await session.ensure({ ...base, model: makeModel({ context_length: 65536 }) }, stop, runProbe);
    test.eq(probes, 10);

    // Reasoning configuration change forces fresh probe.
    await session.ensure({ ...base, reasoningEffort: "low" }, stop, runProbe);
    test.eq(probes, 11);

    // Session TTL expiry forces fresh probe.
    clock += 60_000;
    const rExp = await session.ensure(base, stop, runProbe);
    test.ok(!rExp.reused && probes === 12);
    test.eq(session.stats().lastInvalidationReason, "session_expired");

    // Clock rollback fails closed and forces fresh probe.
    clock -= 1_000;
    const rBack = await session.ensure(base, stop, runProbe);
    test.ok(!rBack.reused && probes === 13);
    test.eq(session.stats().lastInvalidationReason, "clock_rollback");

    // Unexpected provider response invalidates active entry.
    session.invalidate("unexpected_provider_response:stream_io", { modelId: base.model.id, origin: base.origin });
    const rInv = await session.ensure(base, stop, runProbe);
    test.ok(!rInv.reused && probes === 14);

    // Credential expiry refuses qualification fail-closed.
    clock = base.credentialExpiresAt + 1;
    let expiredErr = "";
    try { await session.ensure(base, stop, runProbe); } catch (e) { expiredErr = e instanceof Error ? e.message : String(e); }
    test.eq(expiredErr, "credential_expired");
    test.eq(probes, 14);

    // Process restart (new QualificationSession) always probes fresh.
    const restarted = new QualificationSession({ maxAgeMs: 60_000, now: () => 1_000_000 });
    const rRestart = await restarted.ensure({ ...base, credentialExpiresAt: 2_000_000 }, stop, runProbe);
    test.ok(!rRestart.reused && probes === 15);
});

test("in-memory qualification session handles concurrent requests safely without bypassing invalidation or discovery", async () => {
    const session = new QualificationSession({ maxAgeMs: 60_000 });
    const stop = new Stop();
    let probes = 0;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const ctx = {
        origin: "https://api.sparks.herdingsparks.ai",
        model: makeModel(),
        limits: makeLimits(),
        credentialFingerprint: "3".repeat(64)
    };

    // Two concurrent requests share one in-flight probe cleanly.
    const p1 = session.ensure(ctx, stop, async () => { probes++; await gate; });
    const p2 = session.ensure(ctx, stop, async () => { probes++; });
    release();
    const [a, b] = await Promise.all([p1, p2]);
    test.eq(probes, 1);
    test.ok(!a.reused && b.reused);
    test.eq(session.stats().probesExecuted, 1);
    test.eq(session.stats().probesReused, 1);

    // Invalidation during an in-flight probe prevents stale entry commit.
    const session2 = new QualificationSession({ maxAgeMs: 60_000 });
    let probes2 = 0;
    let release2!: () => void;
    const gate2 = new Promise<void>(resolve => { release2 = resolve; });
    const q1 = session2.ensure(ctx, stop, async () => { probes2++; await gate2; });
    session2.invalidate("unexpected_provider_response:http_error");
    release2();
    await q1;
    test.eq(session2.stats().activeEntries, 0);
    const q2 = await session2.ensure(ctx, stop, async () => { probes2++; });
    test.ok(!q2.reused && probes2 === 2);
});
