// SPDX-License-Identifier: AGPL-3.0-or-later
import { AdaptiveBudgetController } from "../lib/protocol/adaptive-budget.ts";

test("adaptive budget policy is disabled by default and refuses ungrounded or infra-triggered extensions", () => {
    const usage = { usedRequests: 3, usedToolCalls: 4, usedTokens: 12000, usedWallMs: 30000 };
    const off = new AdaptiveBudgetController({
        enabled: false,
        baseRequests: 4, baseToolCalls: 8,
        hardMaxRequests: 8, hardMaxToolCalls: 16,
        hardMaxTokens: 64000, hardMaxWallMs: 240000
    });
    const denied = off.evaluate({ kind: "incomplete_source_read", path: "lib/a.ts", eof: false }, usage);
    test.ok(!denied.granted && denied.reason === "adaptive_budget_disabled");
    test.eq(off.requestCap, 4);
    test.eq(off.extensionsGranted, 0);

    const on = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseToolCalls: 8,
        hardMaxRequests: 8, hardMaxToolCalls: 16,
        hardMaxTokens: 64000, hardMaxWallMs: 240000
    }, () => 1000);

    // Easy tasks that never emit extension signals stay at constrained base budget.
    test.eq(on.requestCap, 4);
    test.eq(on.toolCallCap, 8);
    test.eq(on.extensionsGranted, 0);

    // Model asking for more time/tokens or infra failures are refused.
    const modelReq = on.evaluate({ kind: "model_requested_more", reason: "need more thinking" }, usage);
    test.ok(!modelReq.granted && modelReq.reason === "ungrounded_model_request_refused");
    const infra = on.evaluate({ kind: "infrastructure_failure", code: "unqualified_image" }, usage);
    test.ok(!infra.granted && infra.reason === "infrastructure_failure_refused:unqualified_image");
    test.eq(on.requestCap, 4);
});

test("adaptive budget policy grants bounded extensions only for auditable signals and enforces hard cumulative ceilings", () => {
    let t = 5000;
    const ctrl = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseToolCalls: 8,
        hardMaxRequests: 7, hardMaxToolCalls: 14,
        hardMaxTokens: 50000, hardMaxWallMs: 240000
    }, () => (t += 100));

    const u1 = { usedRequests: 3, usedToolCalls: 5, usedTokens: 15000, usedWallMs: 40000 };
    const r1 = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/project/reconcile.ts", eof: false }, u1);
    test.ok(r1.granted && r1.addedRequests === 1 && r1.addedToolCalls === 2 && ctrl.requestCap === 5 && ctrl.toolCallCap === 10);
    ctrl.settleLast("accepted");

    // Duplicate signal of same kind is capped.
    const dup = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/project/reconcile.ts", eof: false }, u1);
    test.ok(!dup.granted && dup.reason === "signal_grant_limit_reached");

    // Genuine verified rejection grants bounded repair up to hard ceiling.
    const r2 = ctrl.evaluate({
        kind: "genuine_verification_rejection",
        overlayDigest: "a".repeat(64),
        verified: true,
        accepted: false
    }, { ...u1, usedRequests: 5, usedTokens: 28000 });
    test.ok(r2.granted && r2.addedRequests === 2 && r2.addedToolCalls === 4 && ctrl.requestCap === 7 && ctrl.toolCallCap === 14);
    ctrl.settleLast("accepted");

    // Hard request ceiling blocks further extensions even on valid signals.
    const r3 = ctrl.evaluate({ kind: "recoverable_tool_error", code: "edit_mismatch", tool: "edit_batch" }, u1);
    test.ok(!r3.granted && r3.reason === "hard_request_ceiling_reached");

    // Hard token and wall-clock ceilings block extensions.
    const ctrl2 = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseToolCalls: 8,
        hardMaxRequests: 8, hardMaxToolCalls: 16,
        hardMaxTokens: 50000, hardMaxWallMs: 240000
    });
    test.eq(ctrl2.evaluate({ kind: "recoverable_tool_error", code: "stale_revision", tool: "edit" },
        { ...u1, usedTokens: 50000 }).reason, "hard_token_ceiling_reached");
    test.eq(ctrl2.evaluate({ kind: "authorized_model_escalation", targetModel: "qwen-27b", policyAuthorized: true },
        { ...u1, usedWallMs: 240000 }).reason, "hard_wall_ceiling_reached");

    // Full structured audit history records reason, cost, and outcome.
    const hist = ctrl.history();
    test.eq(hist.length, 4);
    test.eq(hist[0].outcome, "accepted");
    test.eq(hist[2].outcome, "accepted");
    test.eq(hist[3].outcome, "rejected");
});
