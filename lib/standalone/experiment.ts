// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/types.ts";
import type { Request, Usage, Model, KeyLimits } from "../protocol/types.ts";
import { chatBody } from "../providers/gateway.ts";
import { bytes } from "../project/snapshot.ts";

export function profile(name: string) {
    check(/^B[0-4]$/.test(name), "invalid_experiment");
    const i = Number(name[1]);
    return { name, calls: ([8, 16, 8, 16, 32] as const)[i], output: [1536, 1536, 3072, 3072, 6144][i] };
}

// Count UTF-8 bytes of projected message objects, without retaining content in receipts.
// Whole-message recurrence, including exact tool result text independent of call ID.
export function composition(request: Request, seen: Set<string>) {
    const body = chatBody(request);
    const sizes = { system: 0, definitions: body.tools ? bytes(JSON.stringify(body.tools)) : 0, task: 0, history: 0,
        source: 0, repeatedSource: 0, tool: 0, repeatedTool: 0 };
    body.messages.forEach((m, i) => {
        const size = bytes(JSON.stringify(m));
        const text = request.messages[i].content;
        if (m.role === "system") sizes.system += size;
        else if (m.role === "tool") {
            sizes[seen.has("t" + text) ? "repeatedTool" : "tool"] += size;
            seen.add("t" + text);
        } else if (m.role === "user" && text.startsWith("Current operator task.")) sizes.task += size;
        else if (m.role === "user" && /^\{"(guidance|symbolMap|availableSkill|sourceExcerpt)":/.test(text)) {
            sizes[seen.has("s" + text) ? "repeatedSource" : "source"] += size;
            seen.add("s" + text);
        } else sizes.history += size;
    });
    return sizes;
}

// Compare consecutive projected chat messages, not tokenizer or server cache state.
// Only counts are persisted. A different tool schema or model resets the comparison.
export function prefixTracker() {
    let previous: { scope: string, messages: string[] } | undefined;
    return (request: Request) => {
        const body = chatBody(request);
        const scope = JSON.stringify([body.model, body.tools]);
        const messages = body.messages.map(m => JSON.stringify(m));
        let sharedMessages = 0, sharedMessageBytes = 0;
        if (previous?.scope === scope) {
            while (sharedMessages < messages.length && previous.messages[sharedMessages] === messages[sharedMessages]) {
                sharedMessageBytes += bytes(messages[sharedMessages++]);
            }
        }
        previous = { scope, messages };
        return { sharedMessages, sharedMessageBytes };
    };
}

// One serial campaign per private state directory. Outstanding reservations survive exit.
// The gateway catalog caps templated input at 131072. Never refund a missing report.
export function experiment(sql: Hull.DbConnection, name: string, model: string) {
    const limits = profile(name);
    sql.exec("PRAGMA synchronous=FULL");
    check(sql.query<{ synchronous: number }>("PRAGMA synchronous")[0]?.synchronous === 2, "campaign_storage");
    sql.exec("CREATE TABLE IF NOT EXISTS forge_experiment_v1 (id INTEGER PRIMARY KEY, model TEXT, ends INTEGER, tokens INTEGER, calls INTEGER)");
    sql.exec("INSERT OR IGNORE INTO forge_experiment_v1 VALUES(1,?,?,1500000,200)", [model, Date.now() + 2700000]);
    function balance() {
        const row = sql.query<{ ends: number, tokens: number, calls: number }>(
            "SELECT ends,tokens,calls FROM forge_experiment_v1 WHERE id=1 AND model=?", [model])[0];
        check(row, "campaign_model_changed");
        return row;
    }
    const seen = new Set<string>();
    const prefix = prefixTracker();
    const trace: { prefix?: ReturnType<typeof prefix>, bytes: ReturnType<typeof composition>, maxTokens: number, usage?: Usage, finish?: string }[] = [];
    return { limits, balance, trace,
        confirmLimits(selected: Model, key: KeyLimits) {
            check(selected.id === model && (selected.max_prompt_tokens ?? Infinity) <= 131072 &&
                (key.max_prompt_tokens ?? Infinity) <= 131072 && !selected.hs_serves, "campaign_catalog_changed");
        },
        reserve(request: Request) {
            const amount = 131072 + request.maxTokens;
            check(request.model === model && request.maxTokens <= limits.output, "campaign_scope");
            const entry: typeof trace[number] = { bytes: composition(request, seen), maxTokens: request.maxTokens };
            check(sql.exec(`UPDATE forge_experiment_v1 SET tokens=tokens-?,calls=calls-1
                WHERE id=1 AND model=? AND tokens>=? AND calls>0 AND ends>?`,
                [amount, model, amount, Date.now()]) === 1, "campaign_limit");
            entry.prefix = prefix(request);
            trace.push(entry);
            return {
                finish(reason: string) {
                    entry.finish = ["stop", "tool_calls", "length"].includes(reason) ? reason : "other";
                },
                settle(usage: Usage) {
                    const used = Math.max(usage.total_tokens ?? 0, usage.prompt_tokens! + usage.completion_tokens!);
                    check(!entry.usage && Number.isSafeInteger(used) && used >= 0 && used <= amount, "campaign_usage");
                    sql.exec("UPDATE forge_experiment_v1 SET tokens=tokens+? WHERE id=1", [amount - used]);
                    entry.usage = usage;
                }
            };
        }
    };
}
