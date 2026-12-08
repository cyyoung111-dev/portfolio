import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareOwnerPartialReceiptEvidence} from './prepare-owner-partial-receipt-evidence.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const baseline=prepareCloseQueueRelease().candidate;
const owner='synthetic@example.invalid',projectId='synthetic_Project_1234',workbookId='synthetic_Workbook_1234';
const op='synthetic_TradeRequest_1234',requestHash='a'.repeat(64);
const fields=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
const rows=[fields,['2026-01-06','buy','private-test-account','private-test-name','005930',1,100,'주식','','','','','','tr_fixture100']];
const sha=x=>createHash('sha256').update(String(x)).digest('hex');
const keys={
 receipt:'portfolio_sync_receipt_v2_'+sha('syncTradesV2|'+op),gate:'issue507_writer_gate_v1',
 writer:'trade_ledger_write_unverified_v1',pending:'trade_snapshot_rebuild_pending_v1',
 deferred:'trade_snapshot_rebuild_deferred_v1',finger:'trade_ledger_snapshot_source_sha256_v1',
 proof:'portfolio_sync_snapshot_completion_v1'
};
function setup(options={}){
  let locked=false,releases=0,reads=0,forbidden=0,gateReads=0;
  const vals=new Map();
  const block=()=>{forbidden++;throw Error('unexpected I/O or mutation');};
  const sh={
    getLastRow:()=>rows.length,getLastColumn:()=>14,
    getRange:(r,c,n,m)=>{assert(locked);assert.deepEqual([r,c,n,m],[1,1,2,14]);
      return {getValues:()=>{
        const data=structuredClone(rows);reads++;
        if(options.changedLedger&&reads===2)data[1][5]=2;
        if(options.bothDifferent)data[1][5]=2;
        if(options.badHeader)data[0][13]='WRONG';
        return data;
      },setValues:block,clearContent:block};
    }
  };
  const ss={getId:()=>options.workbook??workbookId,getSheetByName:()=>sh};
  const props={getProperty:k=>{
    assert(locked);assert(Object.values(keys).includes(k),'not a pinned property');
    if(k===keys.gate){gateReads++;if(options.changedGate&&gateReads>1)return JSON.stringify({...JSON.parse(vals.get(k)),barrierAt:1});}
    if(k===keys.pending&&options.changedProps&&reads===2)return '{"from":"2026-01-06"}';
    return vals.get(k)??null;
  },getProperties:block,setProperty:block,deleteProperty:block,setProperties:block};
  const ctx=vm.createContext({
    Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},
      computeDigest:(_alg,value)=>[...createHash('sha256').update(value).digest()],sleep:block},
    Session:{getActiveUser:()=>({getEmail:()=>options.owner??owner}),getEffectiveUser:()=>({getEmail:()=>options.effective??owner})},
    ScriptApp:{getScriptId:()=>options.project??projectId,newTrigger:block,deleteTrigger:block},
    SpreadsheetApp:{getActiveSpreadsheet:()=>ss,openById:block,flush:block},
    LockService:{getScriptLock:()=>({tryLock:n=>{assert.equal(n,1000);return locked=!options.busy;},
      releaseLock:()=>{assert(locked);locked=false;releases++;},waitLock:block})},
    PropertiesService:{getScriptProperties:()=>props},
    UrlFetchApp:{fetch:block},Logger:{log:block},CacheService:{getScriptCache:block}
  });
  vm.runInContext(baseline,ctx);
  ctx.arr=rows.slice(1);
  const rev=vm.runInContext('_issue507GateInside_=true; _tradeV2Revision_(arr);',ctx);
  const normalized=['2026-01-06','buy','private-test-account','private-test-name','005930','1','100','주식','','',''].join('\u001e');
  const fp=sha(JSON.stringify([normalized]));
  const put=(k,v)=>vals.set(k,typeof v==='string'?v:JSON.stringify(v));
  const pin={ownerEmail:owner,projectId,workbookId,operationId:op,requestHash,targetLedgerRevision:rev};
  const gate={releaseId:ctx.ISSUE507_GATE_RELEASE_ID,mode:options.draining?'DRAINING':'OPEN',
    active:options.active?{entry:{name:'writer',startedAt:1}}:{},completed:[],barrierAt:0,finished:0};
  put(keys.gate,options.gateMissing?'':gate);
  const rc={id:op,kind:'syncTradesV2',sourceId:workbookId,requestHash,targetRevision:rev,
    state:'PARTIAL',at:'2026-01-05T05:00:00Z',affectedFrom:'2026-01-05',affectedTo:'2026-01-08',
    ...options.record};
  if(!options.noReceipt)put(keys.receipt,rc);
  put(keys.finger,options.fingerprint??fp);
  if(options.pending)put(keys.pending,{from:options.pending});
  if(options.deferred)put(keys.deferred,{dates:options.deferred});
  if(options.writer)put(keys.writer,{state:'WRITING'});
  if(options.witness)put(keys.proof,{at:'2026-01-07T05:00:00Z',sourceId:workbookId,fingerprint:fp,...options.witness});
  const out=prepareOwnerPartialReceiptEvidence(pin,baseline);
  assert(out.candidate.startsWith(baseline+'\n'));
  assert.equal(out.deploymentAuthorized,false);
  assert.equal(out.liveRunAuthorized,false);
  assert.equal(out.editorOnly,true);
  vm.runInContext(out.candidate.slice(baseline.length),ctx);
  ctx._issue507GateInside_=false;
  const report=vm.runInContext('runOwnerPartialReceiptEvidence()',ctx);
  assert.equal(forbidden,0);
  assert.equal(locked,false);
  assert.equal(ctx._issue507GateInside_,false);
  assert.equal(report.financialWrites,0);
  assert.equal(report.stateChanged,false);
  assert.equal(report.canClearReceipt,false);
  assert.doesNotMatch(JSON.stringify(report),/private-test|005930|synthetic_/);
  return {report,reads,releases,out,pin};
}
const cases=[
 [{},'COMPLETION_WITNESS_MISSING',2],
 [{owner:''},'OWNER_NOT_VERIFIED',0],
 [{effective:'other@example.invalid'},'OWNER_NOT_VERIFIED',0],
 [{project:'project-drift'},'PROJECT_OR_RELEASE_MISMATCH',0],
 [{workbook:'workbook-drift'},'WORKBOOK_MISMATCH',0],
 [{busy:true},'BUSY',0],
 [{active:true},'BUSY',0],
 [{draining:true},'BUSY',0],
 [{gateMissing:true},'READ_EVIDENCE_UNVERIFIED',0],
 [{noReceipt:true},'EXACT_RECEIPT_NOT_FOUND',0],
 [{record:{requestHash:'b'.repeat(64)}},'EXACT_RECEIPT_MISMATCH',0],
 [{record:{targetRevision:'b'.repeat(64)}},'EXACT_RECEIPT_MISMATCH',0],
 [{record:{id:'some-other-request'}},'EXACT_RECEIPT_MISMATCH',0],
 [{record:{sourceId:'other-workbook'}},'EXACT_RECEIPT_MISMATCH',0],
 [{record:{at:'2030-01-07T05:00:00Z'}},'RECEIPT_TIME_UNVERIFIED',0],
 [{writer:true},'LEDGER_WRITE_UNVERIFIED',0],
 [{pending:'2026-01-01'},'REBUILD_PENDING_IN_SCOPE',2],
 [{pending:'2026-02-01'},'GLOBAL_REBUILD_PENDING_OUTSIDE_SCOPE',2],
 [{pending:'2026-02-30'},'QUEUE_FORMAT_UNVERIFIED',2],
 [{deferred:['2026-01-06']},'REBUILD_DEFERRED_IN_SCOPE',2],
 [{deferred:['2026-01-06','2026-01-06']},'QUEUE_FORMAT_UNVERIFIED',2],
 [{record:{affectedTo:''},deferred:['2026-01-06']},'REQUEST_SCOPE_UNVERIFIED',2],
 [{witness:{},deferred:['2026-01-10']},'EXISTING_COMPLETION_EVIDENCE',2],
 [{witness:{at:'2026-01-05T05:00:00Z'}},'COMPLETION_WITNESS_NOT_CURRENT',2],
 [{witness:{sourceId:'different-source'}},'COMPLETION_WITNESS_NOT_CURRENT',2],
 [{witness:{fingerprint:'f'.repeat(64)}},'COMPLETION_FINGERPRINT_UNVERIFIED',2],
 [{record:{state:'FAILED'}},'RECEIPT_FAILED',2],
 [{record:{state:'COMPLETE'}},'EXISTING_COMPLETION_EVIDENCE',2],
 [{record:{state:'SOURCE_VERIFIED'}},'COMPLETION_FINGERPRINT_UNVERIFIED',2],
 [{badHeader:true},'LEDGER_READ_UNVERIFIED',1],
 [{bothDifferent:true},'LEDGER_CHANGED',2],
 [{changedLedger:true},'STATE_CHANGED',2],
 [{changedProps:true},'STATE_CHANGED',2],
 [{changedGate:true},'STATE_CHANGED',2]
];
for(const [fixture,wanted,reads] of cases) {
  const x=setup(fixture);
  assert.equal(x.report.reason,wanted,JSON.stringify(fixture));
  assert.equal(x.reads,reads,JSON.stringify(fixture));
  assert(x.releases<=1);
}
const {out,pin}=setup();
assert.throws(()=>assertGasReleaseReady(out.candidate),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
assert.throws(()=>prepareOwnerPartialReceiptEvidence({...pin,operationId:'BAD\nDATA'},baseline),/operation ID/);
assert.throws(()=>prepareOwnerPartialReceiptEvidence(pin,baseline+'\n'),/exact v376/);
assert.throws(()=>prepareOwnerPartialReceiptEvidence({...pin,extraSecret:'x'},baseline),/exact six/);
assert(!out.candidate.slice(baseline.length).includes('function doPost'));
assert(!out.candidate.slice(baseline.length).includes('function doGet'));
console.log('OWNER_PARTIAL_RECEIPT_EVIDENCE_PASS '+(cases.length+6)+' cases; exact v376, same request, no deployed actions');
