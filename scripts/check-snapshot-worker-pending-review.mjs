import assert from 'node:assert/strict';import vm from 'node:vm';
import {prepareSnapshotPendingReview} from './prepare-snapshot-worker-pending-review.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';
const get=(s,n)=>s.match(new RegExp('^function '+n+'\\([^]*?^\\}','m'))?.[0]||assert.fail(n);
const b = prepareTradeSnapshotRelease().candidate;
const {candidate:n, reader:d, health:h, manifest} = prepareSnapshotPendingReview({baseline:b});
assert.equal(manifest.deploymentAuthorized, false);
assert.equal(manifest.financialWrites, 0);
assert.notEqual(manifest.reviewBlob, manifest.baselineBlob);
assert.throws(() => prepareSnapshotPendingReview({baseline:b+'\n'}), /exact 9.320/);
const named=(s,n)=>s.match(new RegExp('^(?:export )?function '+n+'\\([^]*?^\\}','m'))?.[0]?.replace(/^export /,'')||assert.fail(n);
const defaultProof={status:'NO_SNAPSHOT',expectedRowCount:0,storedRowCount:0,storedRows:[],expectedRows:[],duplicateKeys:[],sourceDataErrors:[]};
function evaluate(s,values,proof=defaultProof,history=defaultProof,rebuild={}){
 let calls=0,diagnostics=0,writes=0;
 const c=vm.createContext({_diagnoseTradeSnapshotWorkerDate_:()=>diagnostics++===0?proof:history,_hasSnapshotHoldingsAtDate:()=>values[Math.min(calls++,values.length-1)],_rebuildDailySnapshotsLocked:()=>{writes++;return rebuild;},_snapshotComparableSignature:x=>JSON.stringify(x)});
 vm.runInContext(get(s,'_assessTradeSnapshotWorkerDate_'),c);const result=c._assessTradeSnapshotWorkerDate_({},'2026-01-06');
 return {state:result.state,reason:result.reason,calls,writes,diagnostics};
}
assert.equal(evaluate(b,[false]).calls,2);
assert.deepEqual(evaluate(n,[false]),{state:'VALID',reason:undefined,calls:1,writes:0,diagnostics:1});
assert.deepEqual(evaluate(n,[true]),{state:'DEFERRED',reason:'SOURCE_INCOMPLETE',calls:1,writes:0,diagnostics:1});
assert.deepEqual(evaluate(n,[null,false]),{state:'VALID',reason:undefined,calls:2,writes:1,diagnostics:2});
assert.deepEqual(evaluate(n,[null,true]),{state:'DEFERRED',reason:'SOURCE_INCOMPLETE',calls:2,writes:1,diagnostics:2});
assert.equal(evaluate(n,[null],defaultProof,defaultProof,{errors:['stub']}).state,'BLOCKED');
const manual={...defaultProof,storedRowCount:1,storedRows:[['','','','','','','','','','','MANUAL']]};
assert.equal(evaluate(n,[false],manual).reason,'MANUAL_PROTECTED');
assert.equal(evaluate(n,[false],{...defaultProof,status:'PRICE_SUSPICIOUS'}).writes,0);
let last;
const c=vm.createContext({Date,TRADE_SNAPSHOT_WORKER_LAST_KEY:'TEST',PropertiesService:{getScriptProperties:()=>({setProperty:(_k,v)=>{last=JSON.parse(v)}})}});
vm.runInContext(get(n,'_markTradeSnapshotWorkerResult_'),c);
const reason=['DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT'];
for(const x of reason){c._markTradeSnapshotWorkerResult_({status:'PENDING',pendingReason:x});assert.equal(last.pendingReason,x);assert.equal(last.phase,'');}
c._markTradeSnapshotWorkerResult_({status:'PENDING',pendingReason:'private-string'});assert.equal(last.pendingReason,'');
c._markTradeSnapshotWorkerResult_({status:'RUNNING',phase:'DATE_REBUILD',pendingReason:reason[0]});assert.equal(last.pendingReason,'');assert.equal(last.phase,'DATE_REBUILD');
for(const x of reason)assert.equal(get(n,'runPendingTradeSnapshotRebuild').split(x).length,2);
const readCtx=vm.createContext({Date,WORKER_STATES:new Set(['PENDING','RUNNING']),WORKER_PHASES:new Set(['','DATE_REBUILD']),WORKER_SOURCES:new Set(['']),WORKER_PENDING_REASONS:new Set(['',...reason]),safeDate:()=>'-'});
vm.runInContext(named(d,'safeWorkerCheckpoint'),readCtx);
const probe={status:'PENDING',at:'2026-12-05T00:01:39.000Z',processed:1,deferred:0};
assert.equal(readCtx.safeWorkerCheckpoint({...probe,pendingReason:reason[1]}).pendingReason,reason[1]);
assert.equal(readCtx.safeWorkerCheckpoint(probe).pendingReason,undefined);
assert.throws(()=>readCtx.safeWorkerCheckpoint({...probe,status:'RUNNING',pendingReason:reason[0]}),/BAD_LEDGER_WORKER_CHECKPOINT/);
assert.throws(()=>readCtx.safeWorkerCheckpoint({...probe,pendingReason:'arbitrary'}),/BAD_LEDGER_WORKER_CHECKPOINT/);
for (const bad of [null, false, 0, {}, []])
  assert.throws(()=>readCtx.safeWorkerCheckpoint({...probe,pendingReason:bad}),/BAD_LEDGER_WORKER_CHECKPOINT/);
const health=vm.createContext({Date,WORKER_CHECKPOINT_STATES:new Set(['PENDING']),WORKER_RUNTIME_CLASSES:new Set(['NOT_RUNNING'])});
const phaseAllowlist=h.match(/^const SNAPSHOT_PUBLIC_WORKER_PHASES=new Set\(\[[\s\S]*?\]\);/m);
assert.ok(phaseAllowlist,'worker checkpoint phase allowlist');
vm.runInContext(phaseAllowlist[0]+'\n'+named(h,'describeWorkerCheckpointEvidence'),health);
const good=health.describeWorkerCheckpointEvidence({tradeSnapshotWorkerLastResult:{...probe,pendingReason:reason[2]}},{now:new Date('2026-12-05T00:02:00Z')});
assert.equal(good.lastPhase,'NOT_OBSERVED');
assert.equal(health.describeWorkerCheckpointEvidence({tradeSnapshotWorkerLastResult:{...probe,phase:'DATE_EXACT_MATCH',pendingReason:reason[2]}}).lastPhase,'DATE_EXACT_MATCH');
assert.equal(good.pendingReason,reason[2]);assert.equal(good.processApiExecutionVerified,false);assert.equal(good.snapshotIntegrityVerified,false);
assert.equal(health.describeWorkerCheckpointEvidence({tradeSnapshotWorkerLastResult:{...probe,pendingReason:'Arbitrary'}}).pendingReason,undefined);
console.log('Passed empty/manual/source-gap/post-write protections, 3 PENDING reasons, legacy status and telemetry sanitization.');

function runWorker({discoveryComplete=true, discoveryElapsed=0, dates=[], busy=false, attempt='VALID'}={}) {
  const markers=[], cursors=[], visited=[];
  let clock=Date.parse('2026-12-05T00:00:00Z'), releases=0, completion=0, clears=0;
  const TestDate=class extends Date {
    constructor(...args){super(...(args.length?args:[clock]));}
    static now(){return clock;}
  };
  const c=vm.createContext({
    Date:TestDate, TRADE_SNAPSHOT_WORKER_LAST_KEY:'last', TRADE_SNAPSHOT_WORKER_BUSY_KEY:'busy',
    TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'pending', CONFIG:{SHEET_SNAPSHOT:'synthetic'},
    getss:()=>({getSheetByName:()=>({getLastRow:()=>2})}),
    LockService:{getScriptLock:()=>({tryLock:()=>!busy,releaseLock:()=>releases++})},
    PropertiesService:{getScriptProperties:()=>({setProperty:(key,value)=>{
      const entry=JSON.parse(value); if(key==='pending')cursors.push(entry.from); else markers.push({key,...entry});
    }})},
    Logger:{log(){}},
    _tradeLedgerWriteUnverified_:()=>false,
    _detectExternalTradeLedgerChanges_:()=>({state:'UNCHANGED'}),
    _readPendingTradeSnapshotRebuild:()=>({from:'2026-01-06'}),
    _readTradeSnapshotDeferredState_:()=>({dates:[]}),
    _latestConfirmedSnapshotDate:()=> '2026-01-10',
    _collectTradeSnapshotWorkerDates_:()=>{clock+=discoveryElapsed;return {complete:discoveryComplete,dates:Object.fromEntries(dates.map(day=>[day,true]))};},
    _assessTradeSnapshotWorkerDate_:(_ss, day)=>{visited.push(day);return {state:attempt};},
    _dateOffset:(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),
    _clearTradeSnapshotDeferredDate_:()=>{},_deferTradeSnapshotDate_:()=>{},
    _recordPortfolioSyncSnapshotCompletion_:()=>completion++,
    _clearPendingTradeSnapshotRebuild:()=>clears++,
  });
  vm.runInContext(get(n,'_markTradeSnapshotWorkerResult_')+'\n'+get(n,'runPendingTradeSnapshotRebuild'),c);
  const result=c.runPendingTradeSnapshotRebuild();
  const last=markers.filter(x=>x.key==='last').at(-1);
  return {status:result.status,reason:last?.pendingReason,visited,cursors,releases,completion,clears,busyOnly:markers.every(x=>x.key==='busy')};
}
const dates=['2026-01-06','2026-01-07','2026-01-08'];
const blank={visited:[],cursors:[],releases:1,completion:0,clears:0,busyOnly:false};
assert.deepEqual(runWorker({discoveryComplete:false,dates}),{...blank,status:'PENDING',reason:'DISCOVERY_BUDGET'});
assert.deepEqual(runWorker({discoveryElapsed:180000,dates}),{...blank,status:'PENDING',reason:'NEXT_DATE_BUDGET'});
assert.deepEqual(runWorker({dates}),{...blank,status:'PENDING',reason:'BATCH_LIMIT',visited:dates.slice(0,2),cursors:dates.slice(1)});
assert.deepEqual(runWorker({dates,busy:true}),{...blank,status:'BUSY',reason:undefined,releases:0,busyOnly:true});
assert.deepEqual(runWorker({dates,attempt:'BLOCKED'}),{...blank,status:'BLOCKED',reason:'',visited:dates.slice(0,1)});
assert.deepEqual(runWorker({dates:dates.slice(0,1)}),{...blank,status:'COMPLETED',reason:'',visited:dates.slice(0,1),cursors:dates.slice(1,2),completion:1,clears:1});
console.log('Actual candidate worker: three PENDING exits, cursor preservation, blocked date, lock contention, normal completion.');
const mixed={...defaultProof,status:'VALID',storedRowCount:2,expectedRowCount:2,
  storedRows:[['2026-01-06','000001','','',0,0,0,0,0,0,'KRX_CONFIRMED_CLOSE'],
    ['2026-01-06','F00001','','',0,0,0,0,0,0,'FUND_NAV']]};
assert.equal(evaluate(n,[true],mixed,mixed).writes,1,
  'an existing mixed-market/fund snapshot does not get an unverified no-op');
assert.equal(evaluate(n,[null,null]).calls,2,
  'unknown before and after are independent, and neither proves empty');
