// SPDX-License-Identifier: AGPL-3.0-or-later
// Persisted conversation limits. Tool batches and steering queues have separate limits.
export const sessionTurns = 16;
export const promptCharacters = 8192;
export type TurnLimits = { calls: number, rounds: number, autoOutput: boolean };

export function validModelLimits(window: number, output: number) {
    return Number.isSafeInteger(window) && window >= 2048 && window <= 1048576 &&
        Number.isSafeInteger(output) && output >= 128 && output < window && output <= 8192;
}
