// SPDX-License-Identifier: AGPL-3.0-or-later
export type Measurement = {
    accepted: boolean, supervisor: number | null, worker: number | null, wallMs: number,
    workerMs?: number, reserved: number
}
