// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { CheckCommand } from "./backend.ts";

export function checkCommand(command: string): CheckCommand {
    if (command.startsWith("export ")) return { kind: "request", recipe: command.slice(7) };
    check(command.startsWith("import "), "invalid_verification_command");
    return { kind: "report", json: command.slice(7) };
}
