// SPDX-License-Identifier: AGPL-3.0-or-later
import { plan, transition } from "../lib/workflow/plan.ts";
import { consume } from "../lib/supervisor/context.ts";
import { query } from "../lib/supervisor/evidence.ts";

test("evidence charges UTF-8 bytes cumulatively without mutating earlier revisions", () => {
    const p = plan("f", { cohort: "a", steps: [{ id: "s", mode: "supervisor", after: [], contextBytes: 256 }] });
    const running = transition(p, "s", "--claim", 0, () => { throw new Error(); });
    const value = "é".repeat(80);
    const first = consume(running, "s", value);
    test.eq(first.next.steps[0].context?.spent, first.text.length + 80);
    test.eq(running.steps[0].context?.spent, 0);
    let refused = 0;
    for (const previous of [p, first.next]) {
        try { consume(previous, "s", value); } catch { refused++; }
    }
    test.eq(refused, 2);
});

test("span evidence is precise on simple fixtures and defers ambiguous columns", () => {
    const locate = (content: string) => query("--allocate", { kind: "spans", target: "run",
        capture: { version: 1, captured: "2026-12-20T01:00:00Z", hull: {},
            files: [{ path: "a.ts", content }, { path: "b.ts", content: "  run()" }] } });
    const result = JSON.stringify(locate("function run() {}"));
    test.ok(result.includes("def:a.ts:1:10:13") && result.includes("call:b.ts:1:3:6"));
    test.ok(JSON.stringify(locate("function run() { run() }")).includes("supervisor"));
});
