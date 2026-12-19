// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Fact, SessionEvent } from "../protocol/types.ts";
import type { Journal } from "./journal.ts";
import { recover } from "./recovery.ts";

type Head = { id: string, parent: string | null, base: number, seq: number, size: number,
    covered: number, summary: string | null };
const maxEvents = 32768, maxSize = 4 * 1024 * 1024;

export function initialize(sql: Hull.DbConnection) {
    check(sql.backendName === "sqlite", "sqlite_required");
    sql.batch(() => {
        sql.exec(`CREATE TABLE IF NOT EXISTS forge_heads_v1 (
            id TEXT PRIMARY KEY, parent TEXT, base INTEGER NOT NULL, seq INTEGER NOT NULL,
            size INTEGER NOT NULL, covered INTEGER NOT NULL, summary TEXT)`);
        sql.exec(`CREATE TABLE IF NOT EXISTS forge_events_v1 (
            branch TEXT NOT NULL, seq INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(branch,seq))`);
    });
}

function head(sql: Hull.DbConnection, id: string) {
    const row = sql.query<Head>("SELECT * FROM forge_heads_v1 WHERE id=?", [id])[0];
    check(row, "session_not_found");
    return row;
}

// Parent prefixes are immutable. Never follow a moving parent head.
function load(sql: Hull.DbConnection, h: Head, end = h.seq, depth = 0): SessionEvent[] {
    check(depth < 16 && h.base >= 0 && h.base <= h.seq && end >= 0 && end <= h.seq && end <= maxEvents, "invalid_branch");
    if (h.parent && end < h.base) return load(sql, head(sql, h.parent), end, depth + 1);
    const events = h.parent ? load(sql, head(sql, h.parent), h.base, depth + 1) : [];
    check(events.length === h.base, "invalid_base");
    for (const row of sql.query<{ payload: string, seq: number }>(
        "SELECT seq,payload FROM forge_events_v1 WHERE branch=? AND seq<=? ORDER BY seq", [h.id, end])) {
        const e: SessionEvent = JSON.parse(row.payload);
        check(e.sessionId === h.id && e.sequence === row.seq && row.seq === events.length + 1, "invalid_sequence");
        events.push(e);
    }
    check(events.length === end, "missing_events");
    return events;
}

export type Summary = { throughTurn: number, text: string };

export class SqliteJournal implements Journal {
    readonly sessionId: string;
    private sql: Hull.DbConnection;
    private cursor: Head;
    private now: () => number;
    constructor(sql: Hull.DbConnection, id: string, now: () => number) {
        this.sql = sql;
        this.sessionId = id;
        this.cursor = head(sql, id);
        this.now = now;
    }

    static create(sql: Hull.DbConnection, id: string, now: () => number) {
        initialize(sql);
        check(/^[A-Za-z0-9_-]{1,80}$/.test(id), "invalid_session");
        sql.exec("INSERT INTO forge_heads_v1(id,base,seq,size,covered) VALUES(?,0,0,0,0)", [id]);
        return new SqliteJournal(sql, id, now);
    }

    history() { return load(this.sql, this.cursor); }

    // Only operator-provided summaries of complete turns, on a fresh child.
    // The full ledger still supplies all previous call IDs and turn numbers.
    get summary() {
        const { covered, summary } = this.cursor;
        return summary === null ? undefined : { covered, text: summary };
    }

    fork(id: string, throughTurn: number, compact?: Summary) {
        check(/^[A-Za-z0-9_-]{1,80}$/.test(id), "invalid_session");
        const events = this.history();
        const boundary = (turn: number) => {
            const event = events.find(e => e.turn === turn && e.type === "state" && e.state === "completed");
            check(event, "incomplete_turn");
            return event.sequence;
        };
        const base = boundary(throughTurn);
        const prefix = events.slice(0, base);
        check(recover(prefix).completed, "incomplete_turn");
        const covered = compact ? boundary(compact.throughTurn) : this.cursor.covered;
        check(covered <= base && covered >= this.cursor.covered &&
            (!compact || (compact.text.trim() && compact.text.length <= 4096)), "invalid_summary");
        const size = prefix.reduce((n, e) => n + JSON.stringify(e).length, 0);
        this.sql.batch(() => {
            this.sql.exec(`INSERT INTO forge_heads_v1(id,parent,base,seq,size,covered,summary)
                VALUES(?,?,?,?,?,?,?)`, [id, this.sessionId, base, base, size, covered, compact?.text ?? this.cursor.summary]);
            load(this.sql, head(this.sql, id));
        });
        return new SqliteJournal(this.sql, id, this.now);
    }

    append(turn: number, attempt: number, fact: Fact) {
        const h = this.cursor;
        const sequence = h.seq + 1;
        const payload = JSON.stringify({ ...fact, version: 1, sessionId: h.id, turn, attempt, sequence, at: this.now() });
        const size = h.size + payload.length;
        check(sequence <= maxEvents && size <= maxSize, "journal_full");
        this.sql.batch(() => {
            check(this.sql.exec("UPDATE forge_heads_v1 SET seq=?,size=? WHERE id=? AND seq=?",
                [sequence, size, h.id, h.seq]) === 1, "stale_writer");
            this.sql.exec("INSERT INTO forge_events_v1(branch,seq,payload) VALUES(?,?,?)", [h.id, sequence, payload]);
        });
        h.seq = sequence;
        h.size = size;
    }
}
