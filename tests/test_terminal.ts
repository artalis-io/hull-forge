// SPDX-License-Identifier: AGPL-3.0-or-later
import { Composer } from "../lib/project/composer.ts";
import { banner, colors, clip, wrap, message, Transcript } from "../lib/project/screen.ts";

test("composer edits code points and recalls a draft without submitting pasted lines", () => {
    const input = new Composer();
    input.insert("a🔥b");
    input.key("left");
    input.key("backspace");
    input.insert("Z");
    test.eq(input.text, "aZb");
    input.remember();
    input.insert("draft\n/approve");
    input.key("up");
    test.eq(input.text, "aZb");
    input.key("down");
    test.eq(input.text, "draft /approve");
    test.eq(input.insert("x".repeat(8192)), false);
    test.eq(input.left, "draft /approve");
    input.key("home");
    input.key("delete");
    test.eq(input.right, "raft /approve");
    input.key("escape");
    test.eq(input.text, "");
});

test("banner fits and untrusted terminal controls are visible as escaped data", () => {
    test.eq(colors.length, banner.length);
    for (const row of banner) test.eq(clip(row, 50), row);
    test.eq(clip("a🔥b", 3, true), "🔥b");
    test.eq(clip("a🔥b", 2), "a");
    test.eq(wrap("a🔥b\n", 3).join("|"), "a🔥|b|");
    const log = new Transcript();
    log.add(message("+", "\x1b[31m\u202e"));
    test.eq(log.view(80)[0].text, "+ \\u001b[31m\\u202e");
    test.eq(log.view(4).map(r => r.text).join(""), log.view(80)[0].text);
    log.clear();
    test.eq(log.view(80).length, 0);
});
