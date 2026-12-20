// SPDX-License-Identifier: AGPL-3.0-or-later
import { server } from "../lib/mcp/server.ts";
import { toolsFor } from "../lib/mcp/tools.ts";
import { capture } from "../lib/supervision/capture.ts";
import { supervision } from "../lib/supervision/service.ts";

const captured = "2026-12-20T01:00:00Z";
const files = [
    { path: "cost.ts", content: "function unrelated() {}\nfunction cost(n: number) { return privateBody; }" },
    { path: "use.ts", content: "cost(1)" },
    { path: ".pi/skills/private.ts", content: "cost(2)" }
];

test("supervision exposes only captured fields and distinguishes missing from empty", () => {
    const service = supervision(capture({ version: 1, captured, files, hull: {
        manifest: [{ declared: true, mode: "cli", runtime: "js", modules: [], env: ["private-key"] }],
        routes: []
    }}));
    test.eq(service.status().changes, null);
    test.eq(service.hull("routes").items.length, 0);
    test.ok(!JSON.stringify(service.hull("manifest")).includes("private-key"));
    const result = JSON.stringify(service.plan("cost"));
    test.ok(result.includes("use.ts") && result.includes("cost.ts") && !result.includes("private") && !result.includes("unrelated"));
    test.eq(service.plan("unmatched").symbols.total, 0);
    const tools = toolsFor(service);
    test.eq(tools.map(t => t.name).join(), "forge_status,forge_hull,forge_plan,forge_allocate,forge_context");
});

test("MCP negotiates versions, waits for initialization and refuses unsolicited commands", () => {
    const handle = server(toolsFor(supervision(capture({ version: 1, captured, files, hull: {} }))));
    const send = (method: string, id?: number, params = {}) =>
        JSON.parse(JSON.stringify(handle(JSON.stringify({ jsonrpc: "2.0", method, id, params })) ?? null));
    const init = { protocolVersion: "unknown", capabilities: {}, clientInfo: { name: "test", version: "1" } };
    test.eq(send("initialize", 0, init).result.protocolVersion, "2025-11-25");
    test.eq(send("tools/list", 1).error.code, -32002);
    test.eq(send("notifications/initialized"), null);
    test.eq(send("initialize", 2, init).error.code, -32600);
    test.eq(send("tools/call", 3, { name: "hull_eval" }).error.code, -32602);
    test.eq(send("tools/call", 4, { name: "forge_plan", arguments: {task: "x".repeat(513)} }).result.isError, true);
    test.eq(send("tools/call", 5, { name: "forge_status" }).id, 5);
});

test("supervision bounds large pages and makes forward progress on oversized entries", () => {
    const service = supervision(capture({version: 1, captured, files, hull: {
        errors: [{ message: "\u0001".repeat(800) }, { message: "next" }]
    }}));
    test.eq(service.hull("errors").next, 1);
    test.eq(service.hull("errors", 1).next, null);
    test.ok(JSON.stringify(service.hull("errors")).length <= 4096);
});

test("allocation reuses bounded evidence and defers ambiguous or unsupported requests", () => {
    const service = supervision(capture({ version: 1, captured, files, hull: { routes: [],
        validation: [{ path: "cost.ts", ok: null, findings: 0, error: "unsupported" }] } }));
    const answer = service.allocate("references", "cost");
    test.ok("ref" in answer && JSON.stringify(answer).includes("use.ts"));
    if ("ref" in answer && typeof answer.ref === "string") {
        const same = service.allocate("references", "cost", answer.ref);
        test.ok("unchanged" in same && same.unchanged && !("value" in same));
        test.ok("value" in service.allocate("definition", "cost", answer.ref));
    }
    test.eq(service.allocate("fact", "routes").mode, "deterministic");
    test.eq(service.allocate("validation", "cost.ts").mode, "supervisor");
    test.eq(service.allocate("definition", "Cost").reason, "missing");
    test.eq(service.allocate("delegate", "edit").mode, "delegated");
    const more = [...files, { path: "another.ts", content: "function cost() {}" }];
    const next = supervision(capture({ version: 1, captured, files: more, hull: {} }));
    test.eq(next.allocate("definition", "cost").reason, "ambiguous");
    const previous = Object.fromEntries((service.delta({}).items as {path: string, ref: string}[]).map(x => [x.path, x.ref]));
    test.eq(Object.keys(previous).length, 2);
    test.eq(service.delta(previous).total, 0);
    test.eq(next.delta(previous).total, 1);
    test.ok(!JSON.stringify(next.delta(previous)).includes("private"));
});

test("new capture changes file refs and preserves unchanged facts", () => {
    const hull = { validation: [{ path: "cost.ts", ok: false, error: "syntax", findings: 1 }] };
    const first = supervision(capture({version: 1, captured, files, hull}));
    const second = supervision(capture({version: 1, captured, files: [{path: "cost.ts", content: "changed"}], hull}));
    const refs = Object.fromEntries((first.delta({}).items as {path: string, ref: string}[]).map(r => [r.path, r.ref]));
    test.ok(first.status().sourceRef !== second.status().sourceRef);
    const delta = second.delta(refs);
    test.eq(delta.total, 2);
    test.eq((delta.items[1] as {ref: string | null}).ref, null);
    const result = second.allocate("validation", "cost.ts");
    test.eq(result.mode, "deterministic");
    test.ok(JSON.stringify(result).includes('"ok":false'));
});
