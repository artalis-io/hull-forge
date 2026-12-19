// SPDX-License-Identifier: AGPL-3.0-or-later
// Fixture composition for the original offline and gateway profiles.
import { ToolDispatcher } from "./dispatcher.ts";
import type { Tool } from "./dispatcher.ts";
import { fixture, maxBytes } from "../policy/read.ts";
import type { Policy, Read } from "../policy/read.ts";
import type { Backend } from "../execution/backend.ts";

export const read: Tool<Read> = {
    schema: { name: "read", description: "Read the approved UTF-8 fixture.",
        parameters: { type: "object", properties: { path: { type: "string", enum: [fixture] } },
            required: ["path"], additionalProperties: false } },
    plan(args) {
        // The narrow grammar rejects duplicate keys, extra properties and ambiguous paths.
        if (!/^\s*\{\s*"path"\s*:\s*"fixtures\/read\.txt"\s*\}\s*$/.test(args)) return;
        return { kind: "read", path: fixture, maxBytes };
    }
};

export class Dispatcher extends ToolDispatcher<Read> {
    constructor(backend: Backend, policy: Policy, tools: Tool<Read>[] = [read]) {
        super(backend, policy, tools);
    }
}
