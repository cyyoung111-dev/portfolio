import assert from 'node:assert/strict';
import vm from 'node:vm';
import {assertGasReleaseReady} from './deploy-gas.mjs';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {preparePcReceiptDiagnosticRelease,RECEIPT_RELEASE_PIN as pin,verifyPcReceiptRollbackReadback}
  from './prepare-pc-receipt-diagnostic-release.mjs';

const {candidate,rollback,report}=preparePcReceiptDiagnosticRelease();
assert.equal(gitBlob(candidate),pin.candidateBlob);
assert.equal(gitBlob(rollback),pin.rollbackBlob);
assert.doesNotThrow(()=>assertGasReleaseReady(rollback));
assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
assert.throws(()=>preparePcReceiptDiagnosticRelease(rollback+'\n'),/rollback.*drift/);
assert.equal(report.deployAuthorized,false);
assert.equal(report.normalPublisherEligible,false);
assert.equal(report.liveReceiptReasonVerified,false);

const grab=(source,start,end)=>{
  const a=source.indexOf('function '+start+'('),b=source.indexOf('function '+end+'(',a+1);
  assert(a>=0&&b>a,start);
  return source.slice(a,b);
};
const permitted=[
  ['doPost','_dispatchPortfolioPost_'],
  ['_portfolioSyncFollowupRecovered_','handlePortfolioSyncWithReceipt'],
  ['_tradeV2ReceiptState_','handleTradeSyncV2WithReceipt_']
];
const neutralize=s=>permitted.reduce((before,[start,end])=>before.replace(grab(before,start,end),''),s);
assert.equal(neutralize(candidate),neutralize(rollback),
  'other handlers, writers, gate implementation, schedules and APIs must be byte-identical');
assert(!grab(candidate,'handleGetTrades','handleGetHoldings').includes('_settlePendingCodeDeleteForRead_'));
const actual=[...permitted.map(([start,end])=>grab(candidate,start,end)),
  grab(candidate,'_isAuthorizedRequest','_removeSecretsFromSettings')].join('\n');

function attempt({kind='syncTradesV2',action='getPortfolioSyncReceipt',opt='1',token='synthetic',
  supplied='synthetic',mode='OPEN',active={},lockOk=true,pending=false,checked=false,gateBroken=false}={}) {
  let locked=false,writes=0,requests=0,ordinary=0,passes=0;
  const badWrite=()=>{writes++;throw Error('write forbidden');};
  const record={id:'fixture_id',kind,sourceId:'source',requestHash:'request',
    state:'PARTIAL',contentHash:'hash',at:'2026-12-07T00:00:00Z'};
  const props={getProperty:key=>key==='access_token'?token:key==='receipt'?JSON.stringify(record):
    key==='pending'&&pending?'pending':null,setProperty:badWrite,deleteProperty:badWrite,deleteAllProperties:badWrite};
  const lock={tryLock:()=>{locked=lockOk;return locked;},releaseLock:()=>{assert(locked);locked=false;}};
  const ss={getId:()=> 'source'};
  const ctx=vm.createContext({
    _issue507GateInside_:false,
    PropertiesService:{getScriptProperties:()=>props},
    LockService:{getScriptLock:()=>lock},
    _issue507GateRead_:p=>{assert(locked);assert.equal(p,props);passes++;
      if(gateBroken)throw Error('broken gate');return {mode,active};},
    _issue507GateInvoke_:(name,fn,self,args)=>{ordinary++;return {normalDispatch:name};},
    _dispatchPortfolioPost_:()=>{throw Error('unexpected dispatch');},
    jsonOk:x=>({status:'ok',...x}),jsonError:(_msg,x)=>({status:'error',...x}),
    getss:()=>{assert(locked);requests++;return ss;},
    _tradeV2ReceiptInput_:()=>({id:'fixture_id',kind,requestHash:'request',key:'receipt',targetRevision:'revision'}),
    _portfolioSyncReceiptInput_:()=>({id:'fixture_id',kind,requestHash:'request',key:'receipt'}),
    _tradeLedgerWriteUnverified_:()=>checked,
    _readPendingTradeSnapshotRebuild:()=>pending?{from:'2026-12-07'}:null,
    TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'pending',
    PORTFOLIO_SYNC_SNAPSHOT_COMPLETION_KEY:'proof',TRADE_LEDGER_FINGERPRINT_KEY:'fingerprint',
    _readTradeSnapshotDeferredState_:()=>({dates:[]}),
    _portfolioSyncDigest_:()=>'hash',_portfolioSyncCanonical_:()=>[],
    handleGetTrades:()=>({getContent:()=>JSON.stringify({status:'ok',trades:[],
      tradeLedgerProtocolVersion:2,ledgerRevision:'revision'})})
  });
  vm.runInContext(actual,ctx);
  const payload=new URLSearchParams({action,kind,includePartialReason:opt,accessToken:supplied});
  const reply=ctx.doPost({postData:{contents:payload.toString()}});
  assert.equal(writes,0,'even rejected requests must be non-mutating');
  assert.equal(locked,false);
  assert.equal(ctx._issue507GateInside_,false);
  return {reply,requests,ordinary,passes};
}

for(const kind of ['syncTradesV2','syncTrades']) {
  const ready=attempt({kind});
  assert.equal(ready.reply.receiptState,'PARTIAL');
  assert.equal(ready.reply.partialReason,'COMPLETION_PROOF_MISSING');
  assert.equal(ready.ordinary,0);
  assert.equal(ready.passes,1);
  assert.deepEqual(Object.keys(ready.reply).sort(),
    ['status','operationId','kind','receiptState','tradeFxMetadataVersion','partialReason',
     ...(kind==='syncTradesV2'?['tradeLedgerProtocolVersion']:[])].sort());
  assert.equal(attempt({kind,pending:true}).reply.partialReason,'SNAPSHOT_REBUILD_PENDING');
  assert.equal(attempt({kind,checked:true}).reply.partialReason,'LEDGER_WRITE_UNVERIFIED');
}
for(const invalid of [{supplied:'wrong'},{token:'',supplied:''}]) {
  const x=attempt(invalid);assert.equal(x.reply.status,'error');
  assert.equal(x.requests,0);assert.equal(x.passes,0);assert.equal(x.ordinary,0);
}
for(const blocked of [{mode:'DRAINING'},{active:{worker:{}}},{gateBroken:true},{lockOk:false}]) {
  const x=attempt(blocked);assert.equal(x.reply.receiptState,'BUSY');
  assert.equal(x.requests,0);assert.equal(x.ordinary,0);assert.equal(x.reply.partialReason,undefined);
}
for(const unchanged of [{opt:''},{opt:'2'},{kind:'syncHoldings'},{action:'syncTradesV2'}]) {
  const x=attempt(unchanged);assert.equal(x.reply.normalDispatch,'doPost');
  assert.equal(x.ordinary,1);assert.equal(x.requests,0);assert.equal(x.passes,0);
}

const exact={sameReviewedProject:true,sameReviewedDeployment:true,stableReadback:true,
  publishedVersionNumber:376,publishedSourceBlob:gitBlob(rollback),editorSourceBlob:gitBlob(rollback),
  publishedManifest:pin.publishedManifest,editorManifest:pin.editorManifest,triggerInventoryUnchanged:true};
assert.equal(verifyPcReceiptRollbackReadback(exact).status,'EXACT_ROLLBACK_READBACK');
const variants={sameReviewedProject:false,sameReviewedDeployment:false,stableReadback:false,
  publishedVersionNumber:377,publishedSourceBlob:gitBlob(candidate),editorSourceBlob:gitBlob(candidate),
  publishedManifest:pin.editorManifest,editorManifest:pin.publishedManifest,triggerInventoryUnchanged:false};
for(const [field,changed] of Object.entries(variants)){
  const r=verifyPcReceiptRollbackReadback({...exact,[field]:changed});
  assert.equal(r.status,'ROLLBACK_UNVERIFIED',field);
  assert.equal(r.deployAuthorized,false);
}
assert.equal(verifyPcReceiptRollbackReadback(null).status,'ROLLBACK_UNVERIFIED');
console.log('PC_RECEIPT_DIAGNOSTIC_RELEASE_PASS exact candidate and rollback, protected dispatch, no writes, no publisher');
