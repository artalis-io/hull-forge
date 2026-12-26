// SPDX-License-Identifier: AGPL-3.0-or-later
import { Fault, record } from "../protocol/types.ts";

type Fields = Record<string, unknown>
export type Tool = {
    name: string, description: string, inputSchema: Fields,
    effect?: "inference" | "cancel"
    call(args: Fields): unknown
}

const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

function error(id: unknown, code: number, message: string) {
    return { jsonrpc: "2.0", id, error: { code, message } };
}

// One initialized client per stdio process. A worker submission only enqueues work.
export function server(tools: Tool[]) {
    let phase = "new";
    const descriptors = tools.map(({ name, description, inputSchema, effect }) => ({
        name, description, inputSchema, annotations: { readOnlyHint: !effect, openWorldHint: effect === "inference" }
    }));
    return function handle(line: string) {
        if (line.length > 65536) return error(null, -32600, "Request too large");
        let request: unknown;
        try { request = JSON.parse(line); }
        catch { return error(null, -32700, "Parse error"); }
        if (!record(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string")
            return error(null, -32600, "Invalid Request");
        const { method, id, params = {} } = request;
        if (id === undefined) {
            if (method === "notifications/initialized" && phase === "starting" && record(params)) phase = "ready";
            return;
        }
        if (!(typeof id === "string" && id.length <= 256) && !Number.isSafeInteger(id))
            return error(null, -32600, "Invalid request ID");
        const reply = (result: unknown) => ({ jsonrpc: "2.0", id, result });
        const invalid = () => error(id, -32602, "Invalid params");
        if (!record(params)) return invalid();
        if (method === "ping") return reply({});
        if (method === "initialize") {
            if (phase !== "new") return error(id, -32600, "Already initialized");
            const { protocolVersion, capabilities, clientInfo } = params;
            if (typeof protocolVersion !== "string" || !record(capabilities) || !record(clientInfo)
                || typeof clientInfo.name !== "string" || typeof clientInfo.version !== "string") return invalid();
            phase = "starting";
            return reply({ protocolVersion: versions.includes(protocolVersion) ? protocolVersion : versions[0],
                capabilities: { tools: { listChanged: false } }, serverInfo: { name: "hull-forge", version: "0.1.1" } });
        }
        if (phase !== "ready") return error(id, -32002, "Not initialized");
        if (method === "tools/list") return params.cursor === undefined ? reply({ tools: descriptors }) : invalid();
        if (method !== "tools/call") return error(id, -32601, "Method not found");
        const tool = tools.find(t => t.name === params.name);
        const args = params.arguments === undefined ? {} : params.arguments;
        if (!tool || !record(args)) return invalid();
        const render = (value: unknown) => {
            const text = JSON.stringify(value);
            if (text.length > 4096) throw new Fault("result_limit");
            return reply({ content: [{ type: "text", text }] });
        };
        const failed = (e: unknown) => {
            if (!(e instanceof Fault)) return error(id, -32603, "Internal error");
            return reply({ isError: true, content: [{ type: "text", text: e.message }] });
        };
        try {
            const value = tool.call(args);
            return value instanceof Promise ? value.then(render).catch(failed) : render(value);
        } catch (e) { return failed(e); }
    };
}
