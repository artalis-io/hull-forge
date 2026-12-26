// SPDX-License-Identifier: AGPL-3.0-or-later
import { crypto } from "hull:crypto";
import { encoding } from "hull:encoding";

// Content and path disambiguate revision counters shared by independent sessions.
export function spanRef(file: { path: string, revision: number, content: string }, first: number, last = first) {
    const id = encoding.hex.encode(crypto.sha256(JSON.stringify([
        "forge-span-v1", file.path, file.revision, file.content, first, last
    ])));
    const path = file.path.replace(/[^\w./+-]/gu, ch => "%" + encoding.hex.encode(encoding.utf8.encode(ch)).match(/../g)!.join("%"));
    return path + ":" + first + (first === last ? "" : "-" + last) + "@" + id;
}
