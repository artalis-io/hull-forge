// SPDX-License-Identifier: AGPL-3.0-or-later
import { Composer } from "../lib/project/composer.ts";
import { Completion } from "../lib/project/completion.ts";
import { Changes } from "../lib/project/changes.ts";
import { Snapshot } from "../lib/project/snapshot.ts";
import { newTask } from "../lib/project/task.ts";
import { reconcile } from "../lib/project/reconcile.ts";
import { paint } from "../lib/project/banner.ts";

test("completion respects session phases, explicit submission and history", () => {
    const input = new Composer(), menu = new Completion();
    menu.setSource({ commands: ["help", "status", "session", "sessions", "approve"], paths: [], pending: () => [] });
    test.ok(menu.key("tab", input, "initial"));
    test.eq(input.text, "");
    test.eq(menu.visible("initial", 5).length, 3);
    menu.key("down", input, "initial");
    menu.key("tab", input, "initial");
    test.ok(input.text.startsWith("Explain"));
    input.remember();
    input.insert("/s");
    menu.refresh(input, "idle");
    test.eq(menu.visible("idle", 2).length, 2);
    menu.key("up", input, "idle");
    test.eq(menu.visible("idle", 2)[1].value, "/sessions");
    test.ok(!menu.key("enter", input, "idle"));
    test.eq(input.text, "/s");
    menu.key("tab", input, "idle");
    test.eq(input.text, "/sessions");
    input.reset();
    input.insert("/");
    menu.refresh(input, "active");
    test.eq(menu.visible("active", 5).length, 1);
    test.eq(menu.visible("active", 5)[0].value, "/follow ");
    test.eq(menu.visible("idle", 5).length, 0);
    menu.refresh(input, "idle");
    test.ok(menu.key("escape", input, "idle"));
    test.eq(input.text, "/");
    test.ok(!menu.key("up", input, "idle"));
    input.key("up");
    test.ok(input.text.startsWith("Explain"));
});

test("completion scopes paths to the requested command and ignores mid-line edits", () => {
    const input = new Composer(), menu = new Completion();
    let pending = ["lib/edited file.ts"];
    menu.setSource({ commands: ["approve", "diff", "dependencies", "verify"], paths: ["lib/one.ts"], pending: () => pending });
    function suggest(text: string) {
        input.reset();
        input.insert(text);
        menu.refresh(input, "idle");
        return menu.visible("idle", 5).map(i => i.value);
    }
    test.eq(suggest("/approve l").join(), "/approve lib/edited file.ts");
    menu.key("tab", input, "idle");
    test.eq(input.text, "/approve lib/edited file.ts");
    pending = [];
    test.eq(suggest("/diff ").length, 0);
    test.eq(suggest("/dep").join(), "/dependencies ");
    menu.key("tab", input, "idle");
    test.eq(menu.visible("idle", 5)[0].value, "/dependencies lib/one.ts");
    test.eq(suggest("/verify re").join(), "/verify repair ");
    test.eq(suggest("/reject ").length, 0);
    test.eq(suggest("please /diff").length, 0);
    suggest("/diff");
    input.key("left");
    menu.key("tab", input, "idle");
    test.eq(input.text, "/diff");
    test.eq(menu.visible("idle", 5).length, 0);
});

test("selection survives viewport changes and is invalidated on interrupted steering", () => {
    const input = new Composer(), menu = new Completion();
    menu.key("tab", input, "initial");
    menu.key("down", input, "initial");
    const second = menu.visible("initial", 5)[1];
    test.eq(menu.visible("initial", 1)[0].value, second.value);
    test.ok(menu.visible("initial", 3)[1].selected);
    menu.key("tab", input, "initial");
    test.eq(input.text, second.value);
    input.reset();
    input.insert("/fo");
    menu.refresh(input, "active");
    test.eq(menu.visible("active", 3)[0].value, "/follow ");
    test.eq(menu.key("ctrl+c", input, "active"), false);
    test.eq(menu.visible("idle", 3).length, 0);
    test.eq(input.text, "/fo");
});

test("suggestions leave review authority untouched and reflect decisions and reconciliation", () => {
    const input = new Composer(), menu = new Completion();
    const paths = ["a/árvíz 絵.ts", "b.ts", "c.ts"];
    const files = paths.map(path => ({ path, content: "base" }));
    const base = new Snapshot(files), work = base.copy();
    const changes = new Changes(base, work);
    const before = changes.begin();
    for (const path of paths) work.put(path, "pending", 1);
    changes.complete(before);
    const bind = (state: Changes) => menu.setSource({ commands: ["diff", "approve", "reject"], paths,
        pending: () => state.preview().patch.map(f => f.path) });
    function list() {
        input.reset();
        input.insert("/approve ");
        menu.refresh(input, "idle");
        return menu.visible("idle", 5).map(x => x.value);
    }
    bind(changes);
    const frozen = JSON.stringify(changes.serialize());
    test.eq(list().length, 3);
    menu.key("tab", input, "idle");
    test.eq(input.text, "/approve " + paths[0]);
    test.eq(JSON.stringify(changes.serialize()), frozen);
    test.eq(changes.decide(paths[0], "approve", paths).status, "unreviewed");
    changes.inspect();
    test.eq(changes.decide(paths[0], "approve", paths).status, "approved");
    test.eq(list().join(), "/approve b.ts,/approve c.ts");
    changes.inspect();
    test.eq(changes.decide(paths[1], "reject", paths).status, "rejected");
    test.eq(list().join(), "/approve c.ts");
    const parent = { ...changes.serialize(), input: { files, task: newTask("a".repeat(64), "review") },
        target: "fixture", events: [], notice: "" };
    const current = files.map(f => f.path === "c.ts" ? { ...f, content: "pending" } : f);
    const plan = reconcile(parent, "previous", current, "b".repeat(64));
    const saved = plan.accept(plan.preview.digest, paths, undefined, "resume");
    const next = new Changes(new Snapshot(current), Snapshot.load(saved.working), saved);
    bind(next);
    test.eq(menu.visible("idle", 3).length, 0);
    test.eq(list().join(), "/approve " + paths[0]);
    test.eq(next.approve(paths).status, "unreviewed");
});

test("terminal controls in path suggestions stay escaped in both menu and draft", () => {
    const input = new Composer(), menu = new Completion();
    const path = "dir/a\u009b2J\u202e.ts";
    menu.setSource({ commands: ["impact"], paths: [path], pending: () => [] });
    input.insert("/impact ");
    menu.refresh(input, "idle");
    const item = menu.visible("idle", 1)[0];
    menu.key("tab", input, "idle");
    for (const text of [item.value, input.text])
        test.eq(paint([{ text }], 80, "mono"), "/impact dir/a\\u009b2J\\u202e.ts");
});
