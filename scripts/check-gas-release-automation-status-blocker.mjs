import assert from 'node:assert/strict';
import {assessGas9295ReleaseState, classifyReleaseAutomationStatus} from './issue734-gas9295-release-readonly.mjs';
const expectedVersion='9.319';
const ledger={status:'ok',tradeLedgerProtocolVersion:2,ledgerRevision:'f'.repeat(64),trades:[{id:'tr_fixture111'}]};
const gate={status:'ok',gasVersion:expectedVersion,writerGate:{
 mode:'OPEN',repairAuthorized:false,activeCount:0,activeOwners:[],expiredUnconfirmedCount:0,timeoutRetirementCandidates:0
}};
const valid={gasVersion:expectedVersion,mode:'READ_ONLY',gasVersionReady:true,triggerReady:true,
 tradeLedgerWriteUnverified:false,pendingTradeSnapshotRebuildFrom:'-',
 tradeSnapshotDeferredCount:0,pendingCount:0,close:{stage:'COMPLETE'},overallStatus:'NORMAL'};
let checks=0, reports=[];
function recognize(overrides,reason,day=null){
 reports=[];
 const status={...valid,...overrides,raw:'SECRET-RAW-EXAMPLE'};
 assert.throws(()=>assessGas9295ReleaseState({ledger,gate,status,expectedVersion,reportBlockedAutomation:r=>reports.push(r)}),
  {message:'GAS9295_READONLY_AUTOMATION_STATUS_UNVERIFIED'});
 assert.equal(reports.length,1);
 assert.deepEqual(reports[0],{kind:'GAS_RELEASE_AUTOMATION_STATUS_BLOCKER_READONLY',
  version:expectedVersion,reasons:Array.isArray(reason)?reason:[reason],pendingSince:day,financeWrites:0,gasDeployments:0,releaseAuthorized:false});
 checks++;
}
assert.deepEqual(classifyReleaseAutomationStatus(valid),{reasons:[],pendingSince:null});checks++;
assert.equal(assessGas9295ReleaseState({ledger,gate,status:valid,expectedVersion}).status,'VERIFIED');checks++;
recognize({pendingTradeSnapshotRebuildFrom:'2026-01-07'},'SNAPSHOT_REBUILD_PENDING','2026-01-07');
recognize({pendingTradeSnapshotRebuildFrom:'2026-02-30'},'SNAPSHOT_REBUILD_CURSOR_UNVERIFIED');
recognize({pendingTradeSnapshotRebuildFrom:'SECRET-CURSOR-EXAMPLE'},'SNAPSHOT_REBUILD_CURSOR_UNVERIFIED');
recognize({pendingTradeSnapshotRebuildFrom:null},'SNAPSHOT_REBUILD_CURSOR_UNVERIFIED');
recognize({mode:'WRITE'},'MODE_NOT_READ_ONLY');
recognize({gasVersionReady:false},'GAS_VERSION_NOT_READY');
recognize({triggerReady:false},'TRIGGER_NOT_READY');
recognize({tradeLedgerWriteUnverified:true},'LEDGER_WRITE_NOT_VERIFIED');
recognize({tradeSnapshotDeferredCount:'0'},'SNAPSHOT_DEFERRED_COUNT_UNVERIFIED');
recognize({pendingCount:601},'PENDING_COUNT_UNVERIFIED');
recognize({close:null},'CLOSE_STATUS_UNVERIFIED');
recognize({triggerReady:false,pendingTradeSnapshotRebuildFrom:'2026-01-07'},
 ['TRIGGER_NOT_READY','SNAPSHOT_REBUILD_PENDING'],'2026-01-07');
assert.throws(()=>assessGas9295ReleaseState({ledger,gate,status:{...valid,pendingCount:1},expectedVersion}),
 {message:'GAS9295_READONLY_PENDING_FINANCIAL_RECOVERY'});checks++;
assert.throws(()=>assessGas9295ReleaseState({ledger,gate,status:{...valid,close:{stage:'PRICE'}},expectedVersion}),
 {message:'GAS9295_READONLY_CLOSE_OR_WORKER_ACTIVE'});checks++;
assert.throws(()=>assessGas9295ReleaseState({ledger,gate,status:{...valid,pendingTradeSnapshotRebuildFrom:'2026-01-07'},expectedVersion,requireIdle:false}),
 {message:'GAS9295_READONLY_AUTOMATION_STATUS_UNVERIFIED'});checks++;
// Match the 9.320 preflight's published 9.319 gate; logs are diagnostic only.
const activeGate={...gate,writerGate:{...gate.writerGate,activeCount:1,
 activeOwners:[{functionName:'runPendingTradeSnapshotRebuild',ageMinutes:31,
 terminalReceiptPresent:false,retirementEligible:false,unrelated:'SECRET-OWNER-EXAMPLE'}]}};
const secondary=(status=valid,callback=r=>reports.push(r),g=activeGate)=>assessGas9295ReleaseState({
 ledger,gate:g,status,expectedVersion,reportBlockedAutomation:callback});
reports=[];
assert.throws(()=>secondary({...valid,pendingTradeSnapshotRebuildFrom:'2026-01-07',
 tradeSnapshotDeferredCount:3,pendingCount:2,raw:'SECRET-RAW-EXAMPLE'}),e=>
 e.message==='GAS9295_READONLY_WRITER_ACTIVE'&&e.readonlyWaitSafe===false);
assert.deepEqual(reports,[{kind:'GAS_RELEASE_AUTOMATION_STATUS_SECONDARY_READONLY',
 version:'9.319',reasons:['SNAPSHOT_REBUILD_PENDING','SNAPSHOT_DEFERRED_PENDING','PENDING_BACKFILL'],
 pendingSince:'2026-01-07',deferredCount:3,pendingCount:2,financeWrites:0,gasDeployments:0,releaseAuthorized:false}]);checks++;
reports=[];
assert.throws(()=>secondary({...valid,pendingTradeSnapshotRebuildFrom:'SECRET-CURSOR'}),/WRITER_ACTIVE/);
assert.deepEqual(reports[0].reasons,['SNAPSHOT_REBUILD_CURSOR_UNVERIFIED']);
assert.equal(reports[0].pendingSince,null);checks++;
reports=[];
assert.throws(()=>secondary(),/WRITER_ACTIVE/);assert.equal(reports.length,1);
assert.deepEqual(reports[0].reasons,[]);assert.equal(reports[0].deferredCount,0);assert.equal(reports[0].pendingCount,0);checks++;
reports=[];
assert.throws(()=>secondary({...valid,mode:'WRITE',pendingTradeSnapshotRebuildFrom:'2026-01-07'}),/WRITER_ACTIVE/);
assert.equal(reports.length,0);checks++;
assert.throws(()=>secondary({...valid,gasVersion:'9.318',pendingTradeSnapshotRebuildFrom:'2026-01-07'}),/VERSION_MISMATCH/);
assert.equal(reports.length,0);checks++;
assert.throws(()=>secondary({...valid,pendingCount:1},()=>{throw Error('logger unavailable');}),/WRITER_ACTIVE/);checks++;
console.log(JSON.stringify({releaseAutomationBlockerChecks:checks,releaseGateUnchanged:true,liveCalls:0}));

