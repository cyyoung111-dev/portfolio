import assert from 'node:assert/strict';
import {reviewSplitSnapshotStep as step} from './review-snapshot-rebuild-split-step.mjs';
const h=x=>x.repeat(64), first='2026-01-07', next='2026-01-08';
let n=0;
function rig(){
 let date=first, checkpoint=null, now=0, ledger=h('a'), source=h('b'), saved=h('c'), expected=h('d');
 const events=[], o={};
 const lock={verified:true};
 const evidence=()=>({date,scope:'ONE_DATE',ledgerHash:ledger,sourceHash:source,snapshotHash:saved,preimageHash:saved,expectedHash:expected,
  officialSourcesVerified:true,protectedRowsClear:true,noDuplicateKeys:true,noSourceErrors:true,readVerified:true});
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const io={
  withExclusive:async f=>f(o.noLock?{verified:false}:lock),
  readFrontier:async()=>({verified:true,date,ledgerWriteUnverified:o.ledgerDirty===true}),
  readCheckpoint:async()=>checkpoint,
  inspectDate:async()=>{events.push('inspect'); now=o.inspectMs??274000;return {...evidence(),...o.inspectOverride};},
  readFence:async()=>({...evidence(),...o.fenceOverride}),
  saveCheckpointCas:async(_l,old,p)=>{if(o.failCheckpoint||!same(old,checkpoint))return false;
   checkpoint=p;if(o.delayApplying&&p?.phase==='APPLYING')now=o.applyingAt??241000;
   events.push(p?.phase??'invalidate');return true;},
  prepareWrite:async()=>{events.push('prepareWrite');now=o.planMs??87000;return {...evidence(),...o.planOverride};},
  stageWriteBeforeSend:async(_l,d,p,plan)=>{
   assert.equal(d,date);assert.equal(p.phase,'PREPARED');assert.equal(checkpoint.phase,'PREPARED');
   assert.equal(plan.snapshotHash,saved);assert.equal(p.ledgerHash,ledger);assert.equal(p.sourceHash,source);
   events.push('backup');if(o.backupFail)throw Error('private fixture');
   if(o.stagingReason)return {ready:false,reason:o.stagingReason};
   if(o.delayAfterStage)now=235000;
   return {ready:true,d,sendBefore:o.sendBefore??235000};
  },
  sendStagedWriteCas:async(_l,d,p,receipt)=>{
   assert.equal(d,date);assert.equal(receipt.d,d);assert.equal(receipt.ready,true);
   assert.equal(p.phase,'APPLYING');assert.equal(checkpoint.phase,'APPLYING');
   events.push('write');if(!o.noCommit)saved=expected;
   if(o.lostAck)throw Error('private network fixture');
  },
  readbackIndependent:async()=>{events.push('readback');return {...evidence(),...o.readbackOverride};},
  advanceCas:async(_l,p,old,target,receipt)=>{
   assert.equal(p.phase,receipt.snapshotHash===p.expectedHash && p.expectedHash===p.preimageHash?'PREPARED':'APPLYING');
   if(o.failAdvance||!same(p,checkpoint)||old!==date||receipt.snapshotHash!==saved)return false;
   checkpoint=null;date=target;events.push('advance');return true;
  },
 };
 return {o,events,run:()=>{now=0;return step({io,now:()=>now,startedAt:0});},date:()=>date,ck:()=>checkpoint,
   setLedger:()=>{ledger=h('e');},setSource:()=>{source=h('f');},setSaved:x=>{saved=h(x);},setDate:d=>{date=d;},
   setBadState:s=>{checkpoint=s;}};
}
const count=(a,k)=>a.filter(x=>x===k).length;
const reason=async(v,r)=>assert.equal((await v.run()).reason,r);
{
 const v=rig();await reason(v,'PREPARED_NEXT_INVOCATION');assert.equal(v.date(),first);
 assert.equal(count(v.events,'write'),0);assert.equal(v.ck().phase,'PREPARED');
 await reason(v,'AWAIT_INDEPENDENT_READBACK');assert.equal(v.date(),first);assert.equal(v.ck().phase,'APPLYING');
 assert.deepEqual(await v.run(),{status:'ADVANCED_ONE',date:first,following:next,advanced:true});
 assert.deepEqual(v.events,['inspect','PREPARED','prepareWrite','backup','APPLYING','write','readback','advance']);n++;
}
for(const change of ['ledger','source','date','stored']){
 const q=rig();await reason(q,'PREPARED_NEXT_INVOCATION');
 if(change==='ledger')q.setLedger();if(change==='source')q.setSource();
 if(change==='date')q.setDate(next);if(change==='stored')q.setSaved('e');
 await reason(q,change==='stored'?'PREIMAGE_CHANGED':'PREPARED_INVALIDATED');
 assert.equal(q.ck(),null);assert.equal(count(q.events,'write'),0);n++;
}
{
 const q=rig();q.setSaved('d');await reason(q,'PREPARED_NEXT_INVOCATION');
 assert.equal((await q.run()).status,'ADVANCED_ONE');assert.equal(q.date(),next);
 assert.equal(count(q.events,'write'),0);n++;
}
{
 const q=rig();q.o.lostAck=true;await q.run();await reason(q,'REVIEW_STEP_UNVERIFIED');
 assert.equal((await q.run()).status,'ADVANCED_ONE');assert.equal(count(q.events,'write'),1);n++;
}
{
 const q=rig();q.o.lostAck=true;q.o.noCommit=true;await q.run();await q.run();
 await reason(q,'APPLY_STATUS_UNCERTAIN_NO_RETRY');assert.equal(q.date(),first);
 assert.equal(count(q.events,'write'),1);n++;
}
{
 const q=rig();await q.run();await q.run();q.setSource();
 await reason(q,'APPLY_STATUS_UNCERTAIN_SOURCE_CHANGED');assert.equal(q.date(),first);
 assert.equal(count(q.events,'write'),1);n++;
}
{
 const q=rig();await q.run();q.o.planMs=274000;await reason(q,'WRITE_PLAN_NOT_VERIFIED_IN_WINDOW');
 assert.equal(q.ck().phase,'PREPARED');assert.equal(count(q.events,'write'),0);
 q.o.planMs=80000;await q.run();assert.equal((await q.run()).status,'ADVANCED_ONE');n++;
}
{
 const q=rig();await q.run();q.o.delayApplying=true;await reason(q,'WRITE_WINDOW_EXPIRED_BEFORE_SEND');
 assert.equal(q.ck().phase,'PREPARED');assert.equal(count(q.events,'write'),0);n++;
}
for(const [mode,reject] of [['source','DATE_PROOF_UNAVAILABLE'],['protected','DATE_PROOF_UNAVAILABLE'],
 ['duplicate','DATE_PROOF_UNAVAILABLE'],['wide','DATE_PROOF_UNAVAILABLE'],
 ['late','DATE_PROOF_UNAVAILABLE'],['fence','INPUT_CHANGED_DURING_CHECK'],
 ['dirty','FRONTIER_UNVERIFIED'],['lock','LOCK_OR_TIME_UNVERIFIED'],['cas','CHECKPOINT_NOT_VERIFIED']]){
 const q=rig();
 if(mode==='source')q.o.inspectOverride={officialSourcesVerified:false};
 if(mode==='protected')q.o.inspectOverride={protectedRowsClear:false};
 if(mode==='duplicate')q.o.inspectOverride={noDuplicateKeys:false};
 if(mode==='wide')q.o.inspectOverride={scope:'MULTI_DATE'};
 if(mode==='late')q.o.inspectMs=335000;
 if(mode==='fence')q.o.fenceOverride={readVerified:false};
 if(mode==='dirty')q.o.ledgerDirty=true;
 if(mode==='lock')q.o.noLock=true;
 if(mode==='cas')q.o.failCheckpoint=true;
 await reason(q,reject);assert.equal(q.date(),first);assert.equal(q.ck(),null);assert.equal(count(q.events,'write'),0);n++;
}
{
 const q=rig();await q.run();await q.run();
 q.o.readbackOverride={snapshotHash:h('e')};await reason(q,'INDEPENDENT_READBACK_UNVERIFIED');
 assert.equal(q.date(),first);q.o.readbackOverride=null;q.o.failAdvance=true;
 await reason(q,'CURSOR_CAS_NOT_VERIFIED');assert.equal(q.date(),first);assert.equal(count(q.events,'write'),1);n++;
}
{
 const q=rig();await q.run();q.o.backupFail=true;await reason(q,'REVIEW_STEP_UNVERIFIED');
 assert.equal(q.ck().phase,'PREPARED');assert.equal(count(q.events,'write'),0);
 q.o.backupFail=false;await reason(q,'AWAIT_INDEPENDENT_READBACK');
 assert.equal((await q.run()).status,'ADVANCED_ONE');assert.equal(count(q.events,'write'),1);n++;
}
for(const result of ['WRITE_PRE_BACKUP_WINDOW_EXPIRED','WRITE_POST_BACKUP_WINDOW_EXPIRED','SNAPSHOT_BACKUP_ROW_LIMIT','UNTRUSTED_FREEFORM']){
 const q=rig();await q.run();q.o.stagingReason=result;
 await reason(q,result==='UNTRUSTED_FREEFORM'?'WRITE_STAGE_NOT_VERIFIED':result);
 assert.equal(q.ck().phase,'PREPARED');assert.equal(q.date(),first);assert.equal(count(q.events,'write'),0);n++;
}
{
 const q=rig();await q.run();q.o.delayAfterStage=true;await reason(q,'WRITE_WINDOW_EXPIRED_BEFORE_SEND');
 assert.equal(q.ck().phase,'PREPARED');assert.equal(count(q.events,'APPLYING'),0);assert.equal(count(q.events,'write'),0);n++;
}
{
 const q=rig();q.setBadState({phase:'APPLYING',date:first});await reason(q,'CHECKPOINT_SCOPE_UNVERIFIED');assert.deepEqual(q.events,[]);n++;
}
{
 const q=rig();await q.run();q.o.sendBefore=90000;q.o.delayApplying=true;q.o.applyingAt=90000;
 await reason(q,'WRITE_WINDOW_EXPIRED_BEFORE_SEND');
 assert.equal(q.ck().phase,'PREPARED');assert.equal(count(q.events,'write'),0);n++;
}
console.log(JSON.stringify({splitSnapshotReviewChecks:n,liveCalls:0,productionAdapterConnected:false}));
