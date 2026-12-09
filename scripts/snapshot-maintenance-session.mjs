import {createHash} from 'node:crypto';

const order=['PAUSE','STAGE','PROMOTE','REOPEN','VERIFY'];
const hex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{15,180}$/.test(v);
const all=(...flags)=>flags.every(x=>x===true);

export function bindSnapshotSession(c){
  if(![c?.window,c?.project,c?.deployment,c?.oldStore,c?.newStore,c?.backup].every(id)||
     new Set([c.oldStore,c.newStore,c.backup]).size!==3||
     ![c.source,c.scope,c.data,c.release].every(hex)||!Number.isSafeInteger(c.rows)||c.rows<1||
     !Number.isSafeInteger(c.generation)||c.generation<0||c.generation>=Number.MAX_SAFE_INTEGER||
     !Number.isSafeInteger(c.approvedAt)||!Number.isSafeInteger(c.expiresAt)||
     c.expiresAt<=c.approvedAt)
    throw Error('SNAPSHOT_SESSION_INVALID_BINDING');
  return hash([c.window,c.project,c.deployment,c.oldStore,c.newStore,c.backup,
    c.source,c.scope,c.data,c.release,c.rows,c.generation,c.approvedAt,c.expiresAt]);
}

// A release of a file lock can be visible in Drive UI before API readback
// converges. Never reopen writes from a click acknowledgement or cached state.
function providerUnlockConfirmed(e,c,now){
 const receipt=e?.unlockReceipt;
 if(receipt?.source!=='DRIVE_FILES_GET'||receipt.window!==c.window||
    !Number.isSafeInteger(receipt.actionAt)||!Number.isSafeInteger(e.barrierAt)||
    e.barrierAt<c.approvedAt||receipt.actionAt<e.barrierAt||
    !Array.isArray(receipt.samples)||receipt.samples.length!==2)return false;
 const [first,last]=receipt.samples;
 if(!Number.isSafeInteger(first?.at)||!Number.isSafeInteger(last?.at)||
    first.at<=receipt.actionAt||last.at-first.at<1000||
    last.at>e.at||last.at>now||now-last.at>10000)return false;
 return [first,last].every(s=>Array.isArray(s.files)&&s.files.length===2&&
   [c.oldStore,c.newStore].every(id=>s.files.filter(f=>f?.id===id&&f.locked===false&&
    f.lockedAt===null&&f.canModifyContent===true).length===1));
}

// A protected caller supplies real runtime adapters and a durable CAS journal.
// This module does not interpret browser text, grant approval, or call a service directly.
export async function advanceSnapshotSession({config:c,journal,live,clock=Date.now,abort=false}={}){
 const binding=bindSnapshotSession(c);
 const ret=(status,step=null)=>({status,step});
 const fresh=(t,now)=>Number.isSafeInteger(t)&&t<=now&&now-t<=15000;
 let state=await journal.read(c.window);
 const stepIndex=state?.stepIndex??0;
 const aborting=abort||state?.aborting===true;
 const recoveryStep=stepIndex===2?'ROLLBACK_STAGE':'RECOVER_LEGACY';
 const stage=state?.pending?.stage??(aborting?recoveryStep:order[stepIndex]);
 const isRecovery=step=>['ROLLBACK_STAGE','RECOVER_LEGACY'].includes(step);
 const applied=(stage,e)=>{
   const common=e?.project===c.project&&e.deployment===c.deployment;
   if(!common)return false;
   const old=e.store===c.oldStore&&e.generation===c.generation;
   const next=e.store===c.newStore&&e.generation===c.generation+1;
   if(stage==='PAUSE')return old&&e.gate==='DRAINING'&&e.pauseAccepted===true;
   if(stage==='STAGE')return old&&e.gate==='DRAINING'&&e.activeWriters===0&&
     all(e.sameReleaseOnEditAndWeb,e.noticeShowsPaused)&&e.sourceSha===c.release;
   if(stage==='PROMOTE')return next&&e.gate==='DRAINING'&&e.activeWriters===0&&
     all(e.sameReleaseOnEditAndWeb,e.immutableBackupMatched,e.correctedReadbackMatched)&&e.dataSha===c.data;
   if(stage==='REOPEN')return next&&e.gate==='OPEN'&&all(e.noticeShowsReopened,e.readbackMatches)&&e.dataSha===c.data;
   if(stage==='ROLLBACK_STAGE')return old&&e.gate==='DRAINING'&&e.activeWriters===0&&
     all(e.bothFilesLocked,e.legacyReleaseRestored,e.legacyDeploymentAndEditorVerified)&&e.preimageSha===c.source;
   if(stage==='RECOVER_LEGACY')return old&&e.gate==='OPEN'&&
     all(e.originalIntact,e.rollbackConfirmed,e.noticeShowsReopened,e.legacyDeploymentAndEditorVerified)&&
     e.preimageSha===c.source;
   return false;
 };
 const identify=(step,rev)=>hash([binding,step,rev]);
 if(state&&(state.binding!==binding||!Number.isSafeInteger(state.rev)||state.rev<1||
      !Number.isSafeInteger(state.stepIndex)||state.stepIndex<0||state.stepIndex>order.length||
      typeof state.done!=='boolean'||(state.done&&state.pending)||
      (state.pending&&(![order[stepIndex],recoveryStep].includes(state.pending.stage)||
        (state.pending.claimRev!==undefined&&(!Number.isSafeInteger(state.pending.claimRev)||
          state.pending.claimRev<1||state.pending.claimRev>state.rev))||
        state.pending.op!==identify(state.pending.stage,state.pending.claimRev??state.rev)))))
   return ret('JOURNAL_MISMATCH');
 if(state?.done)return ret(state.outcome);
 if(abort&&state?.pending&&state.aborting!==true){
   const held={...state,rev:state.rev+1,aborting:true,
     pending:{...state.pending,claimRev:state.pending.claimRev??state.rev}};
   if(await journal.compareAndSet(c.window,state.rev,held)!==true)return ret('JOURNAL_RACE',stage);
   state=held;
 }
 if(aborting&&!state?.pending&&(stepIndex===0||stepIndex>=3))
   return ret('SAFE_LEGACY_RECOVERY_UNAVAILABLE',stage);
 async function observe(step,expectedOp=null){
   const e=await live.observe({step,binding,window:c.window,expectedOp});
   const now=clock();
   if(!fresh(e?.at,now)||e.binding!==binding||e.window!==c.window||
      e.project!==c.project||e.deployment!==c.deployment||
      (expectedOp!==null&&e.op!==expectedOp))return null;
   return e;
 }
 async function finish(previous,doneIndex,outcome=null){
   const next={binding,rev:previous.rev+1,stepIndex:doneIndex,done:outcome!==null,outcome,pending:null,
     aborting:previous.aborting===true,lastOp:previous.pending?.op??null};
   return await journal.compareAndSet(c.window,previous.rev,next)===true;
 }
 async function reconcile(pending){
   const e=await observe(pending.pending.stage,pending.pending.op);
   // Missing, negative or incomplete observation is not authority to reissue an undefined operation.
   if(!e||e.receiptSettled!==true||!applied(pending.pending.stage,e))return ret('HOLD_UNSETTLED',pending.pending.stage);
   const recovered=pending.pending.stage==='RECOVER_LEGACY';
   const nextIndex=pending.pending.stage==='ROLLBACK_STAGE'?1:stepIndex+(recovered?0:1);
   if(!await finish(pending,nextIndex,recovered?'ABORTED_LEGACY_RESUMED':null))return ret('JOURNAL_RACE');
   return ret(recovered?'ABORTED_LEGACY_RESUMED':'STEP_CONFIRMED',pending.pending.stage);
 }
 if(state?.pending)return reconcile(state);
 const e=await observe(stage), now=clock();
 if(!e)return ret('LIVE_EVIDENCE_UNVERIFIED',stage);
 const priorFiles=e.store===c.oldStore&&e.generation===c.generation;
 const nextFiles=e.store===c.newStore&&e.generation===c.generation+1;
 if(stage==='VERIFY'){
   // A verified normal save must post-date the specific reopen; no fabricated write or financial mutation.
   // Apps Script may relabel historical runs with a deployment's current version.
   // Require the code marker from the actual run and its independent storage readback.
   if(!nextFiles||e.gate!=='OPEN'||!all(e.noticeShowsReopened,e.appReadMatches,e.automaticSaveMatched)||
      !Number.isSafeInteger(e.reopenedAt)||!Number.isSafeInteger(e.saveAt)||
      e.saveAt<=e.reopenedAt||e.saveAt>now||!state.lastOp||e.reopenOp!==state.lastOp||e.savedStore!==c.newStore||
      e.saveEvidence!=='EXECUTION_LOG_AND_STORAGE_READBACK'||e.saveSourceSha!==c.release)
     return ret('AWAIT_AUTOMATIC_SAVE_EVIDENCE',stage);
   return ret(await finish(state,5,'OPERATING_VERIFIED')?'OPERATING_VERIFIED':'JOURNAL_RACE',stage);
 }
 if(!isRecovery(stage)&&(now<c.approvedAt||now>=c.expiresAt||!all(e.approvalCurrent,e.exclusiveLeaseHeld)))
   return ret('WINDOW_NOT_AUTHORIZED',stage);
 const drained=e.gate==='DRAINING'&&e.activeWriters===0&&e.drainVerified===true;
 const ready={
   PAUSE:priorFiles&&e.gate==='OPEN'&&all(e.singleOperatingDeployment,e.pauseControlReady,e.recoveryControlReady,e.noticeControlReady,e.recoveryBackupReadback),
   STAGE:priorFiles&&drained&&all(e.bothFilesLocked,e.sourceAndBackupMatched,e.storageReleaseReady),
   PROMOTE:priorFiles&&drained&&all(e.bothFilesLocked,e.sourceAndBackupMatched,e.sameReleaseOnEditAndWeb,e.noticeShowsPaused)&&e.sourceSha===c.release,
   REOPEN:nextFiles&&drained&&providerUnlockConfirmed(e,c,now)&&all(e.dataReadbackMatched,e.rollbackBackupPresent,e.targetUnlocked,e.oldFileRestoredExpected,e.promotionSealed)&&e.dataSha===c.data,
   ROLLBACK_STAGE:priorFiles&&drained&&
     all(e.recoveryLeaseHeld,e.releaseRollbackReady,e.sameReleaseOnEditAndWeb,e.bothFilesLocked,
       e.noPromotionIntent,e.noCapabilityIssued)&&e.sourceSha===c.release&&e.preimageSha===c.source,
   RECOVER_LEGACY:priorFiles&&drained&&providerUnlockConfirmed(e,c,now)&&all(e.recoveryControlReady,e.recoveryLeaseHeld,e.exactPreimageTwice,
     e.noPromotionIntent,e.noCapabilityIssued,e.bothLocksCanBeRestored,e.legacyDeploymentAndEditorVerified)&&e.preimageSha===c.source,
 }[stage];
 if(!ready)return ret('PRECONDITION_MISSING',stage);
 const rev=(state?.rev??0)+1;
 const pending={binding,rev,stepIndex,done:false,outcome:null,aborting:aborting||isRecovery(stage),
   pending:{stage,op:identify(stage,rev)},lastOp:state?.lastOp??null};
 if(await journal.compareAndSet(c.window,rev-1,pending)!==true)return ret('CLAIM_NOT_VERIFIED',stage);
 // A transport error after sending is intentionally not "failed" or replayable.
 const atDispatch=clock();
 if(!fresh(e.at,atDispatch)||(!isRecovery(stage)&&atDispatch>=c.expiresAt)||
    (['REOPEN','RECOVER_LEGACY'].includes(stage)&&!providerUnlockConfirmed(e,c,atDispatch))){
   // No service request was sent. Safely release only this exact claim; a
   // conflicting update stays held for independent journal observation.
   const released={...pending,rev:pending.rev+1,pending:null};
   return ret(await journal.compareAndSet(c.window,pending.rev,released)===true?
     'RECHECK_BEFORE_DISPATCH':'CLAIM_RELEASE_UNVERIFIED',stage);
 }
 try { await live.execute({step:stage,binding,window:c.window,op:pending.pending.op,observedAt:e.at}); }
 catch { return ret('HOLD_UNSETTLED',stage); }
 return reconcile(pending);
}
