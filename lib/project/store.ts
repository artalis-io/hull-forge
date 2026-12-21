// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import { describe, decodeCheckpoint, encodeCheckpoint } from "./history.ts";
import type { Checkpoint, SessionStore, Page, Tree, SessionInfo } from "./checkpoints.ts";

type Branch = SessionInfo & { root: string, depth: number, version: number }
const fields = "id,parent,forkTurn,earliest,turn,pending,updated";

function validId(id: string) {
    check(typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id), "invalid_session");
}

function initialize(sql: Hull.DbConnection) {
    check(sql.backendName === "sqlite", "sqlite_required");
    sql.batch(() => {
        sql.exec(`CREATE TABLE IF NOT EXISTS forge_project_v1 (
            id TEXT PRIMARY KEY, origin TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL)`);
        sql.exec(`CREATE TABLE IF NOT EXISTS forge_branches_v1 (
            id TEXT PRIMARY KEY, origin TEXT NOT NULL, version INTEGER NOT NULL, root TEXT NOT NULL,
            parent TEXT, forkTurn INTEGER, earliest INTEGER NOT NULL, depth INTEGER NOT NULL,
            turn INTEGER NOT NULL, pending INTEGER NOT NULL, updated INTEGER NOT NULL, search TEXT NOT NULL)`);
        sql.exec(`CREATE TABLE IF NOT EXISTS forge_turns_v1 (
            id TEXT NOT NULL, turn INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(id,turn))`);
        sql.exec("CREATE INDEX IF NOT EXISTS forge_origin_v1 ON forge_branches_v1(origin,updated,id)");
        sql.exec("CREATE INDEX IF NOT EXISTS forge_root_v1 ON forge_branches_v1(root,id)");
    });
}

// Browse origin metadata without granting a cross-origin checkpoint reader.
export function projectCatalog(sql: Hull.DbConnection, hostPrefix: string) {
    initialize(sql);
    check(hostPrefix.length, "missing_origin_prefix");
    // Match the escaped prefix of the first element in the persisted [host, model] pair.
    const prefix = "[" + JSON.stringify(hostPrefix).slice(0, -1);
    function unpack(origin: string) {
        const [host, model] = JSON.parse(origin);
        check(typeof host === "string" && host.startsWith(hostPrefix) && typeof model === "string",
            "session_origin_mismatch");
        return { host, model };
    }
    return {
        lookup(id: string) {
            validId(id);
            const row = sql.query<{origin: string}>("SELECT origin FROM forge_project_v1 WHERE id=?", [id])[0];
            check(row && row.origin.startsWith(prefix), "session_not_found");
            return unpack(row.origin);
        },
        page(offset: number) {
            check(Number.isSafeInteger(offset) && offset >= 0, "invalid_offset");
            const rows = sql.query<{id:string, origin:string, turn:number|null, pending:number|null, updated:number|null}>(
                `SELECT p.id,p.origin,b.turn,b.pending,b.updated FROM forge_project_v1 p
                 LEFT JOIN forge_branches_v1 b ON p.id=b.id AND p.origin=b.origin
                 WHERE instr(p.origin,?)=1 ORDER BY b.updated DESC,p.id LIMIT 51 OFFSET ?`, [prefix, offset]);
            return { entries: rows.slice(0, 50).map(({ origin, ...row }) => ({ ...row, ...unpack(origin) })),
                more: rows.length > 50 };
        }
    };
}

// Maintain search metadata separately from the checkpoint. A legacy database has
// only its latest workspace. Older conversation events cannot reconstruct files.
export class ProjectStore implements SessionStore {
    private sql: Hull.DbConnection;
    private origin: string;
    private version = 0;
    readonly id: string;
    constructor(sql: Hull.DbConnection, id: string, host: string, model: string) {
        validId(id);
        initialize(sql);
        this.sql = sql;
        this.id = id;
        this.origin = JSON.stringify([host, model]);
    }

    private index(id: string, version: number, state: Checkpoint, parent?: Branch) {
        const { turn, pending, search } = describe(state);
        this.sql.exec(`INSERT INTO forge_branches_v1
            (id,origin,version,root,parent,forkTurn,earliest,depth,turn,pending,updated,search)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, [id, this.origin, version, parent?.root ?? id,
            parent?.id ?? null, parent ? turn : null, parent?.earliest ?? turn,
            parent ? parent.depth + 1 : 0, turn, pending, Date.now(), search]);
    }

    private migrate(id?: string) {
        const rows = this.sql.query<{ id: string }>(`SELECT id FROM forge_project_v1
            WHERE origin=? AND (? IS NULL OR id=?) AND id NOT IN (SELECT id FROM forge_branches_v1)`, [this.origin, id ?? null, id ?? null]);
        for (const { id } of rows) this.sql.batch(() => {
            const row = this.sql.query<{ payload: string, version: number }>(`SELECT payload,version
                FROM forge_project_v1 WHERE id=? AND origin=? AND id NOT IN (SELECT id FROM forge_branches_v1)`,
                [id, this.origin])[0];
            if (row) this.index(id, row.version, decodeCheckpoint(row.payload));
        });
    }

    private branch(id: string) {
        const node = this.sql.query<Branch>(`SELECT ${fields},root,depth,version FROM forge_branches_v1
            WHERE id=? AND origin=?`, [id, this.origin])[0];
        check(node, "session_not_found");
        return node;
    }

    private page(query: string, value: string, offset: number): Page {
        check(Number.isSafeInteger(offset) && offset >= 0, "invalid_offset");
        const entries = this.sql.query<SessionInfo>(`SELECT ${fields} FROM forge_branches_v1
            WHERE origin=? AND ${query} LIMIT 51 OFFSET ?`, [this.origin, value, offset]);
        return { entries: entries.slice(0, 50), more: entries.length > 50 };
    }

    search(query = "", offset = 0): Page {
        check(query.length <= 256, "query_limit");
        this.migrate();
        return this.page("instr(lower(id) || char(10) || search, ?) > 0 ORDER BY updated DESC,id", query.toLowerCase(), offset);
    }

    tree(offset = 0): Tree {
        this.migrate(this.id);
        const { root, earliest, turn } = this.branch(this.id);
        return { current: this.id, root, turns: Array.from({ length: turn - earliest + 1 }, (_, i) => earliest + i),
            branches: this.page("root=? ORDER BY depth,id", root, offset) };
    }

    ensureNew() {
        check(!this.sql.query("SELECT id FROM forge_project_v1 WHERE id=?", [this.id]).length, "session_exists");
    }

    sibling(id: string) {
        const [host, model] = JSON.parse(this.origin);
        return new ProjectStore(this.sql, id, host, model);
    }

    // Only earlier, sealed turns can come from ancestors. A fork owns its
    // starting checkpoint even if its parent is subsequently edited or compacted.
    private at(node: Branch, turn: number) {
        check(Number.isSafeInteger(turn) && turn >= node.earliest && turn <= node.turn, "turn_unavailable");
        if (turn === node.turn) {
            const row = this.sql.query<{payload: string}>(
                "SELECT payload FROM forge_project_v1 WHERE id=? AND version=? AND origin=?",
                [this.id, this.version, this.origin])[0];
            check(row, "stale_writer");
            return row.payload;
        }
        while (node.parent && node.forkTurn !== null && turn < node.forkTurn) {
            const parent = this.branch(node.parent);
            check(parent.depth < node.depth, "invalid_lineage");
            node = parent;
        }
        const row = this.sql.query<{payload: string}>(
            "SELECT payload FROM forge_turns_v1 WHERE id=? AND turn=?", [node.id, turn])[0];
        check(row, "turn_unavailable");
        return row.payload;
    }

    fork(id: string, turn?: number) {
        const child = this.sibling(id);
        this.sql.batch(() => {
            const parent = this.branch(this.id);
            check(parent.version === this.version, "stale_writer");
            check(parent.depth < 64, "branch_limit");
            const chosen = turn ?? parent.turn;
            const payload = this.at(parent, chosen);
            const state = decodeCheckpoint(payload, chosen);
            child.insert(state, encodeCheckpoint(state), parent);
        });
        child.version = 1;
        return child;
    }

    read(): Checkpoint {
        const row = this.sql.query<{ origin: string, version: number, payload: string }>(
            "SELECT origin,version,payload FROM forge_project_v1 WHERE id=?", [this.id])[0];
        check(row, "session_not_found");
        check(row.origin === this.origin, "session_origin_mismatch");
        this.migrate(this.id);
        const state = decodeCheckpoint(row.payload);
        this.version = row.version;
        return state;
    }

    private insert(state: Checkpoint, payload: string, parent?: Branch) {
        check(this.sql.insertIfAbsent("forge_project_v1", ["id"], ["id", "origin", "version", "payload"],
            [this.id, this.origin, 1, payload]) === 1, "session_exists");
        this.index(this.id, 1, state, parent);
    }

    save(state: Checkpoint) {
        const { turn, pending, search } = describe(state);
        const payload = encodeCheckpoint(state);
        this.sql.batch(() => {
            if (!this.version) return this.insert(state, payload);
            const head = this.branch(this.id);
            check(head.version === this.version, "stale_writer");
            check(turn === head.turn || turn === head.turn + 1, "invalid_history");
            if (turn > head.turn) {
                check(this.sql.exec(`INSERT INTO forge_turns_v1(id,turn,payload)
                    SELECT id,?,payload FROM forge_project_v1 WHERE id=? AND version=? AND origin=?`,
                    [head.turn, this.id, this.version, this.origin]) === 1, "stale_writer");
            }
            check(this.sql.exec(`UPDATE forge_project_v1 SET payload=?,version=version+1
                WHERE id=? AND version=? AND origin=?`, [payload, this.id, this.version, this.origin]) === 1, "stale_writer");
            check(this.sql.exec(`UPDATE forge_branches_v1 SET turn=?,pending=?,search=?,updated=?,version=version+1
                WHERE id=? AND version=? AND origin=?`, [turn, pending, search, Date.now(), this.id, this.version, this.origin])
                === 1, "stale_writer");
        });
        this.version++;
    }
}
