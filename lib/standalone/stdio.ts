// SPDX-License-Identifier: AGPL-3.0-or-later
import { check, Fault, record } from "../protocol/types.ts";
import { promptCharacters } from "../protocol/limits.ts";
import { inspections } from "../project/input.ts";
import { openSession } from "../project/session.ts";
import type { Session, SessionRequest, SessionResult } from "../project/session.ts";
import { newTask } from "../project/task.ts";
import { bytes } from "../project/snapshot.ts";

type Client = {
    baseline: string
    read(): string | null
    send(frame: unknown): void
    patch(approved: SessionResult["result"]): string
};

function parse(line: string): unknown {
    check(bytes(line) <= 65536, "frame_too_large");
    try { return JSON.parse(line); } catch { throw new Fault("invalid_json"); }
}

// Only startup configuration supplies authority. Frames describe operator actions.
export async function serveEditor(request: SessionRequest, client: Client) {
    let api: Session | undefined;
    let reviewed: string | undefined;
    let last = 0;
    const { baseline, send } = client;
    const options = { ...request.options, continuation: undefined, tasks: true };
    if (request.resume) {
        api = openSession({ ...request, options });
        await api.begin();
    }
    function status() {
        if (!api) return { started: false };
        const { taskOutcome, pending, suspended, error, result, progress } = api.result();
        return { started: true, taskOutcome, pending, suspended, error, progress,
            turnsLeft: api.turns.turnsLeft, approvedDigest: result.digest };
    }
    send({ v: 1, event: "ready", session: request.store?.id, baseline, model: request.model,
        writable: request.writable, ...status() });
    while (!api?.closed && !request.stop.cancelled) {
        const line = client.read();
        if (line === null) break;
        let id: number | null = null;
        let fatal = false;
        let close = false;
        let result: unknown;
        try {
            const frame = parse(line);
            check(record(frame) && frame.v === 1 && typeof frame.id === "number"
                && Number.isSafeInteger(frame.id) && frame.id > 0, "invalid_frame");
            id = frame.id;
            check(id > last, "stale_id");
            last = id;
            const { method, params = {} } = frame;
            check(typeof method === "string" && record(params) &&
                Object.keys(frame).every(k => ["v", "id", "method", "params"].includes(k)), "invalid_frame");
            function fields(...names: string[]) {
                check(record(params) && Object.keys(params).length === names.length &&
                    names.every(k => typeof params[k] === "string" && params[k].trim()), "invalid_params");
                return names.map(k => params[k] as string);
            }
            if (method === "turn") {
                const [prompt] = fields("prompt");
                check(prompt.length <= promptCharacters, "prompt_too_long");
                check(!/^\/verify(?:\s|$)/.test(prompt.trim()), "verification_requires_idle_session");
                reviewed = undefined;
                const expanded = api ? api.workspace.expand(prompt) : prompt;
                fatal = true;
                if (!api) {
                    const input = { ...request.input, prompt, task: newTask(baseline, prompt) };
                    api = openSession({ ...request, options, input });
                    await api.begin();
                } else await api.turns.submit(expanded);
                result = { ...status(), answer: api.result().answer };
            } else if (method === "status" || method === "close") {
                fields();
                close = method === "close";
                result = status();
            } else {
                check(api, "turn_required");
                switch (method) {
                case "inspect": {
                    const [kind, value] = fields("kind", "value");
                    const query = inspections.find(name => name === kind);
                    check(query, "invalid_query");
                    result = api.workspace.inspect(query, value);
                    break;
                }
                case "review": {
                    fields();
                    const diff = api.changes.review();
                    reviewed = diff.digest;
                    result = diff;
                    break;
                }
                case "approve": {
                    const [digest] = fields("digest");
                    check(reviewed === digest, "review_required");
                    reviewed = undefined;
                    result = api.changes.approve();
                    break;
                }
                case "undo":
                case "reject":
                    fields();
                    reviewed = undefined;
                    result = { remainingFiles: api.changes.rollback(method) ?? 0 };
                    break;
                case "export": {
                    fields();
                    const approved = api.changes.approvedPatch();
                    result = { digest: approved.digest, patch: client.patch(approved) };
                    break;
                }
                case "task": fields(); result = api.tasks.read(); break;
                case "unblock": fields(); api.tasks.update("unblock", ""); result = api.tasks.read(); break;
                case "update": {
                    const [field, value] = fields("field", "value");
                    api.tasks.update(field, value);
                    result = api.tasks.read();
                    break;
                }
                case "compact": fields(); fatal = true; result = { compacted: await api.turns.compact() }; break;
                case "verification": fields(); result = api.checks.read(); break;
                case "requestCheck": api.checks.verify({ kind: "request", recipe: fields("recipe")[0] }); result = api.checks.read(); break;
                case "reportCheck": api.checks.verify({ kind: "report", json: fields("json")[0] }); result = api.checks.read(); break;
                case "repair": {
                    const attempt = api.checks.repair(fields("operation")[0]);
                    reviewed = undefined;
                    fatal = true;
                    await attempt;
                    result = { ...status(), answer: api.result().answer };
                    break;
                }
                default: throw new Fault("unknown_method");
                }
            }
        } catch (e) {
            if (fatal || api?.closed || !(e instanceof Fault)) throw e;
            send({ v: 1, id, error: e.message });
            continue;
        }
        send({ v: 1, id, result });
        if (close) break;
    }
    return api?.result();
}
