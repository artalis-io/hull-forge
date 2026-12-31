// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/fault.ts";
import { canonical, count, doc, exchange, jobPath, mutation, operation, profile, protocol, Refusal, sha } from "./wire.ts";
import type { Doc, Open } from "./wire.ts";

export type Limits = { wall_ms:number, stdout_bytes:number, stderr_bytes:number };
export type Plan = { input:string, command:"test"|"build", limits:Limits, exports:string[] };
export const mandatory = Object.freeze(["wall_ms","stdout_bytes","stderr_bytes","mem_mib","vcpus","disk_mib","export_bytes"]);
const live = ["admitted","starting","running","exporting"];
export const ended = ["exited","signalled","cancelled","timed_out","output_limited","aborted","unknown"];

export function preflight(caps: Doc, image: string, limits: Limits) {
    const host = doc(caps.host);
    check(Array.isArray(caps.protocols) && caps.protocols.includes(protocol) && host.guest_vm === true &&
        ((host.backend === "vz" && host.confinement === "sandbox") ||
        (host.backend === "firecracker" && host.confinement === "jailer")), "vm_required");
    check(Array.isArray(caps.profiles), "unsupported_profile");
    const p = doc(caps.profiles.find(v => v.name === profile));
    check(p.jobs === true && /^[a-f0-9]{64}$/.test(image) && doc(p.image).sha256 === image, "unqualified_image");
    check(Array.isArray(p.programs) && p.programs.some(v => v.program === "hull" &&
        ["test","build"].every(cmd => v.argv.some((a: unknown) => canonical(a) === canonical([cmd,"."])))), "unsupported_program");
    for (const key of mandatory) {
        const rule = doc(doc(caps.limits)[key]);
        if (Object.hasOwn(limits,key) && count(limits[key as keyof Limits]) > count(rule.max))
            throw new Refusal("limit_over_ceiling");
        if (rule.enforcement !== "host") throw new Refusal("limit_not_enforceable");
    }
}
function binding(receipt: Doc, limits: Limits) {
    check(receipt.profile === profile && Array.isArray(receipt.mandatory) &&
        receipt.mandatory.length === mandatory.length && mandatory.every(k =>
            (receipt.mandatory as unknown[]).includes(k) && doc(receipt.enforcement)[k] === "host"), "enforcement_changed");
    for (const [k,v] of Object.entries(limits)) check(doc(receipt.limits)[k] === v, "limits_changed");
}
export function inputBody(op: string, path: string, limits: Limits) {
    return mutation(op,{path, profile, limits, mandatory});
}
export function jobBody(op:string, plan:Plan) {
    check(/^i-[0-9a-f]{12}$/.test(plan.input) && ["test","build"].includes(plan.command), "invalid_plan");
    return mutation(op,{profile, input:plan.input, program:"hull",argv:[plan.command,"."],env:{},
        limits:plan.limits, mandatory, on_output_limit:"stop", exports:plan.exports});
}
export function validateJob(d: Doc, op:string, plan:Plan) {
    binding(d,plan.limits);
    check(d.op === op && d.input === plan.input && d.program === "hull" &&
        canonical(d.argv) === canonical([plan.command,"."]) && canonical(d.env) === "{}" &&
        d.on_output_limit === "stop" && canonical(d.exports) === canonical(plan.exports) &&
        typeof d.job === "string", "job_binding");
    jobPath(d.job);
    return d.job;
}

export function isValidTimestamp(value: unknown): boolean {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export class Jobs {
    private open: Open;
    constructor(open: Open) { this.open = open; }
    get(path:string) { return exchange(this.open,"GET",path,200); }
    capabilities() { return this.get("/v1/jobs/capabilities"); }
    async lookup(op:string, verb:string, body:string) {
        const d = await this.get("/v1/operations/"+operation(op));
        check(d.op === op && d.verb === verb && d.request_digest === "sha256:"+sha(verb+"\n"+body) &&
            typeof d.state === "string" && ["pending","done","failed"].includes(d.state) &&
            typeof d.cleaned_up === "boolean","operation_conflict");
        return d;
    }
    async input(op:string, path:string, limits:Limits, manifest:string, observe=false) {
        const body = inputBody(op,path,limits);
        if (!observe) await exchange(this.open,"POST","/v1/inputs",200,body);
        const d = await this.lookup(op,"POST /v1/inputs",body);
        check(d.state === "done" && !d.cleaned_up,"input_unavailable");
        const r = doc(d.receipt);
        binding(r,limits);
        check(r.op === op && r.input === d.input && typeof r.input === "string" && /^i-[a-f0-9]{12}$/.test(r.input) &&
            r.manifest === "sha256:"+manifest && r.cleaned_up === false && count(r.expires_in_s)>0,"input_binding");
        return r.input;
    }
    async submit(op:string, plan:Plan) {
        const r = await exchange(this.open,"POST","/v1/jobs",202,jobBody(op,plan));
        check(r.state === "admitted" && r.cleaned_up !== true,"unavailable_job");
        return validateJob(r,op,plan);
    }
    async status(id:string, op:string, plan:Plan) {
        const r = await this.get(jobPath(id));
        check(validateJob(r,op,plan) === id && typeof r.state === "string" &&
            (r.terminal === true ? ended.includes(r.state) : r.terminal === false && live.includes(r.state)) &&
            r.cleaned_up === false, "invalid_status");
        return r;
    }
    async cancel(id:string, op:string) {
        const r = await exchange(this.open,"POST",jobPath(id)+"/cancel",202,mutation(op,{}));
        check(r.op === op && r.job === id && (r.cancel === "requested" || r.cancel === "already_terminal"),"cancel_mismatch");
    }
    async remove(id:string, op:string) {
        const r = await exchange(this.open,"DELETE",jobPath(id),200,mutation(op,{}));
        const c = doc(r.cleanup);
        check(r.job === id && r.op === op && c.vm === "reaped" && c.slot === "freed","cleanup_uncertain");
        check(isValidTimestamp(c.at) && c.reason === "deleted","cleanup_metadata");
        count(c.drives_removed); count(c.artifacts_removed); count(c.bytes_reclaimed);
        return c;
    }
}
