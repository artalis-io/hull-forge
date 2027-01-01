// SPDX-License-Identifier: AGPL-3.0-or-later
import { AdaptiveBudgetController, extractAdaptiveSignals } from "../lib/protocol/adaptive-budget.ts";
import { options } from "../lib/standalone/options.ts";
import { RunUsage } from "../lib/standalone/usage.ts";
import { Agent } from "../lib/agent/engine.ts";
import { MemoryJournal } from "../lib/sessions/journal.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import type { Frame, Provider, Request } from "../lib/protocol/types.ts";
import type { Dispatch } from "../lib/tools/dispatcher.ts";

test("adaptive budget policy is disabled by default and refuses ungrounded or infra-triggered extensions", () => {
    const usage = { usedRequests: 3, usedToolCalls: 4, usedTokens: 12000, usedWallMs: 30000 };
    const off = new AdaptiveBudgetController({
        enabled: false,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 64000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    });
    const denied = off.evaluate({ kind: "incomplete_source_read", path: "lib/a.ts", eof: false, nextOffset: 101 }, usage);
    test.ok(!denied.granted && denied.reason === "adaptive_budget_disabled");
    test.eq(off.requestCap, 4);
    test.eq(off.extensionsGranted, 0);

    const on = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 64000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    }, () => 1000);

    // Easy tasks with no signals stay at lean base budget.
    test.eq(on.requestCap, 4);
    test.eq(on.implRequestCap, 2);
    test.eq(on.repairRequestCap, 1);
    test.eq(on.toolCallCap, 6);
    test.eq(on.extensionsGranted, 0);

    // Ungrounded model requests and infrastructure failures are refused.
    const modelReq = on.evaluate({ kind: "model_requested_more", reason: "need more thinking" }, usage);
    test.ok(!modelReq.granted && modelReq.reason === "ungrounded_model_request_refused");
    const infra = on.evaluate({ kind: "infrastructure_failure", code: "unqualified_image" }, usage);
    test.ok(!infra.granted && infra.reason === "infrastructure_failure_refused:unqualified_image");
    test.eq(on.requestCap, 4);
});

test("adaptive budget enforces forward-progress read cursors, anti-loop deduplication, and all seven hard cumulative ceilings", () => {
    let t = 5000;
    const ctrl = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 50000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    }, () => (t += 100));

    const u1 = { usedRequests: 2, usedToolCalls: 2, usedTokens: 10000, usedWallMs: 20000, usedVerifications: 0 };

    // First incomplete read with advancing cursor succeeds (+1 impl, +2 tools).
    const r1 = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/project/reconcile.ts", eof: false, nextOffset: 101 }, u1);
    test.ok(r1.granted && r1.addedImplRequests === 1 && r1.addedToolCalls === 2 && ctrl.implRequestCap === 3 && ctrl.requestCap === 5);
    ctrl.settleLast("accepted", { ...u1, usedRequests: 3, usedTokens: 15000 });

    // Repeated identical read cursor (no forward progress) is refused!
    const repeatRead = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/project/reconcile.ts", eof: false, nextOffset: 101 }, u1);
    test.ok(!repeatRead.granted && repeatRead.reason === "no_forward_progress_read");

    // Further advancing read cursor on the same file is allowed up to maxReadGrants / hardMaxImplRequests.
    const r2 = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/project/reconcile.ts", eof: false, nextOffset: 201 }, u1);
    test.ok(r2.granted && ctrl.implRequestCap === 4 && ctrl.requestCap === 6);
    ctrl.settleLast("accepted", { ...u1, usedRequests: 4, usedTokens: 21000 });

    // Third read hits hard_impl_ceiling_reached / signal_grant_limit_reached.
    const r3 = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/project/reconcile.ts", eof: false, nextOffset: 301 }, u1);
    test.ok(!r3.granted && r3.reason === "signal_grant_limit_reached");

    // Recoverable tool error hits hard_impl_ceiling_reached because impl is already at 4/4!
    const errCeiling = ctrl.evaluate({ kind: "recoverable_tool_error", code: "no_match", tool: "edit_batch" }, u1);
    test.ok(!errCeiling.granted && errCeiling.reason === "hard_impl_ceiling_reached");

    // Genuine verification rejection can still grant +1 repair (repair 1 -> 2, gross 6 -> 7).
    const digest = "a".repeat(64);
    const rep1 = ctrl.evaluate({ kind: "genuine_verification_rejection", overlayDigest: digest, verified: true, accepted: false, verificationAttempt: 1 }, { ...u1, usedVerifications: 1 });
    test.ok(rep1.granted && rep1.addedRepairRequests === 1 && ctrl.repairRequestCap === 2 && ctrl.requestCap === 7);
    ctrl.settleLast("accepted", { ...u1, usedRequests: 7, usedTokens: 32000, usedVerifications: 2 });

    // Repeated rejection of same overlay is refused.
    const repDup = ctrl.evaluate({ kind: "genuine_verification_rejection", overlayDigest: digest, verified: true, accepted: false, verificationAttempt: 1 }, { ...u1, usedVerifications: 1 });
    test.ok(!repDup.granted && repDup.reason === "repeated_overlay_rejection_refused");

    // Different overlay at verification attempt >= hardMaxVerifications is refused.
    const repMaxV = ctrl.evaluate({ kind: "genuine_verification_rejection", overlayDigest: "b".repeat(64), verified: true, accepted: false, verificationAttempt: 2 }, { ...u1, usedVerifications: 2 });
    test.ok(!repMaxV.granted && repMaxV.reason === "hard_verification_ceiling_reached");

    // Repeated identical tool error is refused on a fresh controller.
    const ctrlErr = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 50000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    });
    const te1 = ctrlErr.evaluate({ kind: "recoverable_tool_error", code: "stale_revision", tool: "edit" }, u1);
    test.ok(te1.granted && ctrlErr.implRequestCap === 3);
    const te2 = ctrlErr.evaluate({ kind: "recoverable_tool_error", code: "stale_revision", tool: "edit" }, u1);
    test.ok(!te2.granted && te2.reason === "repeated_tool_error_refused");

    // Token and wall ceilings refuse extensions.
    test.eq(ctrlErr.evaluate({ kind: "incomplete_source_read", path: "x.ts", eof: false, nextOffset: 51 }, { ...u1, usedTokens: 50000 }).reason, "hard_token_ceiling_reached");
    test.eq(ctrlErr.evaluate({ kind: "incomplete_source_read", path: "x.ts", eof: false, nextOffset: 51 }, { ...u1, usedWallMs: 240000 }).reason, "hard_wall_ceiling_reached");

    // Structured summary aggregates grants, incremental tokens, and reasons accurately.
    const summary = ctrl.summary();
    test.eq(summary.extensionsGranted, 3);
    test.eq(summary.totalAddedImplRequests, 2);
    test.eq(summary.totalAddedRepairRequests, 1);
    test.eq(summary.totalIncrementalTokens, (15000 - 10000) + (21000 - 10000) + (32000 - 10000));
});

test("extractAdaptiveSignals parses read eof=false and deterministic recoverable errors while ignoring scope denials", () => {
    const signals = extractAdaptiveSignals([
        { name: "read_batch", ok: true, content: JSON.stringify([
            { path: "lib/a.ts", offset: 1, end: 100, eof: false, next_offset: 101 },
            { path: "lib/b.ts", offset: 1, end: 40, eof: true }
        ]) },
        { name: "edit_batch", ok: false, content: "no_match" },
        { name: "read", ok: false, content: "outside_selection" }
    ]);
    test.eq(signals.length, 2);
    test.ok(signals[0].kind === "incomplete_source_read" && signals[0].path === "lib/a.ts" && signals[0].nextOffset === 101);
    test.ok(signals[1].kind === "recoverable_tool_error" && signals[1].code === "no_match" && signals[1].tool === "edit_batch");
});

test("options gate --adaptive-budget as strictly opt-in and Agent + RunUsage integration extends only on advancing evidence", async () => {
    const def = options(["--provider", "herding", "--headless", "--include", "a.ts", "--requests", "4", "do task"], "m");
    test.eq(def.adaptiveBudget, false);
    const optIn = options(["--provider", "herding", "--stdio", "--include", "a.ts", "--requests", "4", "--rounds", "2", "--adaptive-budget"], "m");
    test.eq(optIn.adaptiveBudget, true);
    let refused = false;
    try { options(["--provider", "herding", "--headless", "--include", "a.ts", "--adaptive-budget", "do task"], "m"); } catch { refused = true; }
    test.ok(refused);

    // Live Agent + RunUsage + AdaptiveBudgetController integration:
    // Base is 2 rounds, 3 gross requests (1 probe + 2 impl). Round 0 returns eof=false -> extends to 3 rounds / 4 gross!
    const meter = new RunUsage(undefined, 3);
    const ctrl = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 3, baseImplRequests: 2, baseRepairRequests: 0, baseToolCalls: 4,
        hardMaxRequests: 5, hardMaxImplRequests: 4, hardMaxRepairRequests: 0, hardMaxToolCalls: 8,
        hardMaxTokens: 50000, hardMaxWallMs: 60000, hardMaxVerifications: 2
    });

    let callSeq = 0;
    const provider: Provider = {
        async discover() {
            return { models: [{ id: "m", tools: "yes", context_length: 8192, max_completion_tokens: 1024 }], limits: { max_tokens: 1024 } };
        },
        stream(request: Request) {
            const res = meter.reserve(request);
            callSeq++;
            const frames: Frame[] = callSeq === 1
                ? [
                    { kind: "delta", calls: [{ index: 0, id: "c1", name: "read", args: '{"path":"a.ts"}' }] },
                    { kind: "finish", reason: "tool_calls" },
                    { kind: "usage", usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } },
                    { kind: "done" }
                ]
                : callSeq === 2
                    ? [
                        { kind: "delta", calls: [{ index: 0, id: "c2", name: "read", args: '{"path":"a.ts","offset":101}' }] },
                        { kind: "finish", reason: "tool_calls" },
                        { kind: "usage", usage: { prompt_tokens: 150, completion_tokens: 20, total_tokens: 170 } },
                        { kind: "done" }
                    ]
                    : [
                        { kind: "delta", text: "done" },
                        { kind: "finish", reason: "stop" },
                        { kind: "usage", usage: { prompt_tokens: 200, completion_tokens: 10, total_tokens: 210 } },
                        { kind: "done" }
                    ];
            let i = 0;
            return {
                async next() {
                    const f = frames[i++] ?? null;
                    if (f?.kind === "usage") res.settle(f.usage);
                    return f;
                },
                close() {}
            };
        }
    };

    const dispatch: Dispatch = {
        schemas: () => [{ name: "read", description: "read", parameters: { type: "object", properties: {} } }],
        async dispatch(_ctx, calls) {
            return calls.map(c => ({
                result: {
                    role: "tool" as const,
                    callId: c.id,
                    error: false,
                    content: c.id === "c1"
                        ? JSON.stringify({ path: "a.ts", offset: 1, end: 100, eof: false, next_offset: 101 })
                        : JSON.stringify({ path: "a.ts", offset: 101, end: 150, eof: true })
                },
                terminate: false
            }));
        }
    };

    const agent = new Agent({
        provider, dispatch, journal: new MemoryJournal("ab", () => 1), sleep: async () => {},
        limits: { calls: 4, rounds: 2, autoOutput: false },
        remainingRequests: () => meter.remainingRequests,
        onRoundEnd: ({ observations }) => {
            let addRounds = 0, addCalls = 0;
            for (const sig of extractAdaptiveSignals(observations)) {
                const dec = ctrl.evaluate(sig, {
                    usedRequests: meter.identities.length,
                    usedToolCalls: callSeq,
                    usedTokens: meter.totalTokens,
                    usedWallMs: 1000
                });
                if (dec.granted && dec.addedImplRequests > 0) {
                    meter.extendRequestLimit(dec.addedImplRequests, ctrl.config.hardMaxRequests);
                    addRounds += dec.addedImplRequests;
                    addCalls += dec.addedToolCalls;
                }
            }
            return addRounds > 0 ? { addRounds, addCalls } : undefined;
        },
        onTurnEnd: state => ctrl.settlePending(state === "completed" ? "accepted" : "exhausted", {
            usedRequests: meter.identities.length,
            usedToolCalls: callSeq,
            usedTokens: meter.totalTokens,
            usedWallMs: 2000
        })
    });

    const finalState = await agent.run("complete task", "m", new Stop());
    test.eq(finalState, "completed");
    test.eq(callSeq, 3);
    test.eq(ctrl.extensionsGranted, 1);
    test.eq(ctrl.summary().records[0].outcome, "accepted");
    test.ok((ctrl.summary().records[0].incrementalTokens ?? 0) > 0);
});

test("settlePending reclaims unused grants without leaking to repair, prevents double counting, and settles cancellation and failure", () => {
    const meter = new RunUsage(undefined, 4); // 1 probe + 2 impl + 1 reserved repair
    const ctrl = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 64000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    });

    // Grant +1 impl on round 0 (4 -> 5 gross), but turn completes in only 2 impl requests (grant unused!).
    const g1 = ctrl.evaluate({ kind: "incomplete_source_read", path: "lib/a.ts", eof: false, nextOffset: 50 },
        { usedRequests: 2, usedToolCalls: 1, usedTokens: 5000, usedWallMs: 5000 });
    test.ok(g1.granted && ctrl.requestCap === 5 && ctrl.implRequestCap === 3);
    meter.extendRequestLimit(1, ctrl.config.hardMaxRequests);
    test.eq(meter.remainingRequests, 5);

    const settled = ctrl.settlePending("accepted",
        { usedRequests: 3, usedToolCalls: 2, usedTokens: 9000, usedWallMs: 12000 },
        { kind: "impl", turnRequestsUsed: 2 });
    test.eq(settled.unusedGrants, 1);
    test.eq(settled.reclaimedRequests, 1);
    meter.reclaimUnusedRequestLimit(settled.reclaimedRequests);
    // Unused impl grant reclaimed: requestCap returns to 4, meter returns to 4 (cannot inflate repair budget!).
    test.eq(ctrl.requestCap, 4);
    test.eq(ctrl.implRequestCap, 2);
    test.eq(meter.remainingRequests, 4);
    test.eq(ctrl.summary().unusedGrants, 1);
    test.eq(ctrl.summary().reclaimedRequests, 1);
    test.eq(ctrl.summary().records[0].outcome, "unused");
    test.eq(ctrl.summary().records[0].incrementalTokens, 0);

    // Two consumed impl grants settle with telescoping (non-double-counted) incremental tokens.
    const c2 = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 64000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    });
    c2.evaluate({ kind: "incomplete_source_read", path: "lib/a.ts", eof: false, nextOffset: 50 },
        { usedRequests: 2, usedToolCalls: 1, usedTokens: 4000, usedWallMs: 5000 });
    c2.evaluate({ kind: "incomplete_source_read", path: "lib/a.ts", eof: false, nextOffset: 100 },
        { usedRequests: 3, usedToolCalls: 2, usedTokens: 10000, usedWallMs: 10000 });
    const s2 = c2.settlePending("accepted",
        { usedRequests: 5, usedToolCalls: 4, usedTokens: 19000, usedWallMs: 20000 },
        { kind: "impl", turnRequestsUsed: 4 });
    test.eq(s2.unusedGrants, 0);
    test.eq(c2.summary().records[0].incrementalTokens, 6000);
    test.eq(c2.summary().records[1].incrementalTokens, 9000);
    test.eq(c2.summary().totalIncrementalTokens, 15000); // exact 19000 - 4000, zero double counting!

    // Cancellation settles pending grant cleanly as "cancelled" and reclaims unused capacity.
    const c3 = new AdaptiveBudgetController({
        enabled: true,
        baseRequests: 4, baseImplRequests: 2, baseRepairRequests: 1, baseToolCalls: 6,
        hardMaxRequests: 7, hardMaxImplRequests: 4, hardMaxRepairRequests: 2, hardMaxToolCalls: 12,
        hardMaxTokens: 64000, hardMaxWallMs: 240000, hardMaxVerifications: 2
    });
    c3.evaluate({ kind: "recoverable_tool_error", code: "no_match", tool: "edit_batch" },
        { usedRequests: 2, usedToolCalls: 2, usedTokens: 8000, usedWallMs: 15000 });
    const s3 = c3.settlePending("cancelled",
        { usedRequests: 4, usedToolCalls: 3, usedTokens: 12000, usedWallMs: 30000 },
        { kind: "impl", turnRequestsUsed: 3 });
    test.eq(s3.unusedGrants, 0);
    test.eq(c3.summary().records[0].outcome, "cancelled");
    test.eq(c3.summary().records[0].incrementalTokens, 4000);
});
