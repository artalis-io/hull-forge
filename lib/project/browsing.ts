// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Page } from "./checkpoints.ts";

// References belong to the displayed page. Never resolve a row against a fresh query.
export class Browser {
    private ids: string[] = [];
    private file?: string;

    sessions(page: Page) {
        this.ids = page.entries.map(entry => entry.id);
        return { ...page, entries: page.entries.map((entry, i) => ({ number: i + 1, ...entry })) };
    }

    pick(value: string) {
        const id = this.ids[Number(value) - 1];
        check(/^[1-9]\d?$/.test(value) && id, "select_listed_session");
        return id;
    }

    step<T extends { path: string }>(files: T[], forward: boolean) {
        const index = files.findIndex(file => file.path === this.file);
        const next = index < 0 ? (forward ? 0 : files.length - 1) :
            (index + (forward ? 1 : -1) + files.length) % files.length;
        this.file = files[next]?.path;
        return files[next];
    }
}
