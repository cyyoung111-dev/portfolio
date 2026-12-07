import vm from 'node:vm';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composePcReceiptPartialReasonReview} from './compose-pc-receipt-partial-reason-review.mjs';
const base=prepareCloseQueueRelease().candidate;
const gas=composePcReceiptPartialReasonReview(base);
assert.throws(()=>composePcReceiptPartialReasonReview(base+' '), /unexpected 9.319/);
const extract=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert(x>=0&&y>x);return s.slice(x,y)};
const legacy=s=>extract(s,'function _portfolioSyncFollowupRecovered_','function handlePortfolioSyncWithReceipt(');
const newer=s=>extract(s,'function _tradeV2ReceiptState_','function handleTradeSyncV2WithReceipt_');
const redact=s=>s.replace(legacy(s),'').replace(newer(s),'');
assert.equal(redact(gas),redact(base),'all code outside existing read handlers and state checks, including writers and dispatch, must be byte-identical');
const val=fs.readFileSync('src/web/views/views_history.js','utf8');
const fixture=(source,kind,opts={})=>{
  const secret='ONLY_SYNTHETIC';
  const record={id:secret,sourceId:'sheet',kind,requestHash:'hash',state:'PARTIAL',contentHash:'same',
    at:'2026-12-07T00:00:00Z',targetRevision:'same',affectedFrom:'2026-01-01',affectedTo:'2026-01-02',...opts.record};
  const ctx={getss:()=>({getId:()=>'sheet'}),LockService:{getScriptLock:()=>({tryLock:()=>!opts.busy,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>key==='receipt'?(opts.noRecord?null:JSON.stringify(record)):
        key==='pending'?(opts.pending?'1':''):key==='fp'?(opts.savedFp??'matching'):
        key==='completion'?(opts.noProof?null:JSON.stringify({sourceId:'sheet',at:'2026-12-07T01:00:00Z',fingerprint:'matching',...opts.proof})):null,
      setProperty(){assert.fail('receipt reads must not write')},deleteProperty(){assert.fail('must not delete')}
    })},jsonOk:v=>({...v,status:'ok'}),jsonError:(_,v)=>({...v,status:'error'}),
    PORTFOLIO_SYNC_SNAPSHOT_COMPLETION_KEY:'completion',TRADE_LEDGER_FINGERPRINT_KEY:'fp',TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'pending',
    _tradeLedgerWriteUnverified_:()=>!!opts.unverified,_readPendingTradeSnapshotRebuild:()=>!!opts.pending,
    _tradeLedgerContentFingerprint_:()=>opts.actualFp??'matching',
    _portfolioSyncReceiptInput_:()=>({kind,id:secret,requestHash:'hash',key:'receipt'}),
    _tradeV2ReceiptInput_:()=>({kind,id:secret,requestHash:'hash',key:'receipt',targetRevision:'same'}),
    _readTradeSnapshotDeferredState_:()=>{if(opts.broken)throw Error(secret);return {dates:opts.deferred??[]}},
    _portfolioSyncDigest_:()=>opts.changed?'changed':'same',_portfolioSyncCanonical_:()=>[],
    handleGetTrades:()=>({getContent:()=>JSON.stringify({status:'ok',trades:[],tradeLedgerProtocolVersion:2,ledgerRevision:opts.changed?'changed':'same'})})
  };
  vm.createContext(ctx); vm.runInContext(source,ctx);
  return params=>ctx[kind==='syncTrades'?'handleGetPortfolioSyncReceipt':'handleTradeV2ReceiptReadOnly_']({kind,...params});
};
const cases=[
 [{unverified:true},'PARTIAL','LEDGER_WRITE_UNVERIFIED'],
 [{pending:true},'PARTIAL','SNAPSHOT_REBUILD_PENDING'],
 [{deferred:['2026-01-02']},'PARTIAL','SNAPSHOT_DATES_DEFERRED'],
 [{deferred:['2026-01-03']},'COMPLETE'],
 [{noProof:true},'PARTIAL','COMPLETION_PROOF_MISSING'],
 [{proof:{at:'2026-12-06T00:00:00Z'}},'PARTIAL','COMPLETION_PROOF_NOT_CURRENT'],
 [{proof:{sourceId:'other'}},'PARTIAL','COMPLETION_PROOF_NOT_CURRENT'],
 [{actualFp:'different'},'PARTIAL','COMPLETION_FINGERPRINT_UNVERIFIED'],
 [{},'COMPLETE'],[{changed:true},'CHANGED'],[{busy:true},'BUSY'],
 [{noRecord:true},'NOT_FOUND'],[{record:{requestHash:'other'}},'CONFLICT']
];
for(const kind of ['syncTrades','syncTradesV2']){
 const now=legacy(gas)+newer(gas);
 const before=legacy(base)+newer(base);
 for(const [fixtureOpts,state,reason] of [...cases,...(kind==='syncTrades'?
  [[{broken:true},'PARTIAL','FOLLOWUP_CHECK_UNAVAILABLE']]:
  [[{broken:true},'UNKNOWN'],[{record:{state:'SOURCE_VERIFIED',proofFingerprint:'old'}},'PARTIAL','COMPLETION_FINGERPRINT_UNVERIFIED']])]){
   const cur=fixture(now,kind,fixtureOpts); const orig=cur({});
   assert.deepEqual(orig,fixture(before,kind,fixtureOpts)({}),'unchanged 9.319 response without opt-in');
   assert.equal(orig.receiptState,state); assert(!Object.hasOwn(orig,'partialReason'));
   const diag=cur({includePartialReason:'1'});
   assert.equal(diag.receiptState,state);assert.equal(diag.partialReason,reason);
   const {partialReason,...remaining}=diag;assert.deepEqual(remaining,orig);
 }
}
const runWeb=async response=>{
 const line={textContent:''};const ctx={document:{getElementById:()=>line},GSHEET_API_URL:'synthetic',
  getGsheetConnectionGeneration:()=>1,isGsheetConnectionCurrent:()=>true,
  _readPortfolioRecoveryReceipts:()=>({synthetic:{x:{attempted:true,completed:false,id:'test',action:'syncTradesV2',params:{}}}}),
  requestGsheetFormJson:async(action,params)=>{assert.equal(action,'getPortfolioSyncReceipt');assert.equal(params.includePartialReason,'1');return response},
  _readPartialPortfolioTradeReceiptLedger_:async()=> '일치'};
 vm.createContext(ctx);vm.runInContext(extract(val,'async function diagnosePortfolioReceiptsReadOnly','async function reconcileFailedTradeReceiptFromUI'),ctx);
 await ctx.diagnosePortfolioReceiptsReadOnly();return line.textContent;
};
const reply={kind:'syncTradesV2',operationId:'test',status:'ok',receiptState:'PARTIAL'};
assert.match(await runWeb({...reply,partialReason:'SNAPSHOT_REBUILD_PENDING'}),/스냅샷 재계산 대기/);
assert.match(await runWeb(reply),/일부 완료/);
assert.doesNotMatch(await runWeb({...reply,partialReason:'ONLY_SYNTHETIC'}),/ONLY_SYNTHETIC/);
assert.doesNotMatch(await runWeb({...reply,operationId:'wrong',partialReason:'SNAPSHOT_REBUILD_PENDING'}),/스냅샷 재계산 대기/);
console.log('PASS: 29 server read-only receipt cases and 4 PC display cases.');
