import assert from 'node:assert/strict';
import {resumeOneDate as run} from './snapshot-durable-resume.mjs';
const hash=c=>c.repeat(64),base={day:'2026-12-08',source:hash('a'),before:hash('b'),after:hash('c'),seal:hash('d'),epoch:1};
function rig(opts={}){
  let q={...base,...opts.q},row=opts.actual??q.before,w=0,n=0,claim=0,active=false,fail=opts.afterWrite;
  const io={withExclusive:async cb=>{assert.ok(!active);active=true;try{return await cb('fake-lease');}finally{active=false;}},
    readExactQueue:async l=>{assert.ok(active&&l==='fake-lease');return opts.empty?null:q;},
    confirmBinding:async({lease,queue})=>active&&lease==='fake-lease'&&queue===q&&++claim!==(opts.drift??0),
    confirmIndependentBackup:async()=>!opts.badBackup,
    readExactRange:async()=>row,canStartBoundedWrite:async()=>!opts.late,
    writeExactRange:async({expectedBefore})=>{assert.ok(active);assert.equal(row,expectedBefore);w++;row=opts.partial?hash('e'):q.after;if(fail){fail=false;throw Error('interrupted');}},
    compareAndAdvance:async({lease,queue,readback})=>{assert.ok(active&&lease==='fake-lease'&&queue===q);assert.equal(readback,row);assert.equal(row,q.after);if(opts.advanceLost)return false;n++;q=null;return true;}};
  return {io,counts:()=>[w,n]};
}
let n=0;
for(const [opts,want,expected] of [
  [{},'WROTE_AND_VERIFIED',[1,1]],[{actual:hash('c')},'RESUMED_WITHOUT_REWRITE',[0,1]],
  [{actual:hash('e')},'CONFLICT_NO_WRITE',[0,0]],[{badBackup:true},'UNVERIFIED',[0,0]],
  [{drift:2},'SOURCE_CHANGED',[0,0]],[{drift:3},'PENDING_NO_WRITE',[0,0]],[{drift:4},'WRITE_UNVERIFIED_NO_ADVANCE',[1,0]],
  [{partial:true},'WRITE_UNVERIFIED_NO_ADVANCE',[1,0]],[{late:true},'PENDING_NO_WRITE',[0,0]],
  [{q:{day:'2026-02-30'}},'INVALID_CHECKPOINT',[0,0]],[{empty:true},'IDLE',[0,0]],
  [{advanceLost:true},'UNVERIFIED',[1,0]],
]){const x=rig(opts);assert.equal(await run(x.io),want);assert.deepEqual(x.counts(),expected);n++;}
const x=rig({afterWrite:true});await assert.rejects(run(x.io),/interrupted/);assert.deepEqual(x.counts(),[1,0]);
assert.equal(await run(x.io),'RESUMED_WITHOUT_REWRITE');assert.deepEqual(x.counts(),[1,1]);n++;
console.log('DURABLE_SNAPSHOT_REVIEW_PASS cases='+n+' productionCalls=0');
