import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPortfolioPublisherFence} from './portfolio-publisher-fence.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ids=['position','history','snapshot'].map(sha).sort();
const owner=sha('owner');
const binding={projectDigest:sha('project'),deploymentDigest:sha('deployment'),mainSha:'a'.repeat(40),
  runDigest:sha('run'),ownerDigest:owner,inventoryDigest:sha([ids,[owner]])};
const opts={operation:'stage-editor',minimumRemainingMs:90000};
function fixture(){
 let now=1000000,changes={barrier:{},inventory:{},lease:{}},calls=0;
 const barrierAt=now-430000,end=now+290000;
 const b=()=>({observedAt:now,projectDigest:binding.projectDigest});
 const fence=createPortfolioPublisherFence({binding,clock:()=>now,
   readBarrier:async()=>({...b(),deploymentDigest:binding.deploymentDigest,mode:'DRAINING',
     proof:'ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS',activeCount:0,barrierAt,coveredTriggerDigests:ids,...changes.barrier}),
   readInventory:async()=>({...b(),triggerDigests:ids,editorDigests:[owner],editorAclReceipt:sha('editor ACL'),
     terminalExecutionReceipt:sha('terminal'),unsettledExecutionDigests:[],...changes.inventory}),
   readExecutionLease:async()=>({...b(),...binding,state:'HELD',id:sha('lease'),expiresAt:end,
     editorExclusionReceipt:sha('editor exclusion'),releaseLockReceipt:sha('mutex'),...changes.lease})
 });
 return {fence,changes,go:()=>fence.guard(()=>++calls,opts),calls:()=>calls,advance:n=>{now+=n;}};
}
const f=fixture();
assert.equal(await f.go(),1);
assert.equal(await f.go(),2);
for(const [area,key,value] of [
 ['barrier','proof','COUNTER_ONLY'],['barrier','activeCount',1],['barrier','mode','OPEN'],
 ['barrier','barrierAt',999999],['barrier','coveredTriggerDigests',ids.slice(1)],
 ['inventory','unsettledExecutionDigests',[sha('running')]],['inventory','editorDigests',[owner,sha('another')]],
 ['inventory','terminalExecutionReceipt',null],['inventory','observedAt',1],
 ['lease','ownerDigest',sha('different')],['lease','mainSha','b'.repeat(40)],['lease','editorExclusionReceipt',true],
 ['lease','releaseLockReceipt',null],['lease','expiresAt',1089999],['lease','state','EXPIRED'],
]){
 const x=fixture();x.changes[area][key]=value;
 await assert.rejects(x.go,/PUBLISHER_FENCE_UNVERIFIED/);
 assert.equal(x.calls(),0);
 delete x.changes[area][key];await assert.rejects(x.go,/PUBLISHER_FENCE_UNVERIFIED/);
}
const swapped=fixture();
assert.equal(await swapped.go(),1);swapped.changes.lease.id=sha('other lease');
await assert.rejects(swapped.go,/PUBLISHER_FENCE_UNVERIFIED/);assert.equal(swapped.calls(),1);
const timeout=fixture();
await assert.rejects(()=>timeout.fence.guard(()=>timeout.advance(280000),opts),/PUBLISHER_FENCE_UNVERIFIED/);
await assert.rejects(timeout.go,/PUBLISHER_FENCE_UNVERIFIED/);
console.log('Maintenance publisher fence: 19 cases; stable barrier, complete inventory and lease receipts required.');
await assert.rejects(f.fence.guard(()=>{}, {operation:'open-store',minimumRemainingMs:90000}),/PUBLISHER_FENCE_UNVERIFIED/);
