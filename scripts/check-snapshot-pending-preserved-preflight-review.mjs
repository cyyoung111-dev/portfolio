import assert from 'node:assert/strict';
import {assessPreservePendingSnapshotFixture as assess,preparePreservationCandidateEvidence as source} from './assess-snapshot-pending-preserved-preflight-review.mjs';

const m=source(), date='2026-12-06', now=Date.parse(date+'T00:00:00.000Z');
const h=s=>s.repeat(64);
const q=(from='2026-01-12',updatedAt='2026-12-05T23:58:00.000Z')=>JSON.stringify({from,updatedAt});
function fixture(){
 const before={
  kind:'SYNTHETIC_FROZEN_WINDOW_SAMPLE',captureScope:'FIXTURE_ONLY',observedAt:now-60000,subjectBinding:h('a'),
  project:{publishedNumber:376,publishedSource:m.rollbackSource,editorSource:m.rollbackSource,proposedSource:m.reviewCandidate,
   publishedManifest:h('b'),editorManifest:h('c'),proposedManifest:h('c'),expectedManifestPairVerified:true,
   projectFileScopeVerified:true,rollbackArtifactVerified:true},
  triggers:{ownerInventoryHash:h('d'),scheduledWorkerCount:1,allRelevantActorsVerified:true,existingClockHandlerVerified:true},
  writers:{mode:'OPEN',activeCount:0,repairAuthorized:false,unresolvedExecutionCount:0,retirementCandidates:0,runningProcessCount:0,generation:14},
  window:{fenceBinding:h('e'),manualEditorsExcluded:true,scheduledWritersExcluded:true,editorMountPublishPathFenced:true,notAfter:now+30000},
  guards:{activationFlag:null,legacyObserverFlag:null,recheckReceipt:null,splitCheckpoint:null,splitPermit:null},
  queue:{pendingRaw:q(),displayedFrom:'2026-01-12',deferredRaw:null,deferredCount:0,separatePendingCount:0,
   workerRuntimeState:'NOT_RUNNING',closeStage:'COMPLETE',fundState:'DONE'},
  data:{ledgerVerified:true,ledgerHash:h('1'),snapshotHash:h('2'),backupRegistryHash:h('3'),automationRevisionHash:h('4'),sourceRevisionHash:h('5')}
 };
 return {before,after:{...structuredClone(before),observedAt:now-1000},today:date,now,fixtureOnly:true};
}
let cases=0;
function check(edit,reason,stage){
 const f=fixture();edit(f);
 const unchanged=structuredClone(f),r=assess(f);
 assert.deepEqual(f,unchanged);
 assert.equal(r.status,'BLOCKED');assert.equal(r.reason,reason);
 if(stage)assert.equal(r.stage,stage);
 for(const k of ['publishAuthorized','activationAuthorized','releaseReady'])assert.equal(r[k],false,k);
 for(const k of ['queueWrites','financeWrites','gasWrites','triggerChanges'])assert.equal(r[k],0,k);
 assert(!JSON.stringify(r).includes('UNTRUSTED-DATA-EXAMPLE'));cases++;
}
{
 const f=fixture(),r=assess(f);
 assert.equal(r.status,'PRESERVED_IN_FIXTURE');
 assert.equal(r.pendingFrom,'2026-01-12');assert.equal(r.queueEvidence,'EXACT_SYNTHETIC_RAW_MATCH');
 assert.deepEqual(f.before.queue,f.after.queue);
 for(const k of ['publishAuthorized','activationAuthorized','releaseReady'])assert.equal(r[k],false);
 assert.equal(r.queueWrites,0);
 assert.equal(m.defaultDisabled,true);assert.equal(m.currentPublisherRejectsCandidate,true);
 cases++;
}
check(f=>{f.fixtureOnly=false;},'LIVE_ADAPTER_NOT_IMPLEMENTED');
check(f=>{f.today='2026-02-30';},'FIXTURE_WINDOW_UNVERIFIED');
check(f=>{f.before=null;},'SAMPLE_EXPIRED_OR_OUT_OF_ORDER');
check(f=>{f.before.observedAt=now-120001;},'SAMPLE_EXPIRED_OR_OUT_OF_ORDER');
check(f=>{f.after.observedAt=now+1;},'SAMPLE_EXPIRED_OR_OUT_OF_ORDER');
check(f=>{f.after.observedAt=f.before.observedAt;},'SAMPLE_EXPIRED_OR_OUT_OF_ORDER');
check(f=>{f.after.window.notAfter=now;},'SAMPLE_EXPIRED_OR_OUT_OF_ORDER');
check(f=>{f.after.captureScope='PRODUCTION';},'FIXTURE_SAMPLE_UNVERIFIED','LAST_CAPTURE');
check(f=>{f.before.subjectBinding='UNTRUSTED-DATA-EXAMPLE';},'FIXTURE_SAMPLE_UNVERIFIED','FIRST_CAPTURE');
for(const [key,value] of Object.entries({publishedNumber:377,publishedSource:m.reviewCandidate,
 editorSource:m.reviewCandidate,proposedSource:m.rollbackSource,proposedManifest:h('f'),publishedManifest:'unknown',
 expectedManifestPairVerified:false,projectFileScopeVerified:false,rollbackArtifactVerified:false}))
 check(f=>{f.before.project[key]=value;},'SOURCE_MANIFEST_OR_ROLLBACK_UNVERIFIED','FIRST_CAPTURE');
for(const [k,v] of Object.entries({scheduledWorkerCount:2,allRelevantActorsVerified:false,existingClockHandlerVerified:false,ownerInventoryHash:'unknown'}))
 check(f=>{f.after.triggers[k]=v;},'TRIGGER_OWNERSHIP_UNVERIFIED');
for(const [k,v] of Object.entries({mode:'MAINTENANCE',activeCount:1,repairAuthorized:true,unresolvedExecutionCount:1,
 retirementCandidates:1,runningProcessCount:1,generation:null}))
 check(f=>{f.after.writers[k]=v;},'WRITER_OR_TERMINAL_STATE_UNVERIFIED');
for(const k of ['manualEditorsExcluded','scheduledWritersExcluded','editorMountPublishPathFenced'])
 check(f=>{f.before.window[k]=false;},'MUTATION_WINDOW_UNVERIFIED');
for(const k of ['activationFlag','legacyObserverFlag','recheckReceipt','splitCheckpoint','splitPermit'])
 check(f=>{f.after.guards[k]='UNTRUSTED-DATA-EXAMPLE';},'PILOT_OR_RECOVERY_STATE_PRESENT_OR_UNVERIFIED');
check(f=>{delete f.after.guards.activationFlag;},'PILOT_OR_RECOVERY_STATE_PRESENT_OR_UNVERIFIED');
for(const [k,v] of Object.entries({pendingRaw:null,deferredRaw:'[]',deferredCount:1,separatePendingCount:1,
 workerRuntimeState:'STALE_RUNNING_TIMEOUT_SUSPECTED',closeStage:'PRICE',fundState:'IN_PROGRESS'}))
 check(f=>{f.after.queue[k]=v;},'QUEUE_OR_CLOSE_SCOPE_UNVERIFIED');
for(const raw of ['UNTRUSTED-DATA-EXAMPLE',q('2026-02-30'),q(date),q('2026-01-12',null),q('2026-01-12','unknown'),q('2026-01-12','2026-12-06T00:00:00.000Z'),'{"from":"2026-01-12"}',
 '{"from":"2026-01-12","updatedAt":"2026-01-31T00:00:00.000Z","extra":1}'])
 check(f=>{f.after.queue.pendingRaw=raw;},'RAW_QUEUE_UNVERIFIED');
check(f=>{f.after.queue.displayedFrom='2026-01-13';},'RAW_QUEUE_UNVERIFIED');
check(f=>{f.after.data.ledgerVerified=false;},'LEDGER_SNAPSHOT_OR_BACKUP_PROOF_UNVERIFIED');
check(f=>{delete f.before.data.snapshotHash;},'LEDGER_SNAPSHOT_OR_BACKUP_PROOF_UNVERIFIED');
check(f=>{f.after.queue.pendingRaw=q('2026-01-12','2026-12-05T23:59:00.000Z');},'CAPTURE_CHANGED');
check(f=>{f.after.queue.pendingRaw=q('2026-01-13');f.after.queue.displayedFrom='2026-01-13';},'CAPTURE_CHANGED');
for(const k of ['ledgerHash','snapshotHash','backupRegistryHash','automationRevisionHash','sourceRevisionHash'])
 check(f=>{f.after.data[k]=h('9');},'CAPTURE_CHANGED');
check(f=>{f.after.triggers.ownerInventoryHash=h('9');},'CAPTURE_CHANGED');
check(f=>{f.after.window.fenceBinding=h('9');},'CAPTURE_CHANGED');
check(f=>{f.after.writers.generation++;},'CAPTURE_CHANGED');
check(f=>{f.after.subjectBinding=h('9');},'CAPTURE_CHANGED');
console.log(JSON.stringify({fixtureCases:cases,queueWrites:0,productionReads:0,publishAuthorized:false}));
