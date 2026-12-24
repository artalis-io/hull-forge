// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { Snapshot } from "../project/snapshot.ts";
import { projectQuery } from "../services/query.ts";
import { searchTool } from "../mcp/query.ts";
import { toolsFor } from "../mcp/tools.ts";
import { server } from "../mcp/server.ts";
import type { Tool } from "../mcp/server.ts";
import { capture } from "./workspace.ts";

export function selection(args: string[], allowIndex: boolean) {
    check(args.length > 0 && args.length % 2 === 0, "selection_required");
    const roots: string[] = [];
    for (let i = 0; i < args.length; i += 2) {
        const path = args[i + 1];
        check(args[i] === "--include" && path && !path.startsWith("--") &&
            path !== "@state" && !path.startsWith("@state/"), "invalid_selection");
        roots.push(path);
    }
    return capture(roots, [], allowIndex);
}

export async function serve(ctx: Hull.MainContext, source: ReturnType<typeof selection>, extra: Tool[] = []) {
    const query = projectQuery(source.index ?? new Snapshot(source.files), source.baseline, new Date().toISOString());
    const tools = toolsFor({ ...query, status: () => ({ ...query.status(), readOnly: !extra.length }) });
    const handle = server([...tools, searchTool(query), ...extra]);
    while (!ctx.signal.aborted) {
        const line = ctx.stdin.read();
        if (line === null) break;
        const response = await handle(line);
        if (response) {
            ctx.stdout.write(JSON.stringify(response) + "\n");
            ctx.stdout.flush();
        }
    }
    return 0;
}
