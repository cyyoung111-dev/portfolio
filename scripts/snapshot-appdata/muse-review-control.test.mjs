import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const p={};vm.runInNewContext(fs.readFileSync('scripts/snapshot-appdata/muse-review-control.gs.txt','utf8'),p);
const copy=x=>JSON.parse(JSON.stringify(x));
const spec={handler:'fixture',eventType:'CLOCK',timezone:'Asia/Seoul',frequency:'daily',hour:19,minute:0};
const trigger={...spec,id:'synthetic-trigger'};
const exp={repositoryHead:'a'.repeat(40),writerCodeSha:'b'.repeat(64),deploymentId:'synthetic-deployment',writerEpoch:'synthetic-epoch',writerGeneration:2,webBundleVersion:'candidate',fileVersions:{'x.js':'candidate-file'},triggers:[trigger]};
const actual={...copy(exp),codeReadbackVerified:true,triggerSpecVerified:true,legacyWriterExcluded:true};
let calls=0;
assert.equal(p._museInvokeVerifiedWriter734_(exp,{...actual,writerCodeSha:'c'.repeat(64)},'fixture',()=>{calls++;}).started,false);
assert.equal(p._museInvokeVerifiedWriter734_(exp,{...actual,legacyWriterExcluded:false},'fixture',()=>{calls++;}).started,false);
assert.equal(calls,0);
assert.equal(p._museInvokeVerifiedWriter734_(exp,actual,'fixture',()=>({saved:true,readbackVerified:false})).completed,false);
assert.equal(p._museInvokeVerifiedWriter734_(exp,actual,'fixture',()=>({saved:true,readbackVerified:true})).completed,true);
assert.equal(p._museOperatingManifestCheck734_(exp,{...actual,triggers:[{...trigger,hour:20}]}).canRun,false);
let image={a:1,b:2};
let atomic={atomicCompareAndSwap:true,read:()=>copy(image),compareAndSwap:(old,next)=>{image.b=3;if(JSON.stringify(image)!==JSON.stringify(old))return false;image=copy(next);return true;}};
assert.equal(p._museDerivedAtomicCommit734_(atomic,{a:1,b:2},{a:4,b:5}).committed,false);
assert.deepEqual(image,{a:1,b:3});
assert.equal(p._museDerivedAtomicCommit734_({},image,{a:4,b:5}).reason,'DERIVED_ATOMIC_PORT_UNAVAILABLE');
let rows=[],witnesses={},locked=false,created=0;
const triggerPort={lock:fn=>{assert(!locked);locked=true;try{return fn();}finally{locked=false;}},list:()=>copy(rows),getWitness:id=>witnesses[id],createVerified:s=>{assert(locked);created++;const id='synthetic-'+created;rows.push({id,handler:s.handler,eventType:s.eventType});witnesses[id]=copy(s);},remove:id=>{assert(locked);rows=rows.filter(t=>t.id!==id);}};
assert.equal(p._museEnsureTrigger734_(triggerPort,spec,true).state,'VERIFIED');
assert.equal(p._museEnsureTrigger734_(triggerPort,spec,true).state,'VERIFIED');assert.equal(created,1);
rows.push({id:'dup',handler:'fixture',eventType:'CLOCK'});witnesses.dup=copy(spec);
assert.equal(p._museEnsureTrigger734_(triggerPort,spec,true).removed,1);
assert.equal(p._museEnsureTrigger734_(triggerPort,{...spec,hour:20},true).state,'HELD');
const owner={executionId:'synthetic-id',startedAt:100,handler:'fixture',releaseId:'test'};
const evidence={...owner,status:'TIMED_OUT',endedAt:200};let retired=0;
const reconcile={verifyTerminal:()=>true,inspectJournal:()=>({state:'NO_COMMIT_VERIFIED'}),retireIfUnchanged:()=>{retired++;return true;}};
assert.equal(p._museReconcileKilledGate734_(owner,{...evidence,executionId:'other'},reconcile).cleared,false);
assert.equal(p._museReconcileKilledGate734_(owner,evidence,{...reconcile,inspectJournal:()=>({state:'UNKNOWN'})}).cleared,false);
assert.equal(p._museReconcileKilledGate734_(owner,evidence,reconcile).cleared,true);assert.equal(retired,1);
let now=100,ran=0,receipts=[];
const budget=p._museRunBudgetedStages734_(()=>now,5000,[{name:'prepare',maxMs:500,run:()=>{now+=400;return{state:'VERIFIED'};}},{name:'backup',maxMs:4500,run:()=>{ran++;}}],r=>receipts.push(r),500);
assert.equal(budget.state,'DEFERRED_BUDGET');assert.equal(budget.resumeFrom,'backup');assert.equal(ran,0);assert.equal(receipts[0].elapsedMs,400);
console.log('MUSE candidate control: manifest mismatch, atomic conflict, trigger spec and duplicate, correlated terminal evidence, time budget PASS; synthetic only; production calls 0');
let handlerCalls=0;
const entry={handleHttp:()=>{handlerCalls++;return {ok:true}},handleTrigger:()=>{handlerCalls++;return {ok:true}}};
let witness={...actual,writerCodeSha:'f'.repeat(64)};
const bound=p._makeManifestBoundConfirmedEntry734_(entry,exp,()=>witness);
assert.equal(bound.handleHttp({}).ok,false);assert.equal(bound.handleTrigger('fixture',{}).ok,false);assert.equal(handlerCalls,0);
witness=actual;assert.equal(bound.handleTrigger('fixture',{}).ok,true);assert.equal(handlerCalls,1);
// Function loaded in the same isolated V8 context as the CAS gate.
vm.runInNewContext(fs.readFileSync('scripts/snapshot-appdata/muse-fund-derived-atomic-v2.gs.txt','utf8'),p);
let derived={width:4,rows:[['2026-01-01','X','synthetic',10],['2026-01-01','Y','other',20]]};
const beforeRows=copy(derived.rows),afterRows=copy(beforeRows);afterRows[0][3]=11;
const heldPort={atomicCompareAndSwap:true,read:()=>copy(derived),compareAndSwap:(old,desired)=>{
 derived.rows[1][3]=99; // concurrent external update between check and CAS
 if(JSON.stringify(derived)!==JSON.stringify(old))return false;derived=copy(desired);return true;
}};
assert.equal(p._museWriteFundDerivedChangedCells734_(heldPort,beforeRows,afterRows,[],4).committed,false);
assert.equal(derived.rows[0][3],10);assert.equal(derived.rows[1][3],99);
assert.equal(p._museWriteFundDerivedChangedCells734_(null,beforeRows,afterRows,[],4).reason,'DERIVED_ATOMIC_PORT_UNAVAILABLE');

let retryCount=0;const uncertain={atomicCompareAndSwap:true,read:()=>({a:1}),compareAndSwap:()=>{retryCount++;throw Error('ack lost');}};
assert.equal(p._museDerivedAtomicCommit734_(uncertain,{a:1},{a:2}).reason,'DERIVED_COMMIT_UNCERTAIN');assert.equal(retryCount,1);
assert.equal(p._museEnsureTrigger734_(triggerPort,{...spec,hour:25},true).reason,'TRIGGER_SPEC_INVALID');
assert.equal(p._museRunBudgetedStages734_(()=>0,10000,[{name:'publication',maxMs:1000,run:()=>({state:'NORMAL_PENDING'})}],()=>{}).state,'NORMAL_PENDING');

// A measured stage exceeds its promised budget; record its verified result
// and do not invoke or accidentally repeat a completed writer.
let overClock=0,overNext=0,overReceipts=[];
const over=p._museRunBudgetedStages734_(()=>overClock,10000,[
 {name:'writer',maxMs:100,run:()=>{overClock+=200;return {state:'VERIFIED'};}},
 {name:'backup',maxMs:100,run:()=>{overNext++;return {state:'VERIFIED'};}}
],r=>overReceipts.push(r),0);
assert.equal(over.state,'HELD_BUDGET_OVERRUN');assert.equal(over.completedStage,'writer');
assert.equal(over.resumeFrom,'backup');assert.equal(overNext,0);assert.equal(overReceipts[0].budgetOverrun,true);
const finalOver=p._museRunBudgetedStages734_(()=>overClock,10000,[{name:'writer',maxMs:100,run:()=>{overClock+=10000;return {state:'VERIFIED'};}}],()=>{},0);
assert.equal(finalOver.state,'HELD_BUDGET_OVERRUN');assert.equal(finalOver.resumeFrom,null);
console.log('Additional budget-overrun stop/resume, including final stage: 2/2 PASS');
