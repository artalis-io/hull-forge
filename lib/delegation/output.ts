// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";

const defaults = { locate: 512, explain: 1024, review: 2048, edit: 1024 };

export function outputLimit(taskClass?: string, override?: number) {
    check(taskClass === undefined || Object.hasOwn(defaults, taskClass), "invalid_task_class");
    const limit = override ?? (taskClass === undefined ? 512 : defaults[taskClass as keyof typeof defaults]);
    check(Number.isSafeInteger(limit) && limit > 0 && limit <= 4096, "invalid_max_output");
    return limit;
}
