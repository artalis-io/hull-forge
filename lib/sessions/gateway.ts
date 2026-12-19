// SPDX-License-Identifier: AGPL-3.0-or-later
import { db } from "hull:db";
import { time } from "hull:time";
import { live } from "../live.ts";
import type { Open } from "../providers/herding.ts";
import { check } from "../protocol/types.ts";
import { SqliteJournal } from "./sqlite.ts";

// The gateway key is never passed to the journal. This profile always requires
// an explicit session command and one destination for the entire conversation.
export async function savedConversation(ctx: Hull.MainContext, open?: Open) {
    const [command, id] = ctx.args;
    if ((command !== "new" && command !== "resume") || !id || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) {
        ctx.stderr.write("usage: forge-hs-session --hull-d FILE new|resume ID --turn MODEL TEXT\n");
        return 2;
    }
    return live(ctx, (host, models, notify) => {
        check(models.every(model => model === models[0]), "session_origin_mismatch");
        check(/^[\w./:@-]{1,160}$/.test(models[0]), "invalid_model");
        const origin = JSON.stringify(["hs", host, models[0]]);
        const sql = db.default();
        const now = () => time.nowMs();
        const journal = command === "new"
            ? SqliteJournal.create(sql, id, now, origin)
            : new SqliteJournal(sql, id, now);
        check(journal.origin === origin, "session_origin_mismatch");
        journal.observe(notify);
        return journal;
    }, open);
}
