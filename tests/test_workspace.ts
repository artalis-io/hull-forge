// SPDX-License-Identifier: AGPL-3.0-or-later
// Test-only behavioral model. No guest, filesystem, wire protocol or host commands.
import { Dispatcher } from "../lib/tools/dispatch.ts";
import { Policy } from "../lib/policy/read.ts";
import type { Fact } from "../lib/protocol/types.ts";
import type { Backend, Outcome } from "../lib/execution/backend.ts";
import { fixture, maxBytes } from "../lib/policy/read.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { check } from "../lib/protocol/types.ts";

const readPlan = { kind: "read", path: fixture, maxBytes } as const;

class MockWorkspace {
    private base: string;
    private overlay?: string;
    private generation = 0;
    private expires = 0;
    private destroyed = false;
    private receipts = new Map<string, { generation: number, result: Outcome }>();
    private clock: () => number;
    runs = 0;
    loseNextResponse = false;

    constructor(base: string, clock: () => number) {
        this.base = base;
        this.clock = clock;
    }

    acquire(until: number): Backend {
        check(!this.destroyed && this.clock() >= this.expires && until > this.clock(), "lease_unavailable");
        const generation = ++this.generation;
        this.expires = until;
        return {
            id: "workspace-mock-" + generation,
            run: async (plan, operationId, stop) => {
                stop.check();
                if (this.destroyed || generation !== this.generation || this.clock() >= this.expires)
                    return { ok: false, code: "stale_lease" };
                if (plan.kind !== "read" || plan.path !== fixture || plan.maxBytes !== maxBytes)
                    return { ok: false, code: "outside_scope" };
                const prior = this.receipts.get(operationId);
                if (prior) return prior.generation === generation ? { ...prior.result } :
                    { ok: false, code: "conflict" };
                this.runs++;
                const text = this.overlay ?? this.base;
                // Synthetic ASCII fixtures make the byte count deterministic.
                const result: Outcome = text.length <= maxBytes && /^[\x00-\x7f]*$/.test(text)
                    ? { ok: true, text, bytes: text.length } : { ok: false, code: "invalid_fixture" };
                this.receipts.set(operationId, { generation, result });
                if (this.loseNextResponse) {
                    this.loseNextResponse = false;
                    throw new Error("response_lost");
                }
                return { ...result };
            }
        };
    }

    // Test harness simulates guest output. This is never exposed as a tool.
    stageOutput(text: string) { check(!this.destroyed); this.overlay = text; }
    reconcile(id: string) {
        const receipt = this.receipts.get(id);
        return receipt && { ...receipt.result };
    }
    destroy() { this.destroyed = true; this.overlay = undefined; }
}

test("workspace mock isolates task overlays and fences expired or destroyed leases", async () => {
    let now = 1;
    const a = new MockWorkspace("base", () => now), b = new MockWorkspace("base", () => now);
    const old = a.acquire(2), sibling = b.acquire(5), stop = new Stop();
    a.stageOutput("changed");
    const x = await old.run(readPlan, "1", stop), y = await sibling.run(readPlan, "1", stop);
    test.ok(x.ok && x.text === "changed" && y.ok && y.text === "base");
    now = 2;
    test.ok(!(await old.run(readPlan, "2", stop)).ok);
    const renewed = a.acquire(5);
    test.ok(!(await old.run(readPlan, "2", stop)).ok);
    test.ok(!(await renewed.run(readPlan, "1", stop)).ok);
    a.destroy();
    a.destroy();
    test.ok(!(await renewed.run(readPlan, "3", stop)).ok);
    test.eq(a.runs, 1);
    test.ok((await sibling.run(readPlan, "2", stop)).ok);
});

test("workspace mock reconciles lost acknowledgements without another execution", async () => {
    const w = new MockWorkspace("base", () => 1);
    const lease = w.acquire(5), stop = new Stop();
    w.loseNextResponse = true;
    let lost = false;
    try { await lease.run(readPlan, "op", stop); } catch { lost = true; }
    test.ok(lost);
    const result = w.reconcile("op");
    test.ok(result?.ok && result.text === "base");
    w.stageOutput("changed");
    const prior = await lease.run(readPlan, "op", stop);
    test.ok(prior.ok && prior.text === "base");
    test.eq(w.runs, 1);
});

test("dispatcher stops on a lost workspace response and preserves the operation ID", async () => {
    const w = new MockWorkspace("base", () => 1);
    w.loseNextResponse = true;
    const dispatch = new Dispatcher(w.acquire(10), new Policy(() => 1, async () => ({ scope: "once", expiresAt: 8 })));
    const facts: Fact[] = [];
    let failure = "";
    try {
        await dispatch.dispatch({ sessionId: "s", stop: new Stop(), emit: f => facts.push(f) },
            [{ name: "read", id: "c", arguments: JSON.stringify({ path: fixture }) }], "s/1/1");
    } catch (e) { if (e instanceof Error) failure = e.message; }
    test.eq(failure, "reconciliation_required");
    const last = facts.at(-1);
    test.ok(last?.type === "operation" && last.phase === "interrupted" && last.uncertain &&
        w.reconcile(last.operationId)?.ok);
    test.eq(w.runs, 1);
});
