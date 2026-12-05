// Offline review only. No transport, live data source, deployment or activation.
import {createHash} from 'node:crypto';
import {gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotMatchedPrefixReleaseReview} from './prepare-snapshot-matched-prefix-release-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const RELEASE='a0f0f73ea9c163de4b5a55d82e052b4b9e79f215';
const ROLLBACK='bb3034c4689379bb8c035fe8287e8de76fe6a829';
const RUNNER_VERSION=376;
const fenceMs=120000;
const digest=v=>createHash('sha256').update(v,'utf8').digest('hex');
const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const seq=v=>Number.isSafeInteger(v)&&v>=0;
const validDate=x=>{
 if(typeof x!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(x))return false;
 const n=Date.parse(x+'T00:00:00Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===x;
};
const validISO=x=>{
 if(typeof x!=='string'||x.length!==24)return false;
 const n=Date.parse(x);
 return Number.isFinite(n)&&new Date(n).toISOString()===x;
};
const keys=(obj,expected)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&
 Object.keys(obj).sort().join(',')===expected;
const readOnly={publishAuthorized:false,activationAuthorized:false,queueWrites:0,financeWrites:0,
 gasWrites:0,triggerChanges:0,releaseReady:false};
const report=(reason,stage,extra={})=>({mode:'ISOLATED_REHEARSAL_ONLY',status:'BLOCKED',reason,stage,...readOnly,...extra});

// Evidence is deliberately unavailable from the existing runtime status API.
// A displayed start date is NOT a digest of the raw queue. A caller may only
// furnish synthetic samples here; this module offers no production adapter.
export function preparePreservationCandidateEvidence(){
 const {candidate,manifest}=prepareSnapshotMatchedPrefixReleaseReview();
 const {candidate:rollback}=prepareCloseQueueRelease();
 if(gitBlob(candidate)!==RELEASE||gitBlob(rollback)!==ROLLBACK||
    manifest.publishAuthorized!==false||manifest.activationAuthorized!==false)
  throw Error('PRESERVATION_SOURCE_NOT_PINNED');
 try{assertGasReleaseReady(candidate);}
 catch(e){if(/^GAS_RELEASE_(UNREVIEWED_VERSION|SOURCE_NOT_APPROVED):/.test(e.message))
  return Object.freeze({reviewCandidate:RELEASE,rollbackSource:ROLLBACK,reviewVersion:'9.321',
   productionVersion:'9.319',productionNumber:RUNNER_VERSION,defaultDisabled:true,
   currentPublisherRejectsCandidate:true,...readOnly});
 throw e;}
 throw Error('PRESERVATION_PUBLISHER_FENCE_MISSING');
}

function proofPayload(sample, candidate, today){
 if(sample?.kind!=='SYNTHETIC_FROZEN_WINDOW_SAMPLE'||sample.captureScope!=='FIXTURE_ONLY'||
    !seq(sample.observedAt)||!sha(sample.subjectBinding))return {reason:'FIXTURE_SAMPLE_UNVERIFIED'};
 const p=sample.project;
 if(p?.publishedNumber!==RUNNER_VERSION||p.publishedSource!==candidate.rollbackSource||
    p.editorSource!==candidate.rollbackSource||p.proposedSource!==candidate.reviewCandidate||
    !sha(p.publishedManifest)||!sha(p.editorManifest)||p.editorManifest!==p.proposedManifest||
    p.expectedManifestPairVerified!==true||p.projectFileScopeVerified!==true||
    p.rollbackArtifactVerified!==true)return {reason:'SOURCE_MANIFEST_OR_ROLLBACK_UNVERIFIED'};
 const t=sample.triggers, w=sample.writers;
 if(!sha(t?.ownerInventoryHash)||t.scheduledWorkerCount!==1||t.allRelevantActorsVerified!==true||
    t.existingClockHandlerVerified!==true)return {reason:'TRIGGER_OWNERSHIP_UNVERIFIED'};
 if(w?.mode!=='OPEN'||w.activeCount!==0||w.repairAuthorized!==false||w.unresolvedExecutionCount!==0||
    w.retirementCandidates!==0||w.runningProcessCount!==0||!seq(w.generation))
  return {reason:'WRITER_OR_TERMINAL_STATE_UNVERIFIED'};
 // An actual reader would have to prove exclusivity across the HEAD write.
 // Two matches or a user-visible idle banner do not create that exclusivity.
 const window=sample.window;
 if(!sha(window?.fenceBinding)||window.manualEditorsExcluded!==true||window.scheduledWritersExcluded!==true||
    window.editorMountPublishPathFenced!==true||!seq(window.notAfter)||window.notAfter<=sample.observedAt)
  return {reason:'MUTATION_WINDOW_UNVERIFIED'};
 const g=sample.guards;
 if(!keys(g,'activationFlag,legacyObserverFlag,recheckReceipt,splitCheckpoint,splitPermit')||
    Object.values(g).some(x=>x!==null))return {reason:'PILOT_OR_RECOVERY_STATE_PRESENT_OR_UNVERIFIED'};
 const q=sample.queue;
 if(typeof q?.pendingRaw!=='string'||q.pendingRaw.length>600||
    q.deferredRaw!==null||q.deferredCount!==0||q.separatePendingCount!==0||
    q.workerRuntimeState!=='NOT_RUNNING'||q.closeStage!=='COMPLETE'||q.fundState!=='DONE')
  return {reason:'QUEUE_OR_CLOSE_SCOPE_UNVERIFIED'};
 let cursor;
 try{cursor=JSON.parse(q.pendingRaw);}catch{return {reason:'RAW_QUEUE_UNVERIFIED'};}
 if(!keys(cursor,'from,updatedAt')||!validDate(cursor.from)||cursor.from>=today||
    !validISO(cursor.updatedAt)||Date.parse(cursor.updatedAt)>sample.observedAt||q.displayedFrom!==cursor.from)
  return {reason:'RAW_QUEUE_UNVERIFIED'};
 const d=sample.data;
 if(d?.ledgerVerified!==true||!sha(d.ledgerHash)||!sha(d.snapshotHash)||!sha(d.backupRegistryHash)||
    !sha(d.automationRevisionHash)||!sha(d.sourceRevisionHash))
  return {reason:'LEDGER_SNAPSHOT_OR_BACKUP_PROOF_UNVERIFIED'};
 return {from:cursor.from,identity:JSON.stringify([
    sample.subjectBinding,p.publishedManifest,p.editorManifest,t.ownerInventoryHash,w.generation,window.fenceBinding,
    window.notAfter,d.ledgerHash,d.snapshotHash,d.backupRegistryHash,d.automationRevisionHash,d.sourceRevisionHash,q.pendingRaw])};
}

let localCandidateEvidence;
export function assessPreservePendingSnapshotFixture({before,after,now,today,fixtureOnly=false}={}){
 if(fixtureOnly!==true)return report('LIVE_ADAPTER_NOT_IMPLEMENTED','SCOPE');
 if(!validDate(today)||!seq(now))return report('FIXTURE_WINDOW_UNVERIFIED','SCOPE');
 let candidate;
 try{candidate=(localCandidateEvidence??=preparePreservationCandidateEvidence());}catch{return report('CANDIDATE_OR_PUBLISHER_GUARD_UNVERIFIED','SOURCE');}
 for(const s of [before,after]){
  if(!seq(s?.observedAt)||s.observedAt>now||now-s.observedAt>fenceMs)
   return report('SAMPLE_EXPIRED_OR_OUT_OF_ORDER','WINDOW');
 }
 if(before.observedAt>=after.observedAt||after.window?.notAfter<=now)
  return report('SAMPLE_EXPIRED_OR_OUT_OF_ORDER','WINDOW');
 const a=proofPayload(before,candidate,today), b=proofPayload(after,candidate,today);
 if(a.reason)return report(a.reason,'FIRST_CAPTURE');
 if(b.reason)return report(b.reason,'LAST_CAPTURE');
 if(a.identity!==b.identity)return report('CAPTURE_CHANGED','COMPARE');
 // No checkpoint or token is issued. The queue remains NONEMPTY.
 // This positive result is never authorization to deploy, mount HEAD or run pilot.
 return {mode:'ISOLATED_REHEARSAL_ONLY',status:'PRESERVED_IN_FIXTURE',reason:'NONEMPTY_QUEUE_STABLE_AND_PILOT_DISABLED',
  pendingFrom:a.from,queueEvidence:'EXACT_SYNTHETIC_RAW_MATCH',candidate:RELEASE,
  fixtureQueueDigest:digest(before.queue.pendingRaw),...readOnly};
}
