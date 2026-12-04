// Strictly offline; execute exact reviewed 9.319 helpers in a faked container.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {planTradeSnapshotImpact} from './plan-trade-snapshot-impact-readonly.mjs';
import {tradeV2Revision,tradeV2RowHash} from './trade-ledger-v2-oracle.mjs';
const trade=(id,date,patch={})=>({id:'tr_'+id,date,tradeType:'buy',acct:'fixture',
  name:'fictional',code:'000001',qty:1,price:1000,memo:'',assetType:'주식',...patch});
const old=[...Array.from({length:337},(_,i)=>trade('base'+String(i).padStart(4,'0'),'2026-01-02')),
  trade('moving00','2026-08-28')];
const moved={...old.at(-1),date:'2026-09-01'};
const fresh=Array.from({length:12},(_,i)=>trade('fresh'+String(i).padStart(4,'0'),
  i<8?'2026-09-29':'2026-12-03'));
const after=[...old.slice(0,-1),moved,...fresh];
const intents=[{type:'update',id:moved.id,beforeHash:tradeV2RowHash(old.at(-1))},
  ...fresh.map(row=>({type:'create',id:row.id}))];
const opts={before:old,after,intents,expectedRevision:tradeV2Revision(old),
  pendingFrom:'2026-01-01',latestSnapshotDate:'2026-12-04'};
const output=planTradeSnapshotImpact(opts);
assert.deepEqual(output,{ok:true,changedTradeDates:['2026-08-28','2026-09-01','2026-09-29','2026-12-03'],
  tradeImpactFrom:'2026-08-28',snapshotImpact:{from:'2026-08-28',to:'2026-12-04'},
  affectedDatesKnown:true,existingPendingFrom:'2026-01-01',queueWasChanged:false,originalDataWritten:false});
assert.equal(planTradeSnapshotImpact({...opts,expectedRevision:'stale'}).errorCode,'TRADE_LEDGER_REVISION_CONFLICT');
assert.equal(planTradeSnapshotImpact({...opts,after:[...after,after.at(-1)]}).errorCode,'TRADE_ID_DUPLICATE');
assert.equal(planTradeSnapshotImpact({...opts,intents:intents.slice(1)}).errorCode,'TRADE_UPDATE_INTENT_REQUIRED');
assert.equal(planTradeSnapshotImpact({...opts,after:[...after.slice(0,-1)]}).errorCode,'TRADE_INTENT_CONFLICT');
assert.equal(planTradeSnapshotImpact({...opts,latestSnapshotDate:'2026-02-30'}).errorCode,'SNAPSHOT_IMPACT_INVALID_BOUNDARY');
assert.equal(planTradeSnapshotImpact({...opts,latestSnapshotDate:'2026-08-27'}).snapshotImpact,null);
assert.equal(planTradeSnapshotImpact({...opts,latestSnapshotDate:''}).affectedDatesKnown,false);
const a=trade('order01','2026-01-02'),b=trade('order02','2026-01-02',{tradeType:'split',ratio:2}),
  c=trade('order03','2026-08-28');
const order=[a,b,c];
const unchanged={before:order,intents:[],expectedRevision:tradeV2Revision(order)};
assert.equal(planTradeSnapshotImpact({...unchanged,after:[c,a,b]}).tradeImpactFrom,'');
assert.equal(planTradeSnapshotImpact({...unchanged,after:[c,b,a]}).tradeImpactFrom,'2026-01-02');
const fx={...a,priceRaw:1,fxRateAtBuy:1000};
const fxUpdate={...fx,priceRaw:2,fxRateAtBuy:500};
assert.equal(planTradeSnapshotImpact({before:[fx],after:[fxUpdate],expectedRevision:tradeV2Revision([fx]),
  intents:[{type:'update',id:fx.id,beforeHash:tradeV2RowHash(fx)}]}).tradeImpactFrom,a.date);
assert(!JSON.stringify(output).includes('fictional'));

const s=prepareCloseQueueRelease().candidate;
function extract(name){
 const i=s.indexOf('function '+name+'('),j=s.indexOf('\n}',i);
 assert(i>=0&&j>i);
 return s.slice(i,j+2);
}
const writer=extract('handleSyncTrades');
assert(writer.indexOf('_setPendingTradeSnapshotRebuild(affectedFrom)')<writer.indexOf('sh.clearContents()'));
assert(writer.indexOf('_verifyTradeWrittenRange')<writer.indexOf('rebuildDailySnapshots'));
const start=writer.indexOf('if (snapshotRebuild && snapshotRebuild.errors');
assert(start>writer.indexOf('rebuildDailySnapshots')&&writer.indexOf('_recordTradeLedgerFingerprint_',start)>start,
  'the current writer records its fingerprint only after Snapshot succeeds');
const props=new Map([['sha','old-sha'],['queue',JSON.stringify({from:'2026-08-28'})]]);
const gas=vm.createContext({_issue507GateInside_:true,TRADE_LEDGER_FINGERPRINT_KEY:'sha',
 TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'queue',CONFIG:{SHEET_SNAPSHOT:'fixture'},
 _tradeLedgerContentFingerprint_:()=> 'new-verified-sha',_normalizeDate:v=>String(v||''),
 _touchSnapshotIntegritySourceRevision:()=>{},
 PropertiesService:{getScriptProperties:()=>({
   getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})}});
for(const fn of ['_readPendingTradeSnapshotRebuild','_setPendingTradeSnapshotRebuild',
  '_tradeSnapshotRebuildFromSheetEdit','_detectExternalTradeLedgerChanges_'])vm.runInContext(extract(fn),gas);
const workbook={getSheetByName:()=>({getLastRow:()=>3,
  getRange:()=>({getValues:()=>[['2025-12-31'],['2026-01-02']]})})};
// After a verified ledger write but unsuccessful Snapshot replay the old
// fingerprint is still persisted. The real hourly detector widens the queue.
assert.equal(gas._detectExternalTradeLedgerChanges_(workbook).state,'CHANGED');
assert.equal(gas._readPendingTradeSnapshotRebuild().from,'2025-12-31');
// Design experiment only: if source proof is advanced while its precise
// pending range stays durable, the same worker does not widen that range.
props.set('queue',JSON.stringify({from:'2026-08-28'}));
assert.equal(gas._detectExternalTradeLedgerChanges_(workbook).state,'UNCHANGED');
assert.equal(gas._readPendingTradeSnapshotRebuild().from,'2026-08-28');
gas._setPendingTradeSnapshotRebuild('2025-12-31');
gas._setPendingTradeSnapshotRebuild('2026-08-28');
assert.equal(gas._readPendingTradeSnapshotRebuild().from,'2025-12-31',
 'legacy pending is never advanced by a narrower write');
console.log('읽기 전용 범위 대사 및 GAS 9.319 격리 재현 PASS');
