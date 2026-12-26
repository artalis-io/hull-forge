// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, record } from "../protocol/types.ts";
import type { Tool } from "./server.ts";

export type Property = { type: "object", additionalProperties: { type: "string" }, maxProperties: number } | { type: "integer", minimum: number, maximum?: number } | { type: "string", enum?: string[], maxLength?: number }

export function tool(name: string, description: string, properties: Record<string, Property>, run: Tool["call"], optional: string[] = []): Tool {
    const required = Object.keys(properties).filter(key => key !== "offset" && key !== "known" && !optional.includes(key));
    return { name, description, inputSchema: { type: "object", properties, required, additionalProperties: false },
        call(args) {
            check(required.every(key => Object.hasOwn(args, key)), "missing_argument");
            for (const [key, value] of Object.entries(args)) {
                check(Object.hasOwn(properties, key), "unknown_argument");
                const field = properties[key];
                if (field.type === "object") check(record(value), "invalid_manifest");
                else if (field.type === "integer")
                    check(typeof value === "number" && Number.isSafeInteger(value) && value >= field.minimum &&
                        (field.maximum === undefined || value <= field.maximum), key === "offset" ? "invalid_offset" : "invalid_argument");
                else check(typeof value === "string" && value.trim() && (!field.enum || field.enum.includes(value))
                    && (!field.maxLength || value.length <= field.maxLength), "invalid_argument");
            }
            return run(args);
        }
    };
}
