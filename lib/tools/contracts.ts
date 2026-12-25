// SPDX-License-Identifier: AGPL-3.0-or-later
export const maxBytes = 4096;
export const maxBatchBytes = 3 * maxBytes;
export type Grant = { expiresAt: number, consume(): string | undefined }
export type Outcome = { ok: true, text: string, bytes: number } | { ok: false, code: string }
