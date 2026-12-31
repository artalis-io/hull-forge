// SPDX-License-Identifier: AGPL-3.0-or-later
import { encoding } from "hull:encoding";
import { check } from "../protocol/fault.ts";
import { count, doc, exchange, jobPath } from "./wire.ts";
import type { Doc, Open } from "./wire.ts";
import { ended } from "./client.ts";
import type { Jobs } from "./client.ts";

function decode(value: unknown) {
    check(typeof value === "string", "invalid_data");
    const bytes = encoding.base64.decode(value);
    check(bytes !== null, "invalid_data");
    return bytes;
}
export async function output(client:Jobs, job:string, stream:"stdout"|"stderr", status:Doc) {
    const meta = doc(doc(status.output)[stream]);
    const length = count(meta.bytes,1048576);
    let bytes = "";
    for (;;) {
        const d = await client.get(jobPath(job)+"/output/"+stream+"?offset="+bytes.length+"&max=65536");
        const data = decode(d.data);
        check(d.job === job && d.stream === stream && d.offset === bytes.length && d.complete === true &&
            d.bytes === length && d.state === status.state && d.truncated === count(meta.truncated) &&
            data.length <= 65536 && d.next === bytes.length+data.length && d.next <= length &&
            (data.length || d.next === length), "output_gap");
        bytes += data;
        if (bytes.length === length) break;
    }
    return bytes;
}

export type Cursor = { after:number, stdout:number, stderr:number };
export async function events(client:Jobs, job:string, cursor:Cursor, wait=1000) {
    const page = await client.get(jobPath(job)+"/events?after="+count(cursor.after)+"&wait_ms="+count(wait,30000));
    check(page.job === job && Array.isArray(page.events) && page.events.length <= 512 &&
        typeof page.more === "boolean" && (!page.more || page.events.length > 0),"invalid_page");
    const next = {...cursor};
    let end:Doc | undefined, total = 0;
    for (const raw of page.events) {
        const e = doc(raw);
        check(!end && e.seq === ++next.after, "event_gap");
        count(e.t_ms);
        if (e.type === "output") {
            check(e.fd === 1 || e.fd === 2,"bad_stream");
            const key = e.fd === 1 ? "stdout" : "stderr";
            const size = decode(e.data).length;
            total += size;
            check(size > 0 && size <= 65536 && total <= 262144 && e.offset === next[key],"event_offset");
            next[key] = count(next[key]+size,1048576);
        } else if (e.type === "end") {
            check(e.final_seq === e.seq && e.seq === page.final_seq && !page.more &&
                typeof e.outcome === "string" && ended.includes(e.outcome) && page.state === e.outcome &&
                typeof e.recovered === "boolean" && (e.reason === null || typeof e.reason === "string") &&
                (e.signal === null || count(e.signal)>0) && (e.exit_code === null || count(e.exit_code,255)>=0), "invalid_end");
            count(doc(e.truncated).stdout); count(doc(e.truncated).stderr);
            end = e;
        } else check(e.type === "state" && typeof e.state === "string","invalid_event");
    }
    check(page.next === next.after && (page.final_seq === null || (page.more ?
        count(page.final_seq)>next.after : page.final_seq === next.after && (!!end || !page.events.length))),"cursor_mismatch");
    return {next,end,state:page.state};
}

// Verify without writing or executing guest artifacts. The caller must supply
// the declared export name separately from the untrusted guest response.
export async function artifact(open:Open, job:string, name:string, entry:Doc) {
    check(entry.name === name && name.split("/").every(x => x && x !== "." && x !== "..") &&
        !/[\\\x00-\x1f]/.test(name),"invalid_export");
    check(entry.state === "exported" && typeof entry.sha256 === "string" && /^[a-f0-9]{64}$/.test(entry.sha256),"not_exported");
    return exchange(open,"GET",jobPath(job)+"/artifacts/"+encodeURIComponent(name),200,undefined,
        {bytes:count(entry.bytes,67108864),sha256:entry.sha256});
}
