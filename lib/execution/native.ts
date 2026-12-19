// SPDX-License-Identifier: AGPL-3.0-or-later
import { fs } from "hull:fs";
import { encoding } from "hull:encoding";
import { fixture, maxBytes } from "../policy/read.ts";
import type { Backend } from "./backend.ts";

// Single trusted, operator-installed fixture. No user-supplied path reaches fs.
export const nativeRead: Backend = {
    id: "hull-read",
    async run(plan, _id, stop) {
        stop.check();
        if (plan.kind !== "read" || plan.path !== fixture || plan.maxBytes !== maxBytes)
            return { ok: false, code: "outside_scope" };
        try {
            const info = fs.stat(fixture);
            if (!info || info.type !== "file" || info.size > maxBytes)
                return { ok: false, code: "fixture_unavailable" };
            const bytes = fs.read(fixture);
            if (bytes.byteLength > maxBytes) return { ok: false, code: "too_large" };
            const text = encoding.utf8.decode(bytes);
            if (text === null) return { ok: false, code: "invalid_utf8" };
            return { ok: true, text, bytes: bytes.byteLength };
        } catch { return { ok: false, code: "read_failed" }; }
    }
};
