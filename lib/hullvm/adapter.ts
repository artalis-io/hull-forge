// SPDX-License-Identifier: AGPL-3.0-or-later
import { check } from "../protocol/fault.ts";
import type { DevelopmentJobs, Observation, Prepared, Terminal } from "../verification/development.ts";
import { jobBody, preflight, validateJob } from "./client.ts";
import type { Jobs, Plan } from "./client.ts";
import { canonical, count, doc, profile, sha } from "./wire.ts";
import type { Doc } from "./wire.ts";

// Trusted composition only. The operator owns the immutable input binding,
// single-use claim and independent checks. GETs never consume a launch grant.
export function guestJobs(client:Jobs, prepared:Prepared, job:Plan,
    claim:(grant:string, intent:string)=>boolean, cancelOp:string) {
    const plan:Plan = {...job, limits:{...job.limits}, exports:[...job.exports]};
    const p = {...prepared,expected:[...prepared.expected]};
    const body = jobBody(p.operation,plan);
    const {intent,...fields} = p;
    check(p.workspace === plan.input && p.recipe === sha(canonical(plan)) && p.policy === profile &&
        intent === sha(canonical({...fields,body})), "intent_mismatch");
    let attempted = false;
    let receipt:Terminal | undefined;
    function bind(op:string, key:string) {
        check(op === p.operation && key === intent, "operation_conflict");
    }
    async function admitted() {
        const d = await client.lookup(p.operation,"POST /v1/jobs",body);
        if (d.state !== "done" || d.cleaned_up) return;
        const id = validateJob(doc(d.receipt),p.operation,plan);
        check(id === d.job, "wrong_job");
        return id;
    }
    async function reconcile(op:string, key:string):Promise<Observation> {
        bind(op,key);
        if (receipt) return {kind:"terminal",receipt:JSON.parse(JSON.stringify(receipt))};
        const id = await admitted();
        if (!id) return {kind:"uncertain"};
        const r = await client.status(id,op,plan);
        // Terminal guest state alone cannot establish cleanup or check results.
        return {kind:r.terminal ? "uncertain" : "running"};
    }
    const backend:DevelopmentJobs = {
        async submit(op,key,grant) {
            bind(op,key);
            if (attempted) return reconcile(op,key);
            preflight(await client.capabilities(),p.toolchain,plan.limits);
            check(!attempted && Date.now()<p.expires && !!grant && claim(grant,intent),"approval_required");
            attempted = true;
            await client.submit(op,plan);
            return {kind:"running"};
        },
        reconcile,
        async cancel(op,key) {
            bind(op,key);
            check(attempted,"cancel_denied");
            const id = await admitted();
            check(id,"unknown_job");
            await client.cancel(id,cancelOp);
        }
    };
    // Finish is separate from the observer port. Never delete on observation.
    async function finish(removeOp:string, oracle:(status:Readonly<Doc>)=>Promise<Terminal["checks"]>) {
        check(attempted && !receipt,"no_active_claim");
        const id = await admitted();
        check(id,"unknown_job");
        const status = await client.status(id,p.operation,plan);
        check(status.terminal && status.state !== "unknown" && count(status.final_seq)>0,"unresolved");
        const output = doc(status.output);
        const truncated = count(doc(output.stdout).truncated)+count(doc(output.stderr).truncated)>0;
        const reason = status.state === "exited" ? "exit" : status.state === "cancelled" ? "cancelled" :
            status.state === "timed_out" ? "timeout" : status.state === "output_limited" ? "resource" : "launch_error";
        const exit = reason === "exit" ? count(status.exit_code,255) : -1;
        check(reason !== "exit" || (status.signal === null && status.reason === null), "invalid_exit");
        // Keep evidence for explicit reconciliation if the independent reader fails.
        const checks = await oracle(JSON.parse(JSON.stringify(status)));
        const cleanup = await client.remove(id,removeOp);
        const record = await client.lookup(p.operation,"POST /v1/jobs",body);
        check(record.cleaned_up === true && record.job === id &&
            Object.entries(cleanup).every(([k,v]) => doc(record.cleanup)[k] === v),"cleanup_mismatch");
        receipt = {operation:p.operation,intent,tree:p.tree,overlay:p.overlay,recipe:p.recipe,
            reason,exit,signal:status.signal === null ? null : String(status.signal),
            cleaned:true,truncated,checks:checks.map(c=>({...c}))};
        return cleanup;
    }
    return {backend,admitted,finish};
}
