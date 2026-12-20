// SPDX-License-Identifier: AGPL-3.0-or-later
import { decide } from "../lib/inference/admission.ts";
import { decode, reference, reply } from "../lib/inference/wire.ts";
import { mediated } from "../lib/egress/transport.ts";
import { digest } from "../lib/disclosure/policy.ts";
import { lookup } from "./ledger.ts";
import type { Peer, Target } from "./registry.ts";

// The platform supplies both peers' authenticated channel binding, never request metadata.
export type Channel = { currentPeer(): Peer | undefined }
export type CredentialStore = { resolve(target: Target): string | undefined }
type Sink = Parameters<typeof mediated>[4];

function samePeer(a: Peer, b?: Peer) {
    return b && a.account === b.account && a.application === b.application &&
        a.instance === b.instance && a.capability === b.capability;
}

// Construct once per authenticated channel. The only caller-controlled input is the bounded frame.
export function bind(sql: Hull.DbConnection, channel: Channel, keys: CredentialStore, recorder?: Sink) {
    const peer = channel.currentPeer();
    if (!peer || ![peer.account, peer.application, peer.instance, peer.capability].every(reference))
        throw new Error("identity_required");
    const owner = Object.freeze({ ...peer });
    return async (frame: Uint8Array): Promise<string | undefined> => {
        if (!(frame instanceof Uint8Array) || frame.byteLength > 128 || frame.some(b => b > 127)) return;
        const raw = String.fromCharCode(...frame);
        const intent = decode(raw);
        if (!intent) return;
        const deny = reply(intent, "denied");
        try {
            if (intent.grant !== owner.capability || !samePeer(owner, channel.currentPeer())) return deny;
            const entry = lookup(sql, owner, intent.operation);
            if (!entry) return deny;
            const { grant, state, evidence, target, reserve } = entry;
            const decision = decide(grant, state, owner.instance, Date.now(), raw, evidence);
            if (!decision.proposal) return reply(intent, decision.outcome);

            const { host, model } = target;
            const { content, maxTokens } = decision.proposal;
            const body = JSON.stringify({ model, messages: [{ role: "user", content }],
                max_tokens: maxTokens, stream: true, stream_options: { include_usage: true } });
            const key = keys.resolve(Object.freeze(target));
            if (!key || !samePeer(owner, channel.currentPeer())) return deny;
            const open = mediated(host, key, [{ revision: 1, host, model, scope: "status-only",
                approvedBody: body, fingerprint: digest(body) }], ticket => {
                const record = reserve(ticket);
                return {
                    attempt() {
                        if (!samePeer(owner, channel.currentPeer())) throw new Error("channel_closed");
                        record.attempt();
                    },
                    confirm: record.confirm
                };
            }, recorder);
            try {
                const response = await open("POST", "https://" + host + "/v1/chat/completions", { body }, model);
                response.close();
            } catch {
                // A failed call can have crossed admission. Reconcile from durable facts below.
            }
            const result = lookup(sql, owner, intent.operation);
            if (!result || !samePeer(owner, channel.currentPeer())) return;
            return result.state.outcome === "unused" ? deny : reply(intent, result.state.outcome);
        } catch { return; } // Missing storage or ambiguous state is unknown, never an invitation to retry.
    };
}
