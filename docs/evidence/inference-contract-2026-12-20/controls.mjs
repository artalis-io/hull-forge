// SPDX-License-Identifier: AGPL-3.0-or-later
import {strict as assert} from 'node:assert'
import {provision,initial,decide,confirm,revoke} from '../../../lib/inference/admission.ts'
import {encode,decode,reply,reconcile} from '../../../lib/inference/wire.ts'
const [grant,operation,principal,source,job,destination,deployment,other]=Array.from('12345678',v=>v.repeat(32))
const g=provision({grant,operation,principal,source,job,destination,deployment,revision:1,purpose:'terminal-status',issuedAt:10,expiresAt:600010})
const ev={principal,source,job,status:'completed',details:'ignored'}
const intent={grant,operation,action:'release'}, raw=encode(intent), unused=initial(g)
const run=(s,p=g)=>decide(p,s,principal,10,raw,ev)
let count=0
for(const action of ['inspect','release'])for(const revoked of [false,true])for(const outcome of ['unused','unconfirmed','confirmed'])for(const peer of [principal,other,undefined])for(const now of [9,10,600009,600010,NaN])for(const evidence of [undefined,{...ev,source:other},{...ev,job:other},{...ev,principal:other},{...ev,status:'pending'},ev,{...ev,status:'failed'},{...ev,status:'cancelled'}]){
 const s={...unused,outcome,revoked}, i={...intent,action}
 const result=decide(g,s,peer,now,encode(i),evidence)
 const active=peer===principal && !revoked && now>=10 && now<600010
 const valid=evidence?.source===source && evidence.job===job && evidence.principal===principal && ['completed','failed','cancelled'].includes(evidence.status)
 const fresh=active && outcome==='unused' && action==='release' && valid
 const expected=peer===principal && outcome!=='unused'?outcome:fresh?'unconfirmed':active && action==='inspect'?'unused':'denied'
 assert.equal(result.outcome,expected)
 assert.deepEqual(result.proposal,fresh?{destination,deployment,content:JSON.stringify({status:evidence.status}),maxTokens:64}:undefined)
 assert.deepEqual(result.state,fresh?{...s,outcome:'unconfirmed'}:s)
 assert.equal(reconcile(i,reply(i,expected)),expected)
 count++
}
console.log(count,'transition and correlated reply checks passed')
for(const s of [undefined,null,{...unused,grant:other},{...unused,operation:other}])assert.equal(run(s).outcome,'denied')
const pending=run(unused).state
for(const s of [pending,revoke(pending),confirm(revoke(pending))])assert.equal(run(JSON.parse(JSON.stringify(s))).proposal,undefined)
assert.throws(()=>confirm(unused))
assert.throws(()=>provision({...g,expiresAt:600011}))
for(const r of [raw+'\n',raw.replace('1,','1.0,'),raw.replace('1,','1,"v":1,'),raw.replace('release','\\u0072elease')])assert.equal(decode(r),undefined)
console.log('missing/mismatched ledger, state round trips, confirm, grant and wire checks passed')
assert.ok(run(unused).proposal && run(unused).proposal)
assert.ok(run(initial(g)).proposal)
assert.equal(run(unused,provision({...g,destination:other})).proposal.destination,other)
assert.equal(run(pending,provision({...g,job:other})).outcome,'unconfirmed')
console.log('Limits reproduced: stale state and reinitialization re-propose. Same IDs plus replaced policy use new destination or return prior outcome.')
