// SPDX-License-Identifier: AGPL-3.0-or-later
import { reviewFile } from "../lib/project/reviewer.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { Scripted, playback, reply } from "../lib/providers/mock.ts";

const file = { path: "a", content: "sample", revision: 1 };

test("reviewer has a bounded single response and cannot invoke tools", async () => {
    const provider = new Scripted([[
        { kind: "delta", calls: [{ index: 0, name: "delegate_review", id: "nested", args: '{"path":"a"}' }] },
        { kind: "finish", reason: "tool_calls" }, { kind: "done" }
    ]]);
    const result = await reviewFile(provider, "scripted", "child", file, new Stop());
    test.ok(!result.ok && result.code === "review_failed");
    test.eq(provider.requests.length, 1);
    test.eq(provider.requests[0].tools.length, 0);
    test.eq(provider.requests[0].maxTokens, 512);
});

test("reviewer rejects oversized input and output without clipping", async () => {
    const provider = new Scripted([reply("é".repeat(2200))]);
    const input = await reviewFile(provider, "scripted", "large", { ...file, content: "a".repeat(8192) }, new Stop());
    test.ok(!input.ok && input.code === "review_input_limit");
    test.eq(provider.requests.length, 0);
    const output = await reviewFile(provider, "scripted", "answer", file, new Stop());
    test.ok(!output.ok && output.code === "review_output_limit");
});

test("parent cancellation interrupts the child stream", async () => {
    const stop = new Stop();
    let cancelled = false;
    const provider = new Scripted([(_, child) => {
        child.subscribe(() => { cancelled = true; });
        return playback(reply("unused"), async () => stop.cancel());
    }]);
    let interrupted = false;
    try { await reviewFile(provider, "scripted", "child", file, stop); }
    catch { interrupted = true; }
    test.ok(interrupted && cancelled);
});
