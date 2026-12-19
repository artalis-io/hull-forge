// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { SessionStore } from "./checkpoints.ts";
import { writePaths } from "./input.ts";

export function browse(store: SessionStore, action: string, args: string[], requireId = false) {
    let offset = 0;
    if (args[0] === "--offset") {
        check(/^\d{1,8}$/.test(args[1] ?? ""), "invalid_offset");
        offset = Number(args[1]);
        args = args.slice(2);
    }
    if (action === "sessions") return store.search(args.join(" "), offset);
    check(action === "tree" && args.length <= 1 && (!requireId || args.length === 1), "invalid_options");
    return (args.length ? store.sibling(args[0]) : store).tree(offset);
}

export function navigate(store: SessionStore, text: string, writable: string[]) {
    const [action, ...args] = text.slice(1).split(/\s+/);
    if (action === "sessions" || action === "tree")
        return { label: action === "tree" ? "Tree" : "Sessions", data: browse(store, action, args) };
    const [id, ...options] = args;
    check(id, "invalid_session");
    if (action === "fork") {
        check(options.length <= 1 && (!options.length || /^[1-9]\d?$/.test(options[0])), "invalid_turn");
        const turn = options.length ? Number(options[0]) : undefined;
        return { store: store.fork(id, turn), writable: turn === undefined ? writable : [] };
    }
    check(action === "resume", "invalid_options");
    const paths = writePaths(options);
    const sibling = store.sibling(id);
    sibling.read();
    return { store: sibling, writable: paths };
}
