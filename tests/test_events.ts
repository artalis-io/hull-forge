// SPDX-License-Identifier: AGPL-3.0-or-later
import { EventFeed } from "../lib/project/events.ts";

function rejects(fn: () => void, expected: string) {
    let code = "";
    try { fn(); } catch (e) { if (e instanceof Error) code = e.message; }
    test.eq(code, expected);
}

test("event feed exposes latest sequence and retained snapshot count", () => {
    const feed = new EventFeed<{ value: string }>();
    test.eq(feed.latest, 0);
    test.eq(feed.snapshotCount(), 0);
    feed.publish({ value: "1" });
    test.eq(feed.latest, 1);
    test.eq(feed.snapshotCount(), 1);
    for (let i = 2; i <= 257; i++) feed.publish({ value: String(i) });
    test.eq(feed.latest, 257);
    test.eq(feed.snapshotCount(), 256);
});

test("event cursors bound replay and isolate observers", () => {
    const feed = new EventFeed<{ value: string }>();
    const detach = feed.subscribe(0, e => { e.value = "changed"; });
    for (let i = 1; i <= 257; i++) feed.publish({ value: String(i) });
    detach();
    rejects(() => feed.subscribe(0, () => {}), "cursor_expired");
    rejects(() => feed.subscribe(258, () => {}), "invalid_cursor");
    rejects(() => feed.subscribe(-1, () => {}), "invalid_cursor");
    const seen: string[] = [];
    const disconnect = feed.subscribe(1, e => seen.push(e.value));
    feed.publish({ value: "258" });
    disconnect();
    feed.publish({ value: "259" });
    test.eq(seen.length, 257);
    test.eq(seen[0], "2");
    test.eq(seen.at(-1), "258");
    const observers = Array.from({ length: 8 }, () => feed.subscribe(259, () => {}));
    rejects(() => feed.subscribe(259, () => {}), "subscriber_limit");
    observers[0]();
    feed.subscribe(259, () => {});
});
