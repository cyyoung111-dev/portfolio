import assert from 'node:assert/strict';
import vm from 'node:vm';
import {worker} from './prepare-snapshot-deferred-readback-review.mjs';
const a='2026-01-10', b='2026-01-11', cur='2026-12-01', next='2026-12-02';
function run(f={}){
 let pending=f.pending?{from:cur}:null;
 const ds={dates:f.dates??[],cursor:f.cursor??''};
 let writes=0,receipts=0,lockCalls=0;
 const ctx={CONFIG:{SHEET_SNAPSHOT:'스냅샷'},TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'pending',
  _issue507GateInside_:true,getss:()=>({getId:()=>f.foreign?'foreign':'!ISOLATED_MATCHED_PREFIX_FIXTURE!',getSheetByName:()=>({getLastRow:()=>2})}),
  LockService:{getScriptLock(){lockCalls++;return {tryLock:()=>true,releaseLock(){}}}},
  Logger:{log(){}}, _tradeLedgerWriteUnverified_:()=>false,_detectExternalTradeLedgerChanges_:()=>({state:'STABLE'}),
  _latestConfirmedSnapshotDate:()=>cur,_collectTradeSnapshotWorkerDates_:()=>({complete:true,dates:{[cur]:true}}),
  _markTradeSnapshotWorkerResult_:r=>r,_assessTradeSnapshotWorkerDate_:()=>({state:f.state??'VALID'}),
  _readPendingTradeSnapshotRebuild:()=>pending,
  PropertiesService:{getScriptProperties:()=>({setProperty(_k,v){pending=JSON.parse(v);writes++;}})},
  _clearPendingTradeSnapshotRebuild(){pending=null;writes++;},
  _readTradeSnapshotDeferredState_:()=>structuredClone(ds),
  _clearTradeSnapshotDeferredDate_(d){
    if(f.loseClear)return;
    ds.dates=f.loseOther?[]:ds.dates.filter(x=>x!==d);
    if(!ds.dates.length)ds.cursor='';
  },
  _writeTradeSnapshotDeferredState_(v){if(!f.loseCursor)Object.assign(ds,structuredClone(v));},
  _deferTradeSnapshotDate_(d){ds.dates=[...new Set([...ds.dates,d])].sort();},
  _dateOffset:()=>next,_recordPortfolioSyncSnapshotCompletion_(){receipts++;}
 };
 const result=vm.runInNewContext('('+worker+')()',ctx);
 return {result,receipts,writes,lockCalls,pending};
}
for(const [f,state,writes,receipts] of [
 [{foreign:true},'REVIEW_ONLY',0,0],[{pending:true},'COMPLETED',2,1],
 [{pending:true,dates:[a]},'DEFERRED_OUTSTANDING',2,1],
 [{pending:true,dates:[a,cur],loseOther:true},'PENDING',0,0],
 [{pending:true,dates:[cur],loseClear:true},'PENDING',0,0],
 [{dates:[a,b]},'DEFERRED_OUTSTANDING',0,1],
 [{dates:[a]},'DEFERRED_RESOLVED',0,1],[{dates:[a],loseClear:true},'PENDING',0,0],
 [{dates:[a,b],loseOther:true},'PENDING',0,0],
 [{dates:[a,b],state:'DEFERRED',loseCursor:true},'PENDING',0,0],
 [{dates:[a,b],state:'DEFERRED'},'DEFERRED_RETRY',0,0]
]){
 const x=run(f);assert.equal(x.result.status,state,JSON.stringify(f));assert.equal(x.writes,writes);
 assert.equal(x.receipts,receipts);
 if(f.foreign)assert.equal(x.lockCalls,0);
 if(f.pending&&state==='PENDING')assert.equal(x.pending?.from,cur);
}
console.log('SNAPSHOT_QUEUE_READBACK_PASS cases=11 productionCalls=0');
