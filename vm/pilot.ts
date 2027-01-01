// SPDX-License-Identifier: AGPL-3.0-or-later
// Dedicated verification profile. No provider, external hosts, shell or checkout access.
import { app } from "hull:app";
import { crypto } from "hull:crypto";
import { check } from "../lib/protocol/fault.ts";
import { Stop } from "../lib/protocol/cancel.ts";
import { verifyJob } from "../lib/verification/development.ts";
import { Jobs, preflight, jobBody, mandatory } from "../lib/hullvm/client.ts";
import type { Plan } from "../lib/hullvm/client.ts";
import { guestJobs } from "../lib/hullvm/adapter.ts";
import { artifact, events, output } from "../lib/hullvm/observe.ts";
import { canonical, count, doc, exchange, mutation, profile, Refusal, sha } from "../lib/hullvm/wire.ts";
import type { Doc } from "../lib/hullvm/wire.ts";
import { mac, linux, systemRunner } from "./transport.ts";

app.manifest({
    modules:["hull/http-client@1","hull/crypto@1","hull/encoding@1"],
    http:{unixSockets:["/private/var/lib/hull-vm/run/runner.sock","/run/hull-vm/runner.sock"]}
});

const profiles = ["pass","fail","build","repro","cancel","truncate","deny","interrupt"];
// Qualified Hull-VM #72 (0002a4c / merged 2bda1b5, release run 52852374421) build-rootfs.ext4 pins.
const images: Record<string, string> = {
    mac:"1d3f036f89f194a4ab13ba33dfb010d791d773bef206a5b800fdf2770fb82393",
    "linux-x86_64":"f882d24bb35932616c67955c7fe3daac3b506c1df30bccc3e69aa6a028b95326",
    "linux-aarch64":"1d3f036f89f194a4ab13ba33dfb010d791d773bef206a5b800fdf2770fb82393"
};
const good = "600373d7a2c8284dc43a2f77f528f9331ba8df4c93ae48aaeec1444052f9fea1";
const bad = "74c34dd6cc0045794f5405722b268688cbfe7c7fd59ae5627ad7589063d34ad9";

app.main(async ctx=>{
    const [mode,root,nonce,platform,previous,expectedSha] = ctx.args;
    const validRoot = platform==="mac"
        ? /^\/private\/tmp\/forge-vm\.[a-zA-Z0-9]+$/.test(root)
        : /^\/home\/[a-zA-Z0-9_-]+\/\.cache\/forge-vm\.[a-zA-Z0-9]+$/.test(root);
    check(profiles.includes(mode) && validRoot &&
        /^[a-f0-9]{32}$/.test(nonce) && Object.hasOwn(images,platform),"explicit_fixture_required");
    if (mode==="repro") check(typeof expectedSha==="string" && /^[a-f0-9]{64}$/.test(expectedSha),"expected_sha_required");
    const open = systemRunner(platform==="mac"?mac:linux);
    const image=images[platform];
    // Drop the reply after receiving headers. The interrupted observer can
    // recover only through GETs. No transport retry or second admission.
    let submissions=0, interrupted=false;
    const client = new Jobs(async(method,route,body,max)=>{
        const submit=method==="POST" && route==="/v1/jobs";
        if (submit) check(++submissions===1,"second_submission");
        const stream=await open(method,route,body,max);
        if (mode==="interrupt" && submit && stream.status===202) {
            stream.close();
            interrupted=true;
            throw Error("synthetic_disconnect");
        }
        return stream;
    });
    const log = (result:Doc) => {ctx.stdout.write(JSON.stringify({mode,...result})+"\n");ctx.stdout.flush();};
    const path = root+(mode==="fail"?"/fail":"/pass");
    const tree = sha(canonical({files:{
        "app.ts":{exec:false,sha256:"a304636e2e33ba979cb8b07a834ebecf5264ffe19e525fc9b43b213224029c0e",size:198},
        "tests/test_sum.ts":{exec:false,sha256:mode==="fail"?bad:good,size:138}
    }}));
    const op=nonce+"-job";
    const cap=mode==="truncate"?8:65536;
    const limits={wall_ms:120000,stdout_bytes:cap,stderr_bytes:cap,
        mem_mib:2048,vcpus:2,disk_mib:1024,export_bytes:67108864};
    const capabilities=await client.capabilities();
    check(doc(capabilities.host).backend===(platform==="mac"?"vz":"firecracker"),"wrong_backend");
    preflight(capabilities,image,limits);
    const start=Date.now();
    const stageOp=(previous || nonce)+(mode==="truncate"?"-tiny":mode==="fail"?"-fail":"-pass");
    log({op,stageOp,tree,image,host:capabilities.host});
    async function denied(method:string, route:string, reason:string, body?:string) {
        try { await exchange(open,method,route,method==="POST" && route==="/v1/jobs"?202:200,body); }
        catch(e){ if (e instanceof Refusal && e.message===reason) { log({refused:reason});return; } throw e; }
        throw Error("unexpected_admission");
    }
    if (mode==="deny") {
        const fields={path,profile,limits,mandatory};
        await denied("POST","/v1/inputs","bad_field",mutation(nonce+"-invalid",{...fields,path:"relative"}));
        await denied("POST","/v1/inputs","limit_not_enforceable",mutation(nonce+"-unsupported",{...fields,mandatory:["guest_pids"]}));
        await denied("POST","/v1/inputs","limit_over_ceiling",mutation(nonce+"-excess",{...fields,limits:{wall_ms:3600001}}));
        await denied("POST","/v1/jobs","bad_program",mutation(nonce+"-program",{profile,input:"i-000000000000",program:"unavailable",
            argv:["test","."],env:{},limits,mandatory,on_output_limit:"stop",exports:[]}));
        return 0;
    }
    const input=await client.input(stageOp,path,limits,tree,!!previous);
    const plan:Plan={input,limits,command:mode==="build" || mode==="repro" || mode==="cancel"?"build":"test",
        exports:mode==="build" || mode==="repro"?["app","missing.txt"]:[]};
    const fields={operation:op,workspace:input,tree,overlay:sha("empty"),recipe:sha(canonical(plan)),
        policy:profile,toolchain:image,expires:start+120000,expected:["fixture"]};
    const intent=sha(canonical({...fields,body:jobBody(op,plan)}));
    const prepared={...fields,intent};
    // The operator starts a single trusted fixture process with a fresh operation.
    // No application-provided job, check, grant or source path is accepted.
    let used=false;
    const grant=crypto.randomToken(32);
    const adapter=guestJobs(client,prepared,plan,(g,key)=>{
        if(used || g!==grant || key!==intent) return false;
        used=true;
        return true;
    },nonce+"-cancel");
    log({input,intent,stageMs:Date.now()-start});
    const result=await verifyJob(adapter.backend,prepared,()=>fields,new Stop(),{kind:"start",grant});
    const id=await adapter.admitted();
    check(id && (mode==="interrupt" ? interrupted && result.outcome==="uncertain" :
        result.outcome==="running"),"unknown_admission");
    if(interrupted){
        const lost=await open("GET","/v1/jobs/"+id+"/events?after=0&wait_ms=1000",undefined,1048576);
        lost.close();
        check(lost.status===200,"interruption_failed");
    }
    log({id,admission:result.outcome,submissions,interrupted});
    let cursor={after:0,stdout:0,stderr:0}, cancelled=false, observed=false;
    let end:Doc|undefined;
    while (!end && Date.now()-start<600000) {
        const page=await events(client,id,cursor,mode==="cancel"?1000:15000);
        cursor=page.next;
        if(!observed){
            const reopened=new Jobs(open);
            const recovered=await reopened.lookup(op,"POST /v1/jobs",jobBody(op,plan));
            check(recovered.job===id && recovered.cleaned_up===false,"reconcile_failed");
            observed=true;
        }
        if(mode==="cancel" && !cancelled && page.state==="running"){
            await adapter.backend.cancel(op,intent);
            cancelled=true;
        }
        end=page.end;
    }
    check(end,"observation_timeout");
    const last=end;
    let correct=false;
    const cleanup=await adapter.finish(nonce+"-delete",async status=>{
        check(status.final_seq===cursor.after && status.state===last.outcome &&
            status.exit_code===last.exit_code && status.signal===last.signal && status.recovered===last.recovered &&
            status.reason===last.reason,"end_mismatch");
        const stdout=await output(client,id,"stdout",status);
        const stderr=await output(client,id,"stderr",status);
        check(cursor.stdout===stdout.length && cursor.stderr===stderr.length,"stream_mismatch");
        const tr=doc(last.truncated);
        for (const key of ["stdout","stderr"]) check(tr[key]===doc(doc(status.output)[key]).truncated,"truncation_mismatch");
        log({state:status.state,exit:status.exit_code,reason:status.reason,elapsedMs:status.elapsed_ms,cursor,truncated:tr,
            passed:stdout.includes("1/1 tests passed"),failed:stdout.includes("0/1 tests passed")});
        if(mode==="build" || mode==="repro"){
            check(Array.isArray(status.artifacts) && status.artifacts.length===2 &&
                status.artifacts[1].name==="missing.txt" && status.artifacts[1].state==="missing","missing_control");
            const at=Date.now();
            const file=await artifact(open,id,"app",doc(status.artifacts[0]));
            const reproducible=mode==="repro"?file.sha256===expectedSha:undefined;
            log({file,retrievalMs:Date.now()-at,missing:true,...(reproducible===undefined?{}:{reproducible})});
            correct=count(file.bytes)>0 && status.exit_code===0 && (mode==="build" || file.sha256===expectedSha);
        }else if(mode==="pass" || mode==="interrupt") correct=stdout.includes("1/1 tests passed") && status.exit_code===0;
        else if(mode==="fail") correct=stdout.includes("0/1 tests passed") && status.exit_code===1;
        else if(mode==="cancel") correct=cancelled && status.state==="cancelled";
        else correct=status.state==="output_limited" && count(tr.stdout)+count(tr.stderr)>0;
        return [{id:"fixture",passed:correct && ["pass","build","repro","interrupt"].includes(mode)}];
    });
    const final=await verifyJob(adapter.backend,prepared,()=>fields,new Stop(),{kind:"observe"});
    const record=await client.lookup(op,"POST /v1/jobs",jobBody(op,plan));
    check(record.cleaned_up===true && Object.entries(cleanup).every(([k,v])=>doc(record.cleanup)[k]===v),"cleanup_record_mismatch");
    if(mode==="pass"){
        await denied("GET","/v1/jobs/"+id+"/events?after=0&wait_ms=0","cursor_expired");
        await denied("POST","/v1/jobs","op_conflict",jobBody(op,{...plan,command:"build"}));
        const replayed=await exchange(open,"POST","/v1/jobs",202,jobBody(op,plan));
        check(replayed.job===id && replayed.cleaned_up===true,"replay_mismatch");
        log({replayed:replayed.job,cleaned_up:replayed.cleaned_up});
    }else if(mode==="build" || mode==="repro"){
        await denied("GET","/v1/jobs/"+id+"/artifacts/app","artifact_removed");
        await denied("GET","/v1/jobs/"+id+"/events?after=0&wait_ms=0","cursor_expired");
    }
    log({cleanup,outcome:final.outcome,totalMs:Date.now()-start});
    check(correct && final.outcome===(mode==="fail"?"rejected":mode==="cancel"?"cancelled":
        mode==="truncate"?"inconclusive":"accepted"),"oracle_failed");
    return 0;
});
