// SPDX-License-Identifier: AGPL-3.0-or-later
export class Fault extends Error {}
export function check(value: unknown, code = "malformed_stream"): asserts value {
    if (!value) throw new Fault(code);
}
