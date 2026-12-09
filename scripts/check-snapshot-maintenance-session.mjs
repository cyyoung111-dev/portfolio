import assert from 'node:assert/strict';
import {advanceSnapshotSession as step,bindSnapshotSession as bind} from './snapshot-maintenance-session.mjs';
import {createSnapshotUnlockReader} from './read-snapshot-installation-fence.mjs';
const epoch=2e12;
let assertions=0;
function setup(window='snapshot-first-session',rows=283){
 const c={window,rows,project:'fixture-script-project',deployment:'fixture-current-deployment',
  oldStore:'fixture-original-sheet',newStore:'fixture-dedicated-sheet',backup:'fixture-archive-sheet',
  source:'a'.repeat(64),scope:'b'.repeat(64),data:'c'.repeat(64),release:'d'.repeat(64),
  generation:0,approvedAt:epoch-10000,expiresAt:epoch+21000};
 let state=null,now=epoch,pointer=false,paused=false,staged=false,verified=null,lost=null,hide=null,drift=null,saved=false,reopenOp=null;
 const sent=[];
 const fixture={
  c,sent,observe:()=>live.observe({step:'REOPEN'}),save:()=>{now+=500;saved=true;},tick:()=>now+=22000,lose:x=>lost=x,hide:x=>hide=x,drift:x=>drift=x,
  call:abort=>step({config:c,journal,live,clock:()=>now,abort}),journal:()=>state,
 };
 const journal={read:()=>structuredClone(state),compareAndSet:(_,r,next)=>{
   if((state?.rev??0)!==r)return false;
   state=structuredClone(next);return true;
 }};
 const live={
   observe:({step,expectedOp})=>{
      const observed={
       at:now,binding:bind(c),window:c.window,project:c.project,deployment:c.deployment,
       op:verified,receiptSettled:!!expectedOp&&verified===expectedOp&&hide!==step,
       store:pointer?c.newStore:c.oldStore,generation:pointer?1:0,gate:paused?'DRAINING':'OPEN',
       barrierAt:now-9000,unlockReceipt:{source:'DRIVE_FILES_GET',window:c.window,actionAt:now-6000,
         samples:[now-4500,now-3000].map(at=>({at,files:[c.oldStore,c.newStore].map(id=>({id,locked:false,lockedAt:null,canModifyContent:true}))}))},
       activeWriters:0,drainVerified:paused,pauseAccepted:paused,exclusiveLeaseHeld:true,approvalCurrent:true,
       singleOperatingDeployment:true,pauseControlReady:true,recoveryControlReady:true,noticeControlReady:true,recoveryBackupReadback:true,
       bothFilesLocked:true,sourceAndBackupMatched:true,storageReleaseReady:true,
       sameReleaseOnEditAndWeb:staged,noticeShowsPaused:paused,sourceSha:c.release,dataSha:c.data,
       immutableBackupMatched:true,correctedReadbackMatched:true,noticeShowsReopened:!paused,readbackMatches:true,
       dataReadbackMatched:true,rollbackBackupPresent:true,targetUnlocked:true,oldFileRestoredExpected:true,promotionSealed:pointer,
       recoveryLeaseHeld:true,exactPreimageTwice:true,noPromotionIntent:!pointer,noCapabilityIssued:!pointer,
       bothLocksCanBeRestored:true,preimageSha:c.source,originalIntact:true,rollbackConfirmed:!pointer,
       releaseRollbackReady:true,legacyReleaseRestored:!staged,legacyDeploymentAndEditorVerified:!staged,
       appReadMatches:pointer,automaticSaveMatched:saved,reopenedAt:epoch,saveAt:now,
       reopenOp,savedStore:pointer?c.newStore:c.oldStore,
       saveEvidence:'EXECUTION_LOG_AND_STORAGE_READBACK',saveSourceSha:c.release,
      };
      return {...observed,...drift};
   },
   execute:({step,op})=>{
      sent.push(step);
      if(step==='PAUSE')paused=true;
      if(step==='STAGE')staged=true;
      if(step==='PROMOTE')pointer=true;
      if(step==='REOPEN'){paused=false;reopenOp=op;}
      if(step==='ROLLBACK_STAGE')staged=false;
      if(step==='RECOVER_LEGACY')paused=false;
      verified=op;
      if(lost===step)throw Error('reply lost');
   }
 };
 return fixture;
}
function equal(a,b){assert.deepEqual(a,b);assertions++;}
const f=setup();
for(const expected of ['PAUSE','STAGE','PROMOTE','REOPEN'])equal(await f.call(),{status:'STEP_CONFIRMED',step:expected});
equal((await f.call()).status,'AWAIT_AUTOMATIC_SAVE_EVIDENCE');
f.save();
for(const bad of [{saveEvidence:'DEPLOYMENT_VERSION_COLUMN'},{saveSourceSha:'0'.repeat(64)},{saveSourceSha:undefined},
 {savedStore:f.c.oldStore}]){
 f.drift(bad);equal((await f.call()).status,'AWAIT_AUTOMATIC_SAVE_EVIDENCE');
}
f.drift(null);equal((await f.call()).status,'OPERATING_VERIFIED');
equal((await f.call()).status,'OPERATING_VERIFIED');equal(f.sent,['PAUSE','STAGE','PROMOTE','REOPEN']);
const lost=setup();
lost.lose('PROMOTE');await lost.call();await lost.call();
equal((await lost.call()).status,'HOLD_UNSETTLED');
lost.hide('PROMOTE'); equal((await lost.call(true)).status,'HOLD_UNSETTLED');
lost.hide(null); equal(await lost.call(),{status:'STEP_CONFIRMED',step:'PROMOTE'});
equal((await lost.call(true)).status,'SAFE_LEGACY_RECOVERY_UNAVAILABLE');
equal(lost.sent,['PAUSE','STAGE','PROMOTE']);
const safe=setup();
await safe.call();safe.tick();equal((await safe.call()).status,'WINDOW_NOT_AUTHORIZED');
equal((await safe.call(true)).status,'ABORTED_LEGACY_RESUMED');equal(safe.sent,['PAUSE','RECOVER_LEGACY']);
const undo=setup();
await undo.call();await undo.call();
undo.drift({releaseRollbackReady:false});
equal(await undo.call(true),{status:'PRECONDITION_MISSING',step:'ROLLBACK_STAGE'});
equal(undo.sent,['PAUSE','STAGE']);
undo.drift(null);undo.lose('ROLLBACK_STAGE');
equal(await undo.call(true),{status:'HOLD_UNSETTLED',step:'ROLLBACK_STAGE'});
undo.drift({legacyDeploymentAndEditorVerified:false});
equal(await undo.call(),{status:'HOLD_UNSETTLED',step:'ROLLBACK_STAGE'});
undo.drift(null);
equal(await undo.call(),{status:'STEP_CONFIRMED',step:'ROLLBACK_STAGE'});
equal(undo.journal().aborting,true);
equal(await undo.call(),{status:'ABORTED_LEGACY_RESUMED',step:'RECOVER_LEGACY'});
equal(undo.sent,['PAUSE','STAGE','ROLLBACK_STAGE','RECOVER_LEGACY']);
const uncertainStage=setup();
await uncertainStage.call();uncertainStage.lose('STAGE');
equal((await uncertainStage.call()).status,'HOLD_UNSETTLED');
uncertainStage.hide('STAGE');
equal((await uncertainStage.call(true)).status,'HOLD_UNSETTLED');
uncertainStage.hide(null);
equal(await uncertainStage.call(),{status:'STEP_CONFIRMED',step:'STAGE'});
equal(await uncertainStage.call(),{status:'STEP_CONFIRMED',step:'ROLLBACK_STAGE'});
equal(await uncertainStage.call(),{status:'ABORTED_LEGACY_RESUMED',step:'RECOVER_LEGACY'});
equal(uncertainStage.sent,['PAUSE','STAGE','ROLLBACK_STAGE','RECOVER_LEGACY']);
for(const stepName of ['REOPEN','RECOVER_LEGACY']){
 const t=setup();
 await t.call();
 if(stepName==='REOPEN'){await t.call();await t.call();}
 const observed=t.observe();
 const receipt=observed.unlockReceipt,[first,last]=receipt.samples;
 for(const patch of [
  {unlockReceipt:undefined},
  {unlockReceipt:{...receipt,source:'BROWSER_CLICK'}},
  {unlockReceipt:{...receipt,window:'different-maintenance-window'}},
  {unlockReceipt:{...receipt,actionAt:first.at}},
  {unlockReceipt:{...receipt,samples:[first,{...last,at:first.at+1}]}},
  {unlockReceipt:{...receipt,samples:[first,{...last,files:[last.files[0],last.files[0]]}]}},
  {unlockReceipt:{...receipt,samples:[first,{...last,files:[last.files[0],{...last.files[1],locked:true,lockedAt:last.at}]}]}},
  {unlockReceipt:{...receipt,samples:[first,{...last,files:[last.files[0],{...last.files[1],canModifyContent:false}]}]}},
 ]){
  t.drift(patch);
  equal(await t.call(stepName==='RECOVER_LEGACY'),{status:'PRECONDITION_MISSING',step:stepName});
  equal(t.sent.includes(stepName),false);
 }
 t.drift(null);
 equal(await t.call(stepName==='RECOVER_LEGACY'),stepName==='REOPEN'?
  {status:'STEP_CONFIRMED',step:stepName}:{status:'ABORTED_LEGACY_RESUMED',step:stepName});
}
{
 const t=setup().c;
 function reader(mode='ok'){
  let time=epoch,calls=0;
  const r=createSnapshotUnlockReader({activeFile:t.oldStore,candidateFile:t.newStore,window:t.window,driveToken:'fixture-only',
   clock:()=>time,wait:async ms=>{time+=mode==='short'?100:ms;},fetchImpl:async(uri,opts)=>{
    calls++; assert.equal(uri.origin,'https://www.googleapis.com'); assert.equal(opts.method,'GET');
    const file=uri.pathname.split('/').at(-1);
    assert.ok([t.oldStore,t.newStore].includes(file));
    const rs=(mode==='lag'&&calls===4)?[{readOnly:true}]:[];
    return {ok:mode!=='denied',json:async()=>({id:file,contentRestrictions:rs,capabilities:{canModifyContent:mode!=='modify-denied'}})};
   }});
  return {r,count:()=>calls};
 }
 const input={actionAt:epoch-2000,expectedWindow:t.window};
 const good=reader(); equal((await good.r(input)).samples.length,2); equal(good.count(),4);
 const wrong=reader(); await assert.rejects(wrong.r({...input,expectedWindow:'wrong'}),/WINDOW/); equal(wrong.count(),0);
 for(const [mode,error] of [['lag',/NOT_SETTLED/],['denied',/PROVIDER_DENIED/],['short',/STALE/],['modify-denied',/NOT_SETTLED/]])
  await assert.rejects(reader(mode).r(input),error);
}
const refusal=setup();
refusal.drift({recoveryControlReady:false});
equal((await refusal.call()).status,'PRECONDITION_MISSING');equal(refusal.sent,[]);
const stale=setup();
stale.drift({at:epoch-16000});
equal((await stale.call()).status,'LIVE_EVIDENCE_UNVERIFIED');equal(stale.sent,[]);
const second=setup('snapshot-new-scope-window',12);
assert.notEqual(bind(f.c),bind(second.c));
equal((await second.call()).status,'STEP_CONFIRMED');
const concurrent=setup();
await Promise.all([concurrent.call(),concurrent.call()]);
equal(concurrent.sent,['PAUSE']);
console.log(JSON.stringify({assertions,providerWrites:0,scenarios:['normal','lost response','safe recovery','missing recovery','stale data','new scope','parallel starts']}));

// Test the exact pinned GAS candidate, not just the maintenance orchestrator.
const {prepareCloseQueueRelease}=await import('./prepare-gas9319-close-queue-release.mjs');
const {checkSnapshotPromotionConsoleReview}=await import('./snapshot-storage-cutover-review.mjs');
equal(checkSnapshotPromotionConsoleReview(prepareCloseQueueRelease().candidate).productionWrites,0);
