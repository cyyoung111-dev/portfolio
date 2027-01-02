import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {assess9321ReadOnly,assert9321Dispatch,bind9321RuntimeRead,resolve9321Endpoint} from './gas-9321-release-readonly.mjs';
import {assessGas9295ReleaseState} from './issue734-gas9295-release-readonly.mjs';
const repo='cyyoung111-dev/portfolio';
const dispatch={GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',
 GITHUB_WORKFLOW_REF:repo+'/.github/workflows/gas-9321-release-readonly.yml@refs/heads/main',
 GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',GAS_PREFLIGHT_OPERATION:'read-only'};
let cases=0;
assert.equal(existsSync('.github/workflows/gas-9321-release-readonly.yml'),false);
const retired=spawnSync(process.execPath,['scripts/gas-9321-release-readonly.mjs'],{encoding:'utf8'});
assert.equal(retired.status,2);
assert.equal(retired.stderr.trim(),'RETIRED_LEGACY_RELEASE_PREFLIGHT');cases++;
assert.doesNotThrow(()=>assert9321Dispatch(dispatch));cases++;
for(const [key,value] of Object.entries({GITHUB_REPOSITORY:'other/repo',GITHUB_REF:'refs/heads/other',
 GITHUB_WORKFLOW_REF:'other',GITHUB_EVENT_NAME:'pull_request',GITHUB_RUN_ATTEMPT:'2',GAS_PREFLIGHT_OPERATION:'publish'})){
 assert.throws(()=>assert9321Dispatch({...dispatch,[key]:value}),/READ_ONLY_DISPATCH_REQUIRED/);cases++;
}
const base='https://script.google.com/macros/s/TEST_9321_DEPLOYMENT_X/exec';
for(const deploymentId of [undefined,'','  ','TEST_9321_DEPLOYMENT_X']){
 assert.deepEqual(resolve9321Endpoint({url:base,deploymentId}),
  {url:base,deploymentId:'TEST_9321_DEPLOYMENT_X'});cases++;
}
for(const [url,deploymentId] of [
 [base,'OTHER_DEPLOYMENT_ID'],[base,123],[base+'?action=getTrades',''],
 [base.replace('/exec','/dev'),''],[base.replace('script.google.com','example.org'),''],
 [base.replace('script.google.com','script.google.com:444'),''],
 [base.replace('TEST_9321_DEPLOYMENT_X','TOO_SHORT'),''],
 [base.replace('TEST_9321_DEPLOYMENT_X','TEST%2F9321_DEPLOYMENT_X'),''],
]){
 assert.throws(()=>resolve9321Endpoint({url,deploymentId}),/ENDPOINT_UNVERIFIED/);cases++;
}
let requests=0;
const fetchRead=bind9321RuntimeRead({url:base,deploymentId:'TEST_9321_DEPLOYMENT_X',fetchImpl:async()=>{requests++;}});
const body=action=>new URLSearchParams({action,accessToken:'FAKE_TEST_TOKEN'});
await fetchRead(base+'?'+body('getWriterGateStatus'),{method:'GET'});cases++;
for(const action of ['getTrades','getAutomationStatus','previewTradeLedgerV2Migration']){
 await fetchRead(base,{method:'POST',body:body(action)});cases++;
}
for(const [url,args] of [
 [base,{method:'POST',body:body('getSettings')}],[base,{method:'POST',body:body('saveDividendSettings')}],
 [base,{method:'POST',body:body('runPendingTradeSnapshotRebuild')}],
 [base,{method:'PUT',body:body('getTrades')}],[base+'/other',{method:'POST',body:body('getTrades')}],
 [base+'?'+body('getTrades'),{method:'GET'}],
 [base+'?'+body('getWriterGateStatus')+'&action=saveSettings',{method:'GET'}],
]){
 await assert.rejects(fetchRead(url,args),/READ_ACTION_DENIED/);cases++;
}
assert.equal(requests,4);
assert.throws(()=>bind9321RuntimeRead({url:base,deploymentId:'DIFFERENT_DEPLOYMENT'}),/ENDPOINT_UNVERIFIED/);cases++;
const metadata={status:'OBSERVED',reason:'PINNED_SETTINGS_DIFFER_BY_SHEETS_V4_REVIEW_ONLY',productionVersion:'9.319',
 settingsVerifiedReadOnly:true,exactCandidate:'abe5d9968bc20f359eebf03b238befad0e22dd0f',
 exactRollback:'bb3034c4689379bb8c035fe8287e8de76fe6a829',
 publishAuthorized:false,activationAuthorized:false,gasWrites:0,financeWrites:0};
const runtime={status:'VERIFIED',mode:'pre',version:'9.319',tradeV2HashVerified:true,writerGateMode:'OPEN',
 activeCount:0,pendingCount:0,tradeSnapshotDeferredCount:0,financeWrites:0,gasDeployments:0,tradeRows:350};
const status={mode:'READ_ONLY',gasVersion:'9.319',gasVersionReady:true,triggerReady:true,tradeLedgerWriteUnverified:false,
 pendingTradeSnapshotRebuildFrom:'-',pendingCount:0,tradeSnapshotDeferredCount:0,overallStatus:'NORMAL',
 close:{stage:'COMPLETE',fundState:'DONE'},tradeSnapshotWorkerRuntimeAssessment:'NOT_RUNNING'};
const gate={status:'ok',gasVersion:'9.319',writerGate:{mode:'OPEN',activeCount:0,activeOwners:[],repairAuthorized:false,
 timeoutRetirementCandidates:0}};
async function fixture({m1=metadata,m2=metadata,r=runtime,s=status,g=gate,error=null,expire=false,queueRow=null,writerData=null}={}){
 const calls=[];let now=1000;
 const checked=await assess9321ReadOnly({clock:()=>now,readMetadata:async()=>{
  calls.push('metadata');if(calls.length===1&&expire)now+=120001;return calls.length===1?m1:m2;
 },readRuntime:async({reportBlockedAutomation})=>{
  calls.push('runtime');
  if(queueRow)reportBlockedAutomation(queueRow);
  if(error)throw Object.assign(Error(error),writerData);
  return r;
 },
 readStatus:async()=>{calls.push('status');return s;},readGate:async()=>{calls.push('gate');return g;}});
 assert.equal(checked.publishAuthorized,false);assert.equal(checked.activationAuthorized,false);
 assert.equal(checked.releaseReady,false);assert.equal(checked.financeWrites,0);assert.equal(checked.gasWrites,0);
 assert(!JSON.stringify(checked).includes('SENSITIVE_STRING'));
 return {checked,calls};
}
const green=await fixture();
assert.equal(green.checked.status,'EVIDENCE_VERIFIED');
assert.deepEqual(green.calls,['metadata','runtime','metadata','status','gate']);cases++;
for(const [opts,reason,last] of [
 [{m1:{...metadata,exactCandidate:'drift'}},'PINNED_SETTINGS_OR_SOURCE_UNVERIFIED','metadata'],
 [{m2:{...metadata,settingsVerifiedReadOnly:false}},'PINNED_SETTINGS_CHANGED_DURING_READ','metadata'],
 [{m1:{...metadata,exactRollback:'drift'}},'PINNED_SETTINGS_OR_SOURCE_UNVERIFIED','metadata'],
 [{m1:{...metadata,publishAuthorized:true}},'PINNED_SETTINGS_OR_SOURCE_UNVERIFIED','metadata'],
 [{r:{...runtime,tradeV2HashVerified:false}},'RUNTIME_INTEGRITY_UNVERIFIED','runtime'],
 [{r:{...runtime,pendingCount:1}},'RUNTIME_INTEGRITY_UNVERIFIED','runtime'],
 [{s:{...status,pendingTradeSnapshotRebuildFrom:'2026-01-07'}},'AUTOMATION_OR_QUEUE_UNVERIFIED','status'],
 [{s:{...status,tradeSnapshotDeferredCount:1}},'AUTOMATION_OR_QUEUE_UNVERIFIED','status'],
 [{s:{...status,pendingCount:1}},'AUTOMATION_OR_QUEUE_UNVERIFIED','status'],
 [{s:{...status,gasVersion:'9.320'}},'RUNTIME_VERSION_UNVERIFIED','status'],
 [{s:{...status,tradeSnapshotWorkerRuntimeAssessment:'STALE_RUNNING_TIMEOUT_SUSPECTED'}},'CLOSE_OR_WORKER_UNVERIFIED','status'],
 [{s:{...status,tradeSnapshotWorkerRuntimeAssessment:'NO_CHECKPOINT'}},'CLOSE_OR_WORKER_UNVERIFIED','status'],
 [{s:{...status,close:{stage:'PRICE',fundState:'DONE'}}},'CLOSE_OR_WORKER_UNVERIFIED','status'],
 [{g:{...gate,writerGate:{...gate.writerGate,activeCount:1,activeOwners:[{}]}}},'WRITER_ACTIVE','gate'],
 [{error:'GAS9295_READONLY_WRITER_ACTIVE'},'WRITER_ACTIVE','runtime'],
 [{error:'SENSITIVE_STRING'},'PREFLIGHT_EVIDENCE_UNVERIFIED','runtime'],
 [{expire:true},'EVIDENCE_EXPIRED','metadata'],
]){
 const x=await fixture(opts);
 assert.equal(x.checked.status,'BLOCKED');assert.equal(x.checked.reason,reason);
 assert.equal(x.calls.at(-1),last);cases++;
}
const secondary={kind:'GAS_RELEASE_AUTOMATION_STATUS_SECONDARY_READONLY',version:'9.319',
 reasons:['SNAPSHOT_REBUILD_PENDING','SNAPSHOT_DEFERRED_PENDING'],pendingSince:'2026-01-07',
 deferredCount:3,pendingCount:0,raw:'SENSITIVE_STRING'};
const owner={activeCount:1,writerOwnerEvidence:[{writerClass:'runPendingTradeSnapshotRebuild',
 ageMinutes:12,terminalReceiptPresent:false,state:'AGED_WITHOUT_RECEIPT',token:'SENSITIVE_STRING'}]};
{
 const result=await fixture({queueRow:secondary,error:'GAS9295_READONLY_WRITER_ACTIVE',writerData:owner});
 assert.equal(result.checked.reason,'WRITER_ACTIVE');
 assert.deepEqual(result.checked.snapshotQueueObserved,{rebuildFrom:'2026-01-07',deferredCount:3,pendingCount:0,reasons:secondary.reasons});
 assert.deepEqual(result.checked.writerGateObserved,{activeCount:1,owners:[{writerClass:'runPendingTradeSnapshotRebuild',
 ageMinutes:12,terminalReceiptPresent:false,state:'AGED_WITHOUT_RECEIPT'}],currentExecutionProven:false});
 assert.deepEqual(result.calls,['metadata','runtime']);cases++;
}
{
 const result=await fixture({queueRow:{...secondary,pendingSince:null,reasons:[],deferredCount:0},
  error:'GAS9321_NO_READ_RETRY'});
 assert.equal(result.checked.reason,'READ_INCOMPLETE_NO_RETRY');
 assert.deepEqual(result.checked.snapshotQueueObserved,{rebuildFrom:null,deferredCount:0,pendingCount:0,reasons:[]});
 assert(!Object.hasOwn(result.checked,'writerGateObserved'));cases++;
}
{
 const result=await fixture({queueRow:{...secondary,reasons:['SENSITIVE_STRING']},
  error:'GAS9295_READONLY_WRITER_ACTIVE',writerData:{...owner,writerOwnerEvidence:[{
   writerClass:'SENSITIVE_STRING',ageMinutes:2e7,terminalReceiptPresent:'SENSITIVE_STRING',state:'SENSITIVE_STRING'
  }]}});
 assert(!Object.hasOwn(result.checked,'snapshotQueueObserved'));
 assert.deepEqual(result.checked.writerGateObserved.owners,[{
  writerClass:'OTHER',ageMinutes:null,terminalReceiptPresent:null,state:'EVIDENCE_INCOMPLETE'
 }]);cases++;
}
{
 const result=await fixture({queueRow:{...secondary,pendingSince:'2026-02-30',deferredCount:601},
  error:'GAS9295_READONLY_WRITER_ACTIVE'});
 assert.equal(result.checked.snapshotQueueObserved.rebuildFrom,null);
 assert.equal(result.checked.snapshotQueueObserved.deferredCount,null);cases++;
}
// Reproduce both routes that previously collapsed the answer to one label.
const ledger={status:'ok',tradeLedgerProtocolVersion:2,trades:[{id:'tr_fixture0001'}],ledgerRevision:'a'.repeat(64)};
const readGateShape={...gate,writerGate:{...gate.writerGate,expiredUnconfirmedCount:0}};
const idleWriter={activeCount:0,owners:[],currentExecutionProven:false};
for(const [state,why,expectedReasons,start,counts] of [
 [{...status,pendingTradeSnapshotRebuildFrom:'2026-01-22',pendingCount:2},'AUTOMATION_OR_QUEUE_UNVERIFIED',
  ['SNAPSHOT_REBUILD_PENDING','PENDING_BACKFILL'],'2026-01-22',[0,2]],
 [{...status,tradeSnapshotDeferredCount:2,pendingCount:1},'SNAPSHOT_QUEUE_PENDING',
  ['SNAPSHOT_DEFERRED_PENDING','PENDING_BACKFILL'],null,[2,1]],
 [{...status,pendingTradeSnapshotRebuildFrom:'2026-02-30',pendingCount:900},'AUTOMATION_OR_QUEUE_UNVERIFIED',
  ['SNAPSHOT_REBUILD_CURSOR_UNVERIFIED','PENDING_COUNT_UNVERIFIED'],null,[0,null]],
 [{...status,mode:'SENSITIVE_STRING',pendingTradeSnapshotRebuildFrom:'2026-01-22',pendingCount:2},'AUTOMATION_OR_QUEUE_UNVERIFIED',
  ['MODE_NOT_READ_ONLY','SNAPSHOT_REBUILD_PENDING','PENDING_BACKFILL'],null,[null,null]]
]){
 const calls=[];
 const checked=await assess9321ReadOnly({
  readMetadata:async()=>{calls.push('metadata');return metadata;},
  readRuntime:async({reportBlockedAutomation})=>{
   calls.push('runtime');return assessGas9295ReleaseState({ledger,gate:readGateShape,status:state,expectedVersion:'9.319',reportBlockedAutomation,detailedAutomationBlockers:true});
  },
  readStatus:async()=>{calls.push('status');throw Error('must not fetch again');},
  readGate:async()=>{calls.push('gate');throw Error('must not fetch again');}
 });
 assert.equal(checked.status,'BLOCKED');assert.equal(checked.reason,why);
 assert.equal(checked.diagnosticStage,'RUNTIME_INITIAL');
 assert.equal(checked.writerObservationStage,'RUNTIME_INITIAL');
 assert.deepEqual(checked.snapshotQueueObserved,{rebuildFrom:start,deferredCount:counts[0],pendingCount:counts[1],reasons:expectedReasons});
 assert.deepEqual(checked.writerGateObserved,idleWriter);
 assert.deepEqual(calls,['metadata','runtime']);assert.equal(checked.releaseReady,false);
 assert(!JSON.stringify(checked).includes('SENSITIVE_STRING'));cases++;
}
{
 const x=await fixture({s:{...status,pendingTradeSnapshotRebuildFrom:'2026-01-22',pendingCount:2,triggerReady:false,
  privateOwner:'SENSITIVE_STRING'}});
 assert.equal(x.checked.reason,'AUTOMATION_OR_QUEUE_UNVERIFIED');
 assert.equal(x.checked.diagnosticStage,'AUTOMATION_RECHECK');assert.equal(x.checked.writerObservationStage,'RUNTIME_INITIAL');
 assert.deepEqual(x.checked.snapshotQueueObserved,{rebuildFrom:'2026-01-22',deferredCount:0,pendingCount:2,
  reasons:['TRIGGER_NOT_READY','SNAPSHOT_REBUILD_PENDING','PENDING_BACKFILL']});
 assert.deepEqual(x.checked.writerGateObserved,idleWriter);
 assert.deepEqual(x.calls,['metadata','runtime','metadata','status']);cases++;
}
{
 const x=await fixture({s:{...status,mode:'SENSITIVE_STRING',pendingTradeSnapshotRebuildFrom:'2026-01-22',pendingCount:2}});
 assert.equal(x.checked.reason,'AUTOMATION_OR_QUEUE_UNVERIFIED');
 assert.deepEqual(x.checked.snapshotQueueObserved,{rebuildFrom:null,deferredCount:null,pendingCount:null,
  reasons:['MODE_NOT_READ_ONLY','SNAPSHOT_REBUILD_PENDING','PENDING_BACKFILL']});cases++;
}
{
 const x=await fixture({s:{...status,overallStatus:'SENSITIVE_STRING',tradeSnapshotWorkerRuntimeAssessment:'STALE_RUNNING_TIMEOUT_SUSPECTED',
  close:{stage:'FUND_PENDING',fundState:'IN_PROGRESS',owner:'SENSITIVE_STRING'}}});
 assert.equal(x.checked.reason,'CLOSE_OR_WORKER_UNVERIFIED');assert.equal(x.checked.diagnosticStage,'AUTOMATION_RECHECK');
 assert.deepEqual(x.checked.closeStateObserved,{overallStatus:'UNKNOWN',closeStage:'FUND_PENDING',fundState:'IN_PROGRESS',
  workerAssessment:'STALE_RUNNING_TIMEOUT_SUSPECTED'});
 assert.deepEqual(x.checked.writerGateObserved,idleWriter);
 assert.deepEqual(x.calls,['metadata','runtime','metadata','status']);cases++;
}
{
 const x=await fixture({g:{...gate,writerGate:{...gate.writerGate,activeCount:1,activeOwners:[{token:'SENSITIVE_STRING'}]}}});
 assert.equal(x.checked.reason,'WRITER_ACTIVE');assert.equal(x.checked.diagnosticStage,'WRITER_GATE_RECHECK');
 assert.equal(x.checked.writerObservationStage,'WRITER_GATE_RECHECK');
 assert.equal(x.checked.writerGateObserved.activeCount,1);
 assert.equal(x.checked.writerGateObserved.currentExecutionProven,false);
 assert.deepEqual(x.calls,green.calls);cases++;
}
assert.throws(()=>assessGas9295ReleaseState({ledger,gate:readGateShape,
 status:{...status,pendingTradeSnapshotRebuildFrom:'2026-01-22'},expectedVersion:'9.319',
 detailedAutomationBlockers:true,reportBlockedAutomation(){throw Error('diagnostic failed');}}),/GAS9295_READONLY_AUTOMATION_STATUS_UNVERIFIED/);cases++;
console.log(JSON.stringify({cases,productionCalls:0,writes:0,publishAuthorized:false}));
