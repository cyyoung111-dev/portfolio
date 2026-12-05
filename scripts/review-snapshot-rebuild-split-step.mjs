// Offline review coordinator. No live adapter, RPC, deployment, or storage is bound here.
const HASH = /^[a-f0-9]{64}$/;
const hash = v => typeof v === 'string' && HASH.test(v);
const day = v => {
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
};
const keys=['ledgerHash','sourceHash','preimageHash','expectedHash'];
function validKey(s){return s&&day(s.date)&&keys.every(k=>hash(s[k]));}
function nextDay(s){
  return new Date(Date.parse(s+'T00:00:00Z')+86400000).toISOString().slice(0,10);
}
function matches(state,proof){
  return state.date===proof?.date && proof.scope==='ONE_DATE' &&
    proof.ledgerHash===state.ledgerHash && proof.sourceHash===state.sourceHash &&
    proof.expectedHash===state.expectedHash;
}
function verifiedProof(p){
  return p?.officialSourcesVerified===true && p.protectedRowsClear===true &&
    p.noDuplicateKeys===true && p.noSourceErrors===true;
}
function verifiedState(s,date){
  return validKey(s)&&s.date===date && (s.phase==='PREPARED'||s.phase==='APPLYING');
}
const stagingReasons=new Set(['WRITE_PRE_BACKUP_WINDOW_EXPIRED','WRITE_POST_BACKUP_WINDOW_EXPIRED','SNAPSHOT_BACKUP_ROW_LIMIT']);
const pending=reason=>({status:'PENDING',reason,advanced:false});

/**
 * Review-only, one queue-frontier date per invocation.
 * Adapter must serialize under the portfolio writer lock and verify raw financial
 * revisions (not just property counters). prepareWrite makes an in-memory plan
 * bound to the same hashes. Before-write backup, verified old values, an atomic
 * CAS write, and an independently fetched readback are mandatory adapter work.
 * Journal metadata contains hashes only; it is not a permit to write.
 */
export async function reviewSplitSnapshotStep({io,now=Date.now,startedAt=now()}={}){
  if(!Number.isFinite(startedAt)||!io) return pending('INVALID_CONTEXT');
  const within=ms=>{const current=now();return Number.isFinite(current)&&current>=startedAt&&current-startedAt<ms;};
  try {
    return await io.withExclusive(async lock=>{
      if(lock?.verified!==true||!within(180000)) return pending('LOCK_OR_TIME_UNVERIFIED');
      const q=await io.readFrontier(lock);
      if(q?.verified!==true||q.ledgerWriteUnverified!==false||!day(q.date)) return pending('FRONTIER_UNVERIFIED');
      const date=q.date;
      const state=await io.readCheckpoint(lock);
      if(state!==null && state.phase==='PREPARED' && validKey(state) && state.date!==date){
        if(!await io.saveCheckpointCas(lock,state,null))return pending('CHECKPOINT_NOT_VERIFIED');
        return pending('PREPARED_INVALIDATED');
      }
      if(state!==null&&!verifiedState(state,date)){
        // A lost or malformed APPLYING marker must not be overwritten by a
        // new attempt. A separately reviewed operator workflow can reconcile it.
        return pending('CHECKPOINT_SCOPE_UNVERIFIED');
      }
      if(state===null){
        const proof=await io.inspectDate(lock,date);
        if(!within(330000)||!validKey(proof)||proof.date!==date||proof.scope!=='ONE_DATE'||
           !verifiedProof(proof)) return pending('DATE_PROOF_UNAVAILABLE');
        const fence=await io.readFence(lock,date);
        if(!within(340000)||fence?.readVerified!==true||!matches(proof,fence)||fence?.snapshotHash!==proof.preimageHash)
          return pending('INPUT_CHANGED_DURING_CHECK');
        const checkpoint={date,phase:'PREPARED',ledgerHash:proof.ledgerHash,sourceHash:proof.sourceHash,
          preimageHash:proof.preimageHash,expectedHash:proof.expectedHash};
        if(!await io.saveCheckpointCas(lock,null,checkpoint)) return pending('CHECKPOINT_NOT_VERIFIED');
        return pending('PREPARED_NEXT_INVOCATION');
      }
      const fence=await io.readFence(lock,date);
      if(!within(180000)||!fence||fence.readVerified!==true) return pending('FENCE_NOT_VERIFIED');
      if(!matches(state,fence)){
        if(state.phase==='APPLYING') return pending('APPLY_STATUS_UNCERTAIN_SOURCE_CHANGED');
        if(fence.date!==date||fence.scope!=='ONE_DATE'||!hash(fence.ledgerHash)||
           !hash(fence.sourceHash)||!hash(fence.expectedHash))return pending('FENCE_NOT_VERIFIED');
        if(!await io.saveCheckpointCas(lock,state,null))return pending('CHECKPOINT_NOT_VERIFIED');
        return pending('PREPARED_INVALIDATED');
      }
      if(fence.snapshotHash===state.expectedHash &&
         (state.phase==='APPLYING'||state.preimageHash===state.expectedHash)){
        const result=await io.readbackIndependent(lock,date);
        if(!within(330000)||!matches(state,result)||!verifiedProof(result)||
           result?.readVerified!==true||result?.snapshotHash!==state.expectedHash)
          return pending('INDEPENDENT_READBACK_UNVERIFIED');
        const following=nextDay(date);
        // Compare frontier and checkpoint, then advance this one day only.
        // The adapter must reconcile any interrupted cursor/checkpoint cleanup without skipping.
        if(!await io.advanceCas(lock,state,date,following,result))return pending('CURSOR_CAS_NOT_VERIFIED');
        return {status:'ADVANCED_ONE',date,following,advanced:true};
      }
      if(state.phase==='APPLYING') return pending('APPLY_STATUS_UNCERTAIN_NO_RETRY');
      if(fence.snapshotHash!==state.preimageHash){
        if(!hash(fence.snapshotHash))return pending('FENCE_NOT_VERIFIED');
        if(!await io.saveCheckpointCas(lock,state,null))return pending('CHECKPOINT_NOT_VERIFIED');
        return pending('PREIMAGE_CHANGED');
      }
      const plan=await io.prepareWrite(lock,date,state);
      if(!within(240000)||!matches(state,plan)||!verifiedProof(plan)||plan?.snapshotHash!==state.preimageHash)
        return pending('WRITE_PLAN_NOT_VERIFIED_IN_WINDOW');
      // Backup and all potentially slow pre-send checks occur before APPLYING.
      // A shutdown during staging cannot leave an unattempted write journal.
      const staged=await io.stageWriteBeforeSend(lock,date,state,plan);
      if(staged?.ready!==true)
        return pending(stagingReasons.has(staged?.reason)?staged.reason:'WRITE_STAGE_NOT_VERIFIED');
      const inSendWindow=()=>within(235000)&&Number.isFinite(staged.sendBefore)&&now()<staged.sendBefore;
      if(!inSendWindow())return pending('WRITE_WINDOW_EXPIRED_BEFORE_SEND');
      const applying={...state,phase:'APPLYING'};
      if(!await io.saveCheckpointCas(lock,state,applying))return pending('CHECKPOINT_NOT_VERIFIED');
      // Diff application cannot be tried twice after an uncertain reply.
      // No fallback write from this coordinator; preservation takes priority.
      if(!inSendWindow()){
        // This invocation has not called the writer. Restore PREPARED only
        // by verified CAS; do not undo any checkpoint from a different run.
        if(!await io.saveCheckpointCas(lock,applying,state))return pending('APPLY_STATUS_UNCERTAIN_NO_RETRY');
        return pending('WRITE_WINDOW_EXPIRED_BEFORE_SEND');
      }
      await io.sendStagedWriteCas(lock,date,applying,staged);
      return pending('AWAIT_INDEPENDENT_READBACK');
    });
  } catch {
    // Do not expose ledger values, provider error bodies, or credentials.
    return pending('REVIEW_STEP_UNVERIFIED');
  }
}
