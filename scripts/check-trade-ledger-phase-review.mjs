import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareLedgerSeparation,describePortfolioPhases} from './prepare-trade-ledger-phase-review.mjs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

const original=process.argv[2] ? fs.readFileSync(process.argv[2],'utf8') : prepareCloseQueueRelease().candidate;
const {gas,sourceBlob,rollbackBlob,deploymentAuthorized}=prepareLedgerSeparation(original);
assert.equal(deploymentAuthorized,false);
assert.equal(rollbackBlob,'bb3034c4689379bb8c035fe8287e8de76fe6a829');
const date='2026-12-04',later='2026-12-07';
const headers=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
const prior=[date,'매수','fixture','Synthetic','005930',1,100,'주식','','','','','','tr_fixture_v2_old'];
const txn={date,tradeType:'매수',acct:'fixture',name:'Synthetic',code:'005930',qty:2,price:100,assetType:'주식',id:prior[13]};
const operationId='pr_offline_comparison_fixture_1208';
const workbookId='synthetic_fixture_workbook';
const serial=o=>JSON.parse(JSON.stringify(o));
const fail=()=>assert.fail('Unexpected network, writer admission or trigger action');
let cases=0;
function rig(source=gas,options={}) {
  const propsMap=new Map(), trace=[];
  const count=options.rows||1;
  const previous=Array.from({length:count},(_,i)=>{const row=prior.slice();if(i)row[13]+='_'+i;return row;});
  let table=[headers.slice(),...previous.map(r=>r.slice())], lockHeld=false, forbidMutation=false;
  const traffic={propertyReads:0,propertyWrites:0,propertyDeletes:0,sheetReads:0,sheetWrites:0,maxReceiptBytes:0};
  const sheet={
    getLastRow:()=>table.length,getLastColumn:()=>Math.max(0,...table.map(r=>r.length)),
    getParent:()=>({getSpreadsheetTimeZone:()=> 'Asia/Seoul'}),
    getRange(start,col,rowCount,colCount){return {
      getValues(){traffic.sheetReads++;trace.push('sheet.read');return table.slice(start-1,start-1+rowCount).map(r=>r.slice(col-1,col-1+colCount));},
      setValues(values){traffic.sheetWrites++;assert.equal(forbidMutation,false);trace.push('sheet.write');values.forEach((r,i)=>{table[start-1+i]=r.slice();});return this;},
      setBackground(){return this;},setFontColor(){return this;},setFontWeight(){return this;}
    };},
    clearContents(){assert.equal(forbidMutation,false);trace.push('sheet.clear');table=[];}
  };
  const ss={getId:()=>workbookId,getSheetByName:()=>sheet,insertSheet:fail};
  const ctx=vm.createContext({
    Logger:{log(){}},SpreadsheetApp:{flush(){}},UrlFetchApp:{fetch:fail},ScriptApp:{newTrigger:fail,getProjectTriggers:fail},
    LockService:{getScriptLock:()=>({tryLock(){if(lockHeld)return false;lockHeld=true;return true;},waitLock(){
      if(lockHeld)throw Error('TEST_LOCK_HELD');lockHeld=true;},releaseLock(){lockHeld=false;}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>{traffic.propertyReads++;return propsMap.get(key)||null;},
      setProperty(key,v){
        assert.equal(forbidMutation,false);
        traffic.propertyWrites++;
        if(key.startsWith('portfolio_sync_receipt_v2_'))
          traffic.maxReceiptBytes=Math.max(traffic.maxReceiptBytes,Buffer.byteLength(v));
        const kind=key.startsWith('portfolio_sync_receipt_v2_')&&JSON.parse(v).ledgerWriteWitness ? 'witness' : null;
        trace.push('property.set:'+key+(kind?':'+kind:''));
        if(kind&&options.failWitness==='set')throw Error('TEST_WITNESS_STORAGE_FAILURE');
        propsMap.set(key,v);
        if(kind&&options.failWitness==='verify')propsMap.delete(key);
      },
      deleteProperty(key){traffic.propertyDeletes++;assert.equal(forbidMutation,false);trace.push('property.delete:'+key);propsMap.delete(key);}
    })},
    Utilities:{formatDate:(d,_tz,pattern)=>pattern==='yyyy-MM-dd'?d.toISOString().slice(0,10):d.toISOString(),
      DigestAlgorithm:{SHA_256:'SHA-256'},Charset:{UTF_8:'utf8'},computeDigest:(_algorithm,value)=>[...createHash('sha256').update(String(value)).digest()]},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:data=>({getContent:()=>data,setMimeType(){return this;}})}
  });
  vm.runInContext(source,ctx);ctx._issue507GateInside_=true;
  Object.assign(ctx,{
    getss:()=>ss,getCodeItems:()=>[],_portfolioLedgerMasterConflict_:()=>null,_setCodeColumnText(){},
    _backupSheetBeforeWrite:()=>null,
    _earliestChangedTradeDate:()=>date,_touchSnapshotIntegritySourceRevision(){},
    _latestConfirmedSnapshotDate:()=>later,
    rebuildDailySnapshots:()=>{
      assert.equal(forbidMutation,false);trace.push('snapshot.rebuild');
      if(options.rebuildThrow)throw Error('TEST_SNAPSHOT_ERROR');
      return options.snapshotOk?{errors:[]}:{errors:[{date,message:'fixture pending'}]};
    },
    _markSnapshotBackupStatus(){},_cleanupCurrentSystemBackup:fail
  });
  const intended=options.empty?[]:[txn,...previous.slice(1).map(row=>({...txn,id:row[13],qty:1}))];
  const params={action:'syncTradesV2',data:JSON.stringify(intended),kind:'syncTradesV2',tradeLedgerProtocolVersion:'2',
    operationId,expectedLedgerRevision:ctx._tradeV2Revision_(previous),intents:JSON.stringify([
      {type:options.empty?'delete':'update',id:prior[13],beforeHash:ctx._tradeV2RowHash_(prior)}]),
    ...(options.empty?{explicitEmpty:'1',rebuildFrom:date}:{})};
  const input=ctx._tradeV2ReceiptInput_(params);
  ctx.forOfflineTest=params;
  const run=()=>JSON.parse(ctx.handleTradeSyncV2WithReceipt_(params).getContent());
  const phase=(override={},noOption=false)=>{
    forbidMutation=true;
    try{return JSON.parse(ctx.handleTradeV2ReceiptReadOnly_({...params,...(!noOption?{includeReceiptPhases:'1'}:{}),...override}).getContent());}
    finally{forbidMutation=false;}
  };
  const receipt=()=>JSON.parse(propsMap.get(input.key)||'null');
  const record=value=>propsMap.set(input.key,JSON.stringify(value));
  return {ctx,trace,traffic,propsMap,phase,run,receipt,record,params,input,
    killAt:point=>{
      assert.ok(point==='rebuildDailySnapshots'||point==='_verifyTradeWrittenRange');
      assert.throws(()=>vm.runInContext(point+'=function(){while(true){}};handleTradeSyncV2WithReceipt_(forOfflineTest)',ctx,{timeout:160}),/timed out/);
      lockHeld=false; // GAS owns the actual process lock; reset only the fixture lock.
    },
    ledgerQty:()=>table[1]?.[5], setQty:n=>table[1][5]=n
  };
}
function pair(p,receipt,ledger,snapshot){
 assert.equal(p.receiptState,receipt);
 assert.deepEqual(p.phases,{ledgerState:ledger,snapshotState:snapshot});cases++;
}
const PROVEN='VERIFIED_AT_WRITE',UNKNOWN='UNVERIFIED';
const old=rig(original);
assert.equal(old.run().errorCode,'SYNC_RECEIPT_PARTIAL');
assert.equal(old.ledgerQty(),2);
assert.equal(old.phase().receiptState,'PARTIAL');
assert.equal(old.receipt().ledgerWriteWitness,undefined);cases++;
const partial=rig();
assert.equal(partial.run().errorCode,'SYNC_RECEIPT_PARTIAL');
assert.equal(partial.ledgerQty(),2);assert.equal(partial.receipt().state,'PARTIAL');
const witness=partial.receipt().ledgerWriteWitness;
assert.equal(witness.revision,partial.input.targetRevision);
assert.equal(witness.requestHash,partial.input.requestHash);
const firstWitness=partial.trace.findIndex(s=>s.endsWith(':witness'));
const clearFence=partial.trace.findIndex(s=>s==='property.delete:'+partial.ctx.TRADE_LEDGER_WRITE_JOURNAL_KEY);
assert.ok(partial.trace.lastIndexOf('sheet.read',firstWitness)>partial.trace.lastIndexOf('sheet.write',firstWitness));
assert.ok(firstWitness<clearFence&&clearFence<partial.trace.indexOf('snapshot.rebuild'));cases++;
pair(partial.phase(),'PARTIAL',PROVEN,'PENDING');
assert.equal(partial.phase({},true).phases,undefined);cases++;
const beforeReplay=partial.trace.length;
assert.equal(partial.run().errorCode,'SYNC_RECEIPT_PARTIAL');
assert.equal(partial.trace.slice(beforeReplay).some(l=>/sheet\.write|sheet\.clear|snapshot\.rebuild/.test(l)),false);cases++;
const syncOk=rig(gas,{snapshotOk:true});
assert.equal(syncOk.run().receiptState,'COMPLETE');
pair(syncOk.phase(),'COMPLETE',PROVEN,'VERIFIED_COMPLETE');
const empty=rig(gas,{snapshotOk:true,empty:true});
assert.equal(empty.run().receiptState,'COMPLETE');
assert.equal(empty.ledgerQty(),undefined);
pair(empty.phase(),'COMPLETE',PROVEN,'VERIFIED_COMPLETE');
const interrupted=rig();
interrupted.killAt('rebuildDailySnapshots');
assert.equal(interrupted.ledgerQty(),2);
assert.equal(interrupted.receipt().state,'STARTED');
pair(interrupted.phase(),'PARTIAL',PROVEN,UNKNOWN); // affectedTo not yet durably stamped
const beforeWitness=rig();
beforeWitness.killAt('_verifyTradeWrittenRange');
assert.equal(beforeWitness.ledgerQty(),2); // sheet may have exact target, no proof
assert.equal(beforeWitness.receipt().ledgerWriteWitness,undefined);
assert.ok(beforeWitness.propsMap.has(beforeWitness.ctx.TRADE_LEDGER_WRITE_JOURNAL_KEY));
pair(beforeWitness.phase(),'PARTIAL',UNKNOWN,UNKNOWN);
for(const failWitness of ['set','verify']){
  const failed=rig(gas,{failWitness});
  assert.equal(failed.run().errorCode,'SYNC_RECEIPT_PARTIAL');
  assert.equal(failed.ledgerQty(),2);
  assert.ok(failed.propsMap.has(failed.ctx.TRADE_LEDGER_WRITE_JOURNAL_KEY));
  assert.equal(failed.trace.includes('snapshot.rebuild'),false);
  pair(failed.phase(),'PARTIAL',UNKNOWN,UNKNOWN);
  assert.equal(failed.run().errorCode,'SYNC_RECEIPT_PARTIAL');
}
const thrown=rig(gas,{rebuildThrow:true});thrown.run();pair(thrown.phase(),'PARTIAL',PROVEN,'PENDING');
for(const changes of [{sourceId:'other-book'},{requestHash:'c'.repeat(64)},{id:'other_operation_012345678'}]){
  const x=rig();x.run();x.record({...x.receipt(),...changes});
  pair(x.phase(),'CONFLICT',UNKNOWN,UNKNOWN);
}
for(const changes of [{sourceId:'other-book'},{requestHash:'c'.repeat(64)},{id:'other_operation_012345678'},{revision:'c'.repeat(64)},{at:'1999-01-01'}]){
  const x=rig();x.run();const r=x.receipt();r.ledgerWriteWitness={...r.ledgerWriteWitness,...changes};x.record(r);
  pair(x.phase(),'PARTIAL',UNKNOWN,UNKNOWN);
}
const historic=rig();historic.run();const hist=historic.receipt();delete hist.ledgerWriteWitness;historic.record(hist);
pair(historic.phase(),'PARTIAL',UNKNOWN,UNKNOWN);
const unrelated=rig();unrelated.run();
unrelated.propsMap.set(unrelated.ctx.TRADE_SNAPSHOT_REBUILD_PENDING_KEY,JSON.stringify({from:'2026-12-08'}));
pair(unrelated.phase(),'PARTIAL',PROVEN,UNKNOWN);
const laterChange=rig(gas,{snapshotOk:true});laterChange.run();laterChange.setQty(3);
pair(laterChange.phase(),'CHANGED',PROVEN,UNKNOWN);
const deferred=rig();deferred.run();deferred.propsMap.delete(deferred.ctx.TRADE_SNAPSHOT_REBUILD_PENDING_KEY);
deferred.propsMap.set(deferred.ctx.TRADE_SNAPSHOT_DEFERRED_DATES_KEY,JSON.stringify({dates:[date]}));
pair(deferred.phase(),'PARTIAL',PROVEN,'PENDING');
const unconfirmed=describePortfolioPhases({expected:partial.params,receipt:historic.phase(),quoteState:'READY'});
assert.deepEqual(unconfirmed,{ledger:UNKNOWN,snapshot:UNKNOWN,readOnly:'READY'});cases++;
const linked=describePortfolioPhases({expected:partial.params,receipt:partial.phase(),quoteState:'UNAVAILABLE'});
assert.deepEqual(linked,{ledger:PROVEN,snapshot:'PENDING',readOnly:'UNAVAILABLE'});cases++;
const wrong=describePortfolioPhases({expected:{...partial.params,operationId:'wrong-operation-id'},receipt:partial.phase(),quoteState:'READY'});
assert.deepEqual(wrong,{ledger:UNKNOWN,snapshot:UNKNOWN,readOnly:'READY'});cases++;
console.log('LEDGER_PHASE_SEPARATION_PASS cases='+cases+' liveCalls=0 readsMutated=0 pinnedCandidate='+sourceBlob);

// Exercise the same fixture at representative and larger batch sizes.
const outcomes=[];
for(const rows of [350,1000]){
 const base=rig(original,{rows});
 const next=rig(gas,{rows});
 for(const r of [base,next]){
  assert.equal(r.run().errorCode,'SYNC_RECEIPT_PARTIAL');
  assert.equal(r.ledgerQty(),2);
 }
 assert.equal(next.traffic.propertyReads-base.traffic.propertyReads,3);
 assert.equal(next.traffic.propertyWrites-base.traffic.propertyWrites,1);
 assert.equal(next.traffic.propertyDeletes,base.traffic.propertyDeletes);
 assert.equal(next.traffic.sheetReads,base.traffic.sheetReads);
 assert.equal(next.traffic.sheetWrites,base.traffic.sheetWrites);
 const before={...next.traffic};
 assert.equal(next.phase().phases.ledgerState,'VERIFIED_AT_WRITE');
 assert.equal(next.phase().phases.snapshotState,'PENDING');
 assert.equal(next.traffic.propertyWrites,before.propertyWrites);
 assert.equal(next.traffic.sheetWrites,before.sheetWrites);
 assert.equal(next.run().errorCode,'SYNC_RECEIPT_PARTIAL');
 assert.equal(next.traffic.sheetWrites,before.sheetWrites);
 for(const failWitness of ['set','verify']){
  const failure=rig(gas,{rows,failWitness});
  assert.equal(failure.run().errorCode,'SYNC_RECEIPT_PARTIAL');
  assert.ok(failure.propsMap.has(failure.ctx.TRADE_LEDGER_WRITE_JOURNAL_KEY));
  assert.equal(failure.trace.includes('snapshot.rebuild'),false);
  const writes=failure.traffic.sheetWrites;
  assert.equal(failure.run().errorCode,'SYNC_RECEIPT_PARTIAL');
  assert.equal(failure.traffic.sheetWrites,writes);
 }
 outcomes.push({rows,extraPropertyReads:3,extraPropertyWrites:1,extraSheetCalls:0,
   exampleReceiptBytes:before.maxReceiptBytes});
}
console.log('ROUNDTRIP_CAPACITY_FIXTURE_PASS '+JSON.stringify(outcomes));
