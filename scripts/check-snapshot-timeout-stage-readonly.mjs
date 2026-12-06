import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {classifySnapshotTimeoutStage as classify, reviewSnapshotTimeoutOnce as once,
 REVIEWED_RELEASE_BLOB, REVIEWED_VERSION} from './review-snapshot-timeout-stage-readonly.mjs';

const {candidate}=prepareCloseQueueRelease();
assert.equal(createHash('sha1').update('blob '+Buffer.byteLength(candidate)+'\0').update(candidate).digest('hex'),REVIEWED_RELEASE_BLOB);
assert(candidate.includes('tradeSnapshotWorkerLastResult: tradeSnapshotWorkerLastResult'));
assert(candidate.includes("return jsonOk({ automation: _getAutomationStatusData(), gasVersion: '"+REVIEWED_VERSION+"' })"));
assert(candidate.includes("phase:result.status === 'RUNNING' ? (result.phase || 'ENTRY') : ''"));
assert(candidate.includes("runStartedAt:result.runStartedAt || ''"));
const make=(phase='DATE_SOURCE_COLLECTION')=>({
 execution:{source:'APPS_SCRIPT_EXECUTIONS_UI',functionName:'runPendingTradeSnapshotRebuild',
  triggerType:'TIME_DRIVEN',terminalStatus:'TIMED_OUT',startedAt:'2026-11-02T03:02:20.000Z',durationMs:360778},
 checkedAt:'2026-11-02T03:15:00.000Z',
 reply:{status:'ok',gasVersion:REVIEWED_VERSION,automation:{gasVersion:REVIEWED_VERSION,
  helperSecret:'NOT_FOR_OUTPUT',tradeSnapshotWorkerLastResult:{status:'RUNNING',phase,
   runStartedAt:'2026-11-02T03:02:20.923Z',at:'2026-11-02T03:05:50.002Z',blockedDate:'NOT_FOR_OUTPUT'}}},
});
const heartbeat=x=>x.reply.automation.tradeSnapshotWorkerLastResult;
let count=0;
for(const [phases,zone] of [
 [['ENTRY','LEDGER_FINGERPRINT','QUEUE_READ','DATE_DISCOVERY','DATE_SOURCE_COLLECTION'],'BEFORE_1557_FAST_PATH'],
 [['DATE_DISCOVERY_COMPLETE'],'AT_DISCOVERY_BOUNDARY'],
 [['DATE_DIAGNOSTIC'],'AFTER_DISCOVERY_DATE_WORK'],
 [['DATE_PRECHECK','DATE_PRECHECK_COMPLETE','DATE_REBUILD','DATE_REBUILD_COMPLETE',
   'DATE_FAILURE_RECHECK','DATE_FAILURE_RECHECK_COMPLETE','DATE_POSTCHECK','DATE_POSTCHECK_COMPLETE'],'DATE_WORK_ROUTE_UNRESOLVED'],
 [['CURSOR_COMMIT'],'CURSOR_COMMIT'],[['DEFERRED_RETRY'],'DEFERRED_RETRY'],
]){
 for(const phase of phases){
  assert(candidate.includes("('"+phase+"'"),'9.319 must write '+phase);
  const r=classify(make(phase));
  assert.deepEqual(r,{status:'MATCHED_TIMEOUT_HEARTBEAT',lastPhase:phase,runStartedAt:'2026-11-02T03:02:20.923Z',zone});
  count++;
 }
}
for(const [mutate,reason] of [
 [x=>{x.execution.terminalStatus='COMPLETED';},'EXECUTION_EVIDENCE_INVALID'],
 [x=>{x.execution.functionName='other';},'EXECUTION_EVIDENCE_INVALID'],
 [x=>{x.execution.triggerType='EDITOR';},'EXECUTION_EVIDENCE_INVALID'],
 [x=>{x.execution.startedAt='2026-02-30T00:00:00.000Z';},'EXECUTION_EVIDENCE_INVALID'],
 [x=>{x.execution.durationMs=190001;},'EXECUTION_EVIDENCE_INVALID'],
 [x=>{x.checkedAt='2026-11-02T03:08:20.000Z';},'EXECUTION_NOT_YET_TERMINAL'],
 [x=>{x.reply=null;},'STATUS_REPLY_UNVERIFIED'],
 [x=>{x.reply.status='error';},'STATUS_REPLY_UNVERIFIED'],
 [x=>{x.reply.gasVersion='9.321';},'GAS_VERSION_MISMATCH'],
 [x=>{x.reply.automation.gasVersion='9.320';},'GAS_VERSION_MISMATCH'],
 [x=>{delete x.reply.automation.tradeSnapshotWorkerLastResult;},'NO_MATCHABLE_HEARTBEAT'],
 [x=>{heartbeat(x).status='COMPLETED';},'NO_MATCHABLE_HEARTBEAT'],
 [x=>{heartbeat(x).runStartedAt='';},'HEARTBEAT_TIME_INVALID'],
 [x=>{heartbeat(x).at='2026-11-02T12:05:50+09:00';},'HEARTBEAT_TIME_INVALID'],
 [x=>{heartbeat(x).runStartedAt='2026-11-02T02:02:20.923Z';},'DIFFERENT_EXECUTION'],
 [x=>{heartbeat(x).runStartedAt='2026-11-02T03:02:35.001Z';},'DIFFERENT_EXECUTION'],
 [x=>{heartbeat(x).runStartedAt='2026-11-02T04:02:20.923Z';},'HEARTBEAT_OVERWRITTEN_BY_LATER_RUN'],
 [x=>{heartbeat(x).at='2026-11-02T03:02:20.100Z';},'HEARTBEAT_OUTSIDE_EXECUTION'],
 [x=>{heartbeat(x).at='2026-11-02T03:08:21.778Z';},'HEARTBEAT_OUTSIDE_EXECUTION'],
 [x=>{heartbeat(x).phase='NOT_FOR_OUTPUT';},'HEARTBEAT_PHASE_UNKNOWN'],
]){
 const x=make();mutate(x);const r=classify(x);
 assert.deepEqual(r,{status:'UNRESOLVED',reason});count++;
}
for(const reply of [make().reply,null,new Error('NOT_FOR_OUTPUT')]){
 let calls=0;
 const r=await once({...make(),async readFixture(action) {
  assert.equal(action,'getAutomationStatus');calls++;
  if(reply instanceof Error)throw reply;
  return reply;
 }});
 assert.equal(calls,1);
 assert(!JSON.stringify(r).includes('NOT_FOR_OUTPUT'));
 assert.equal(r.status,reply&&!(reply instanceof Error)?'MATCHED_TIMEOUT_HEARTBEAT':'UNRESOLVED');
 count++;
}
assert.deepEqual(await once(make()),{status:'UNRESOLVED',reason:'NO_ISOLATED_READER'});count++;
console.log('Read-only worker timeout stage review: '+count+' isolated cases passed.');
