// SPDX-License-Identifier: AGPL-3.0-or-later
import { promptCharacters } from "../protocol/limits.ts";

// History is private to the current session. Only explicit Enter submits text.
export class Composer {
    private chars: string[] = [];
    private cursor = 0;
    private history: string[] = [];
    private offset = 0;
    private scratch = "";
    get text() { return this.chars.join(""); }
    get left() { return this.chars.slice(0, this.cursor).join(""); }
    get right() { return this.chars.slice(this.cursor).join(""); }

    private replace(value: string) {
        this.chars = Array.from(value);
        this.cursor = this.chars.length;
    }
    reset() {
        this.replace("");
        this.offset = 0;
        this.scratch = "";
    }
    remember() {
        const value = this.text.trim();
        if (value && value !== this.history[0]) this.history = [value, ...this.history.slice(0, 49)];
        this.reset();
    }
    insert(value: string) {
        if (this.text.length + value.length > promptCharacters) return false;
        const added = Array.from(value.replace(/[\r\n]/g, " "));
        this.chars = this.chars.slice(0, this.cursor).concat(added, this.chars.slice(this.cursor));
        this.cursor += added.length;
        return true;
    }
    key(name: string) {
        switch (name) {
        case "left": if (this.cursor) this.cursor--; break;
        case "right": if (this.cursor < this.chars.length) this.cursor++; break;
        case "home": case "ctrl+a": this.cursor = 0; break;
        case "end": case "ctrl+e": this.cursor = this.chars.length; break;
        case "escape": case "ctrl+u": this.reset(); break;
        case "backspace": if (this.cursor) this.chars.splice(--this.cursor, 1); break;
        case "delete": this.chars.splice(this.cursor, 1); break;
        case "up": case "down":
            if (!this.offset) this.scratch = this.text;
            this.offset = Math.max(0, Math.min(this.history.length, this.offset + (name === "up" ? 1 : -1)));
            this.replace(this.offset ? this.history[this.offset - 1] : this.scratch);
            break;
        }
    }
}
