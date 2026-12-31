// SPDX-License-Identifier: AGPL-3.0-or-later
import { encoding } from "hull:encoding";
import { crypto } from "hull:crypto";
import { canonical, mutation, protocol, profile, sha } from "../lib/hullvm/wire.ts";
import type { Open, Stream } from "../lib/hullvm/wire.ts";
import { Jobs, preflight, jobBody, mandatory, isValidTimestamp } from "../lib/hullvm/client.ts";
import { events, output, artifact } from "../lib/hullvm/observe.ts";
import { guestJobs } from "../lib/hullvm/adapter.ts";

const id="j-0123456789ab", op="forge-fixture-0001", image="b".repeat(64);
const limits={wall_ms:1000,stdout_bytes:256,stderr_bytes:256};
const enforcement=Object.fromEntries(mandatory.map(k=>[k,"host"]));
const caps={ok:true,protocols:[protocol],host:{guest_vm:true,backend:"vz",confinement:"sandbox"},
    profiles:[{name:profile,jobs:true,image:{sha256:image},programs:[{program:"hull",argv:[["test","."],["build","."]]}]}],
    limits:Object.fromEntries(mandatory.map(k=>[k,{max:2000,enforcement:"host"}]))};

function stream(value:unknown, status=200):Stream {
    const body=encoding.bytes.toU8(encoding.utf8.encode(JSON.stringify(value)));
    let sent=false;
    return {status,headers:{"content-type":"application/json","content-length":String(body.length),"hull-vm-protocol":protocol},
        async read(){if(sent) return null; sent=true; return body.slice().buffer;},close(){}};
}
async function refuses(run:()=>unknown, reason:string) {
    try { await run(); } catch(e) { test.eq((e as Error).message,reason); return; }
    throw Error("expected "+reason);
}

test("cleanup timestamps require finite positive numbers",()=>{
    test.ok(isValidTimestamp(1));
    test.ok(isValidTimestamp(0.5));
    for(const value of [0,-1,NaN,Infinity,"1",null]) test.ok(!isValidTimestamp(value));
});
test("VM framing refuses partial replies, wrong protocol, invalid shape and excessive requests", async()=>{
    for(const [key,value,reason] of [["content-length","500","short_response"],["content-length","1","bad_length"],
        ["hull-vm-protocol","other/1","wrong_protocol"],["content-length","1048577","bad_count"]]){
        const r=stream({ok:true});
        let closed=false;
        r.close=()=>{closed=true;};
        r.headers[key]=value;
        await refuses(()=>new Jobs(async()=>r).capabilities(),reason);
        test.ok(closed);
    }
    await refuses(()=>new Jobs(async()=>stream([])).capabilities(),"bad_document");
    await refuses(()=>mutation(op,{x:"é".repeat(32768)}),"request_too_large");
});
test("A1 refuses weaker controls, wrong images and non-VM execution",async()=>{
    preflight(caps,image,limits);
    await refuses(()=>preflight(caps,image,{...limits,wall_ms:2001}),"limit_over_ceiling");
    await refuses(()=>preflight({...caps,limits:{...caps.limits,mem_mib:{enforcement:"guest"}}},image,limits),"limit_not_enforceable");
    await refuses(()=>preflight(caps,"a".repeat(64),limits),"unqualified_image");
    await refuses(()=>preflight({...caps,host:{guest_vm:false}},image,limits),"vm_required");
    for(const reason of ["limit_over_ceiling","limit_not_enforceable","op_conflict","not_found"])
        await refuses(()=>new Jobs(async()=>stream({ok:false,reason},400)).capabilities(),reason);
});
test("A2 stage, restart, replay old success as unavailable and explicitly stage fresh",async()=>{
    const bodies=new Map<string,string>();
    let restarted=false;
    const client=new Jobs(async(method,path,body)=>{
        const key=body?JSON.parse(body).op:path.split("/").at(-1);
        const first=key===op, cleaned_up=first && restarted;
        if(body) bodies.set(key,body);
        const input=first?"i-0123456789ab":"i-0123456789ac";
        const receipt={ok:true,op:key,input,manifest:"sha256:"+image,profile,mandatory,limits,enforcement,expires_in_s:3600,cleaned_up:false};
        return stream(method==="POST"?{...receipt,cleaned_up}:{ok:true,op:key,input,receipt,cleaned_up,state:"done",
            verb:"POST /v1/inputs",request_digest:"sha256:"+sha("POST /v1/inputs\n"+bodies.get(key))});
    });
    test.eq(await client.input(op,"/fixture",limits,image),"i-0123456789ab");
    restarted=true;
    await refuses(()=>client.input(op,"/fixture",limits,image),"input_unavailable");
    await refuses(()=>client.input(op,"/fixture",limits,image,true),"input_unavailable");
    test.eq(bodies.size,1);
    test.eq(await client.input(op+"b","/fixture",limits,image),"i-0123456789ac");
});
test("A3 independent offsets preserve binary output and refuse cursor gaps",async()=>{
    const status={state:"exited",output:{stdout:{bytes:2,truncated:1},stderr:{bytes:2,truncated:1}}};
    for(const streamName of ["stdout","stderr"] as const){
        const client=new Jobs(async(_,path)=>{
            const offset=path.includes("offset=0")?0:1;
            return stream({ok:true,job:id,stream:streamName,offset,next:offset+1,data:offset?"/w==":"AA==",
                bytes:2,truncated:1,complete:true,state:"exited"});
        });
        test.eq(await output(client,id,streamName,status),"\0\xff");
    }
    await refuses(()=>output(new Jobs(async()=>stream({ok:true,data:"AA==",offset:1})),id,"stdout",status),"output_gap");
});
test("A4 empty long poll never completes and bad cursors, gaps and oversized pages fail",async()=>{
    const cursor={after:0,stdout:0,stderr:0};
    const poll={ok:true,job:id,state:"running",events:[],next:0,final_seq:null,more:false};
    const client=new Jobs(async()=>stream(poll));
    test.eq((await events(client,id,cursor,30000)).end,undefined);
    await refuses(()=>events(client,id,cursor,30001),"bad_count");
    await refuses(()=>events(new Jobs(async()=>stream({...poll,events:[{seq:2}]})),id,cursor),"event_gap");
    await refuses(()=>events(new Jobs(async()=>stream({...poll,events:Array(513).fill({})})),id,cursor),"invalid_page");
    await refuses(()=>events(new Jobs(async()=>stream({ok:false,reason:"bad_cursor"},400)),id,cursor),"bad_cursor");
    test.eq(cursor.after,0);
});
test("A5 binary exports use one encoded segment, verify bytes and reject missing or refused artifacts", async()=>{
    const bytes=new Uint8Array([0,255,1]);
    const sha256=encoding.hex.encode(crypto.sha256(bytes));
    const name="out/result.bin", entry={name,state:"exported",bytes:3,sha256};
    const open:Open=async(_,path)=>{
        test.ok(path.endsWith("out%2Fresult.bin"));
        let i=0;
        return {status:200,headers:{"content-type":"application/octet-stream","content-length":"3",
            "x-hull-vm-sha256":sha256,"hull-vm-protocol":protocol},
            async read(){return i===3?null:bytes.slice(i,++i).buffer;},close(){}};
    };
    test.eq((await artifact(open,id,name,entry)).bytes,3);
    bytes[1]=0;
    await refuses(()=>artifact(open,id,name,entry),"artifact_digest");
    for(const state of ["missing","refused"]) await refuses(()=>artifact(open,id,name,{name,state}),"not_exported");
});
test("VM grant expires before admission and lost replies never cause another launch",async()=>{
    const plan={command:"test" as const,input:"i-0123456789ab",limits,exports:[]};
    const body=jobBody(op,plan);
    let posts=0, claims=0;
    const receipt={...JSON.parse(body),job:id,enforcement,state:"admitted"};
    const client=new Jobs(async(method,path)=>{
        if(path.endsWith("capabilities")) return stream(caps);
        if(method==="POST"){ posts++; throw Error("lost"); }
        if(path.includes("/operations/")) return stream({ok:true,op,state:"done",verb:"POST /v1/jobs",job:id,receipt,
            request_digest:"sha256:"+sha("POST /v1/jobs\n"+body),cleaned_up:false});
        return stream({...receipt,ok:true,terminal:false,cleaned_up:false,state:"running"});
    });
    function make(expires:number){
        const fields={operation:op,workspace:plan.input,tree:image,overlay:image,recipe:sha(canonical(plan)),toolchain:image,expected:["ok"],policy:profile,expires};
        const intent=sha(canonical({...fields,body}));
        const {backend}=guestJobs(client,{...fields,intent},plan,grant=>grant==="grant" && ++claims===1,op+"c");
        return {backend,intent};
    }
    const expired=make(1);
    await refuses(()=>expired.backend.submit(op,expired.intent,"grant"),"approval_required");
    const {backend,intent}=make(Date.now()+10000);
    await refuses(()=>backend.submit(op,intent,"revoked"),"approval_required");
    await refuses(()=>backend.submit(op,intent,"grant"),"lost");
    await refuses(()=>backend.submit(op,"different","grant"),"operation_conflict");
    test.eq((await backend.reconcile(op,intent)).kind,"running");
    test.eq((await backend.submit(op,intent,"grant")).kind,"running");
    test.eq(posts,1);
});

test("VM reconciliation keeps unknown, cleaned and conflicting operations out of acceptance", async()=>{
    const plan={command:"test" as const,input:"i-0123456789ab",limits,exports:[]};
    const body=jobBody(op,plan);
    const fields={operation:op,workspace:plan.input,tree:image,overlay:image,recipe:sha(canonical(plan)),
        toolchain:image,expected:["ok"],policy:profile,expires:Date.now()+10000};
    const intent=sha(canonical({...fields,body}));
    const receipt={...JSON.parse(body),job:id,enforcement,state:"admitted"};
    const cleanup={vm:"reaped",slot:"freed",at:1798370210.086,reason:"deleted",
        drives_removed:0,artifacts_removed:0,bytes_reclaimed:4096};
    let deleted=false, conflict=true, state="unknown", deletes=0;
    const client=new Jobs(async(method,path)=>{
        if(path.endsWith("capabilities")) return stream(caps);
        if(method==="POST") return stream({ok:true,...receipt},202);
        if(method==="DELETE"){
            deletes++;
            deleted=true;
            return stream({ok:true,op:op+"d",job:id,cleanup});
        }
        if(path.includes("/operations/")) return stream({ok:true,op,state:"done",verb:"POST /v1/jobs",job:id,receipt,
            request_digest:"sha256:"+sha("POST /v1/jobs\n"+body+(conflict?"x":"")),cleaned_up:deleted,cleanup});
        return stream({...receipt,ok:true,terminal:true,cleaned_up:false,state,final_seq:4,signal:null,reason:null,
            exit_code:0,output:{stdout:{truncated:0},stderr:{truncated:0}}});
    });
    const adapter=guestJobs(client,{...fields,intent},plan,()=>true,op+"c");
    await refuses(()=>adapter.admitted(),"operation_conflict");
    conflict=false;
    await adapter.backend.submit(op,intent,"grant");
    const finish=()=>adapter.finish(op+"d",async()=>[{id:"ok",passed:true}]);
    await refuses(finish,"unresolved");
    test.eq(deletes,0);
    test.eq((await adapter.backend.reconcile(op,intent)).kind,"uncertain");
    state="exited";
    test.eq((await finish()).at,cleanup.at);
    test.eq((await adapter.backend.reconcile(op,intent)).kind,"terminal");
    const observer=guestJobs(client,{...fields,intent},plan,()=>false,op+"c");
    test.eq((await observer.backend.reconcile(op,intent)).kind,"uncertain");
    await refuses(()=>observer.backend.cancel(op,intent),"cancel_denied");
    test.eq(deletes,1);
});

test("VM dropped event stream closes without committing offsets",async()=>{
    const cursor={after:3,stdout:5,stderr:0};
    const r=stream({ok:true});
    let closed=false;
    r.read=async()=>{throw Error("io_error");};
    r.close=()=>{closed=true;};
    await refuses(()=>events(new Jobs(async()=>r),id,cursor),"io_error");
    test.ok(closed);
    test.eq(cursor.after,3);
    test.eq(cursor.stdout,5);
});
