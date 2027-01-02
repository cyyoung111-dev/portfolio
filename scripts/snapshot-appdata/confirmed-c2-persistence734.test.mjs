import {test} from 'node:test';import assert from 'node:assert/strict';import * as c from './confirmed-c2-persistence734.mjs';
function fixture(){
 let ctrl=c.digest('authority'),attempts=new Set(),records=new Map(),heads={},reads=0,writes=0,cas=0,lose=false;
 for(const l of ['source','finance','raw']){const b={lane:l,revision:0,intent:null};const ref=c.digest(b);records.set(l+ref,b);heads[l]={revision:0,ref,nextDue:100,phase:'CLEAN'};}
 const io={readHeads:()=>structuredClone({...heads,controlSha:ctrl}),verifyHead:()=>true,readImmutable:(l,r)=>{reads++;return records.get(l+r)},putImmutable:(l,r,b)=>{writes++;records.set(l+r,structuredClone(b))},casHead:(l,e,n,sha)=>{cas++;if(sha!==ctrl||c.digest(e)!==c.digest(heads[l]))return false;heads[l]=n;if(lose)throw Error('response lost');return true},verifyFreshAttempt:id=>!attempts.has(id),consumeFreshAttempt:id=>{if(attempts.has(id))return false;attempts.add(id);return true},verifyFinanceEntry:()=>true,verifyTerminal:(i,r)=>i.id===r.id};
 return {io,get reads(){return reads},get writes(){return writes},get cas(){return cas},set lose(v){lose=v},changeAuthority(){ctrl=c.digest('changed')}};
}
test('12 unchanged cycles read only compact verified heads, no immutable record IO, CAS or writer',()=>{
 const f=fixture();for(let i=0;i<12;i++)assert.deepEqual(c.tick(f.io,i).tasks,[]);
 assert.equal(f.reads,0);assert.equal(f.writes,0);assert.equal(f.cas,0);
});
test('source and independent RAW lanes can progress even when finance is in reconciliation; unknown CAS result read back once',()=>{
 const f=fixture();let b=c.tick(f.io,100).heads,finance=c.readLane(f.io,'finance',b.finance);
 f.lose=true;const i={id:c.digest('intent'),grantSha:c.digest('grant'),attemptId:c.digest('unique caller'),expiresAt:400};
 const first=c.claimFinance(f.io,b.finance,finance,i,b.controlSha,100);assert.equal(first.kind,'COMMITTED_READBACK');assert.equal(first.mayEnterWriter,true);
 assert.throws(()=>c.claimFinance(f.io,b.finance,finance,i,b.controlSha,100),/CLAIM/);
 const competing=c.claimFinance(f.io,b.finance,finance,{...i,attemptId:c.digest('competing caller')},b.controlSha,100);assert.equal(competing.mayEnterWriter,false);
 b=c.tick(f.io,100).heads;const uncertain=c.readLane(f.io,'finance',b.finance);assert.equal(uncertain.intent.phase,'WRITE_UNCERTAIN');
 assert.throws(()=>c.claimFinance(f.io,b.finance,uncertain,i,b.controlSha,101),/CLAIM/);
 for(const lane of ['source','raw']){
  const s=c.readLane(f.io,lane,b[lane]);assert.equal(c.publishLane(f.io,lane,b[lane],{...s,revision:1},300,'CLEAN',b.controlSha).kind,'COMMITTED_READBACK');
 }
 assert.deepEqual(c.tick(f.io,101).tasks,['finance']);
 assert.equal(c.reconcileFinance(f.io,b.finance,uncertain,{id:i.id},b.controlSha,110).kind,'COMMITTED_READBACK');
});
test('same-lane race or changed authority cannot overwrite a newer pointer; corrupt record stops processing',()=>{
 const f=fixture();const b=c.tick(f.io,100).heads,s=c.readLane(f.io,'source',b.source);
 assert.equal(c.publishLane(f.io,'source',b.source,{...s,revision:1},300,'CLEAN',b.controlSha).kind,'COMMITTED_READBACK');
 assert.equal(c.publishLane(f.io,'source',b.source,{...s,revision:1,changed:true},300,'CLEAN',b.controlSha).kind,'REPLAN');
 f.changeAuthority();const r=c.readLane(f.io,'raw',b.raw);
 assert.equal(c.publishLane(f.io,'raw',b.raw,{...r,revision:1},300,'CLEAN',b.controlSha).kind,'REPLAN');
 f.io.readImmutable=()=>({lane:'raw',revision:0,changed:true});
 assert.throws(()=>c.readLane(f.io,'raw',b.raw),/RECORD/);
});
