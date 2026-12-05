// Strictly offline; execute exact reviewed 9.319 helpers in a faked container.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {planTradeSnapshotImpact} from './plan-trade-snapshot-impact-readonly.mjs';
import {tradeV2Revision,tradeV2RowHash} from './trade-ledger-v2-oracle.mjs';
import {createHash} from 'node:crypto';
import {planTradeSnapshotCodeScope, snapshotStoredBatchDigest} from './plan-trade-snapshot-code-scope-review.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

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

// Instrument-level planning fixtures also run on the existing required CI path.
{
  const exact=prepareTradeSnapshotRelease().candidate;
  const deployedBase=prepareCloseQueueRelease().candidate;
  const A='000001',B='03473K',C='NVDA', F='F00002', Z='000002';
  const aug='2026-08-28', sep='2026-09-01', next='2026-09-02', last='2026-09-03';
  const bookCodes=[A,B,C,F,Z];
  const row=(id,date,code,change={})=>({id:'tr_fixture_'+id,date,code,name:'Asset '+code,tradeType:'buy',
    qty:2,price:100,acct:'fixture',assetType:'주식',...change});
  const gst=r=>[r.date,r.tradeType,r.acct,r.name,r.code,r.qty,r.price,r.assetType,r.memo,r.ratio,r.fractionalCash];
  const digest=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
  const json=o=>JSON.parse(JSON.stringify(o));
  const context=vm.createContext({CONFIG:{SHEET_TRADES:'trade',SHEET_PH:'price'},Logger:{log(){}},_readFundUnits:()=>[],
    _applyFundUnitLifecycleToSnapshotHoldings:()=>{},_isFundCode:k=>/^F[0-9]{5}$/.test(k),
    getCodeItems:()=>bookCodes.map(code=>({code,name:'Asset '+code,currency:code===C?'USD':'KRW'})),
    getPriceHistoryRow:(_s,d)=>({...prices[d]}),
    _getPriceSourceByDate:(_s,d)=>Object.fromEntries(bookCodes.map(c=>[c,{src:c===C?'YAHOO_REGULAR_CLOSE':'KRX'}])),
    _getFundEvaluationAtDate:(_s,_c,d)=>({evalAmt:prices[d][F],sourceDate:d,carried:false}),
    _getHistoricalExchangeRates:(_s,currencies,d)=>currencies.includes('USD')?{USD:fx[d]}:{},
    getLatestPriceHistoryEntries:()=>({}),_dedupeSnapshotRows:rows=>rows});
  for (const n of ['_normalizeDate','_cleanCode','_snapshotHoldingState','_applyHoldingTrade','_buildHoldingsByRequestedDate','calcHoldingsAtDate',
   '_calcCodeHoldingsAtDate','_buildSnapshotRowsFromTradeAndPriceHistory']) {
    const match=exact.match(new RegExp('^function '+n+'\\([^]*?^\\}','m'));
    assert.ok(match,n);
    assert.equal(match[0],deployedBase.match(new RegExp('^function '+n+'\\([^]*?^\\}','m'))?.[0],'9.319/9.320 valuation parity: '+n);
    vm.runInContext(match[0],context);
  }
  const fixtureDates=[aug,sep,next,last];
  const prices=Object.fromEntries(fixtureDates.map((d,i)=>[d,{[A]:120+i,[B]:70+i,[C]:2+i,[F]:200+i,[Z]:160+i}]));
  const fx=Object.fromEntries(fixtureDates.map((d,i)=>[d,1300+i]));
  const amounts=(trades,date)=>{
    const source=trades.map(gst);
    const wb={getSheetByName:n=>{
      if(n==='price')return null;assert.equal(n,'trade');return {getLastRow:()=>source.length+1,getLastColumn:()=>11,
        getRange:()=>({getValues:()=>source.map(r=>r.slice())})};
    }};
    return json(context._buildSnapshotRowsFromTradeAndPriceHistory(wb,date,true));
  };
  function proposal(before,after,from=aug,{dates=fixtureDates.filter(d=>d>=from),pendingFrom='2026-01-07'}={}) {
   const a=new Map(before.map(r=>[r.id,r])), b=new Map(after.map(r=>[r.id,r]));
   const intents=[];
   for(const [id,r] of a){
     if(!b.has(id))intents.push({id,type:'delete',beforeHash:tradeV2RowHash(r)});
     else if(tradeV2RowHash(b.get(id))!==tradeV2RowHash(r))intents.push({id,type:'update',beforeHash:tradeV2RowHash(r)});
   }
   for(const [id] of b)if(!a.has(id))intents.push({id,type:'create'});
   const days=dates.map(date=>({date,sourceState:'CONFIRMED',sourceErrors:[],conflicts:[],
     beforeHoldingsComplete:true,afterHoldingsComplete:true,
     expectedBefore:amounts(before,date),expectedAfter:amounts(after,date),stored:amounts(before,date)}));
   const source=digest([prices,fx]), state=snapshotStoredBatchDigest(days);
   return {before,after,intents,catalogCodes:bookCodes,expectedRevision:tradeV2Revision(before),
    latestClosedSnapshotDate:last,pendingFrom,batch:{from,to:last,coverage:'CONFIRMED_SNAPSHOT_DATES',
    ledgerBefore:tradeV2Revision(before),ledgerAfter:tradeV2Revision(after),
    sourceDigestBefore:source,sourceDigestAfter:source,storedDigestBefore:state,storedDigestAfter:state,confirmedDates:dates,days}};
  }
  const moved=row('date',aug,A), unaffected=row('stable',aug,B), fund=row('fund',aug,F), dollar=row('dollar',aug,C);
  const before=[moved,unaffected,fund,dollar], after=[{...moved,date:sep},unaffected,fund,dollar];
  let count=0;
  const test=(_label,fn)=>{fn();count++;};
  const expect=(r,mode)=>{assert.equal(r.mode,mode);assert.equal(r.originalDataWritten,false);
   assert.equal(r.queueWasChanged,false);assert.equal(r.deploymentAuthorized,false);return r;};
  const p=()=>proposal(before,after);
  const scoped=(o=p())=>expect(planTradeSnapshotCodeScope(o),'SCOPED_REVIEW_ONLY');
  const fallback=(o,reason)=>assert.equal(expect(planTradeSnapshotCodeScope(o),'EXISTING_REBUILD_REQUIRED').reason,reason);
  const restamp=o=>{o.batch.storedDigestBefore=o.batch.storedDigestAfter=snapshotStoredBatchDigest(o.batch.days);return o;};
  test('date move only changes the old covered date despite the date-range replay',()=>{
   const o=p(), r=scoped(o);
   assert.deepEqual(r.impactByCode,[{code:A,from:aug}]);
   assert.deepEqual(r.affected,[{date:aug,code:A,action:'REMOVE'}]);
   assert.equal(r.unchangedRows,15);assert.equal(r.existingQueueResolved,false);
   assert.equal(r.existingPendingFrom,'2026-01-07');assert.equal(r.retryFrom,'2026-01-07');
   assert.equal(o.batch.days[1].expectedAfter.find(r=>r[1]===C)[7],7806);
  });
  test('physical order across different codes does not widen the work',()=>{
   expect(planTradeSnapshotCodeScope(proposal(before,[dollar,fund,unaffected,moved])),'NO_HISTORICAL_TRADE_IMPACT');
  });
  const buy=row('buy',aug,A), sell=row('sell',sep,A,{tradeType:'sell',qty:1});
  const split=row('split',sep,A,{tradeType:'split',ratio:2});
  test('same-day split and sell order changes quantities',()=>{
   const o=proposal([buy,sell,split],[buy,split,sell],sep), r=scoped(o);
   assert.deepEqual(r.impactByCode,[{code:A,from:sep}]);
   assert.equal(o.batch.days[0].expectedBefore[0][3],2);
   assert.equal(o.batch.days[0].expectedAfter[0][3],3);
   assert.equal(r.affected.length,3);
  });
  test('chronological ordering makes cross-date physical order immaterial in 9.319 and 9.320',()=>{
   const o=proposal([buy,sell],[sell,buy]);
   expect(planTradeSnapshotCodeScope(o),'NO_HISTORICAL_TRADE_IMPACT');
   for(const d of o.batch.days)assert.deepEqual(d.expectedBefore,d.expectedAfter);
  });
  test('code move handles old and new identities only',()=>{
   const o=proposal(before,[{...moved,code:Z,date:sep},unaffected,fund,dollar]),r=scoped(o);
   assert.deepEqual(r.impactByCode,[{code:A,from:aug},{code:Z,from:sep}]);
   assert.deepEqual(r.affected.map(x=>x.action),['REMOVE','REMOVE','ADD','REMOVE','ADD','REMOVE','ADD']);
  });
  test('final sold lot or deleted trade can make exactly one row absent',()=>{
   const o=proposal(before,[unaffected,fund,dollar]),r=scoped(o);
   assert.equal(r.affected.length,4);assert.ok(r.affected.every(x=>x.action==='REMOVE'&&x.code===A));
  });
  test('trades after the last confirmed snapshot do not queue old dates',()=>{
   const future=row('future','2026-09-04',Z);
   const r=expect(planTradeSnapshotCodeScope(proposal(before,[...before,future],'2026-09-04')),'NO_HISTORICAL_TRADE_IMPACT');
   assert.equal(r.existingPendingFrom,'2026-01-07');
  });
  test('replay with already applied changes is idempotent',()=>{
   const o=p();o.batch.days[0].stored=json(o.batch.days[0].expectedAfter);
   assert.deepEqual(scoped(restamp(o)).affected,[]);
  });
  test('separate USD evaluator stays intact; historical share change is scoped',()=>{
   const o=proposal(before,[moved,unaffected,fund,{...dollar,qty:4}]),r=scoped(o);
   assert.equal(r.affected.length,4);assert.ok(r.affected.every(x=>x.code===C&&x.action==='UPDATE'));
  });
  test('contiguous coverage may omit confirmed non-snapshot days, but never omit a supplied confirmed date',()=>{
   const noEvent=proposal(before,after,aug,{dates:[aug,sep,last]});assert.equal(scoped(noEvent).affected.length,1);
   const o=p();o.batch.days.splice(2,1);fallback(o,'BATCH_EVIDENCE_UNVERIFIED');
  });
  test('same-date duplicate stored row is blocked',()=>{const o=p();o.batch.days[0].stored.push(o.batch.days[0].stored[0]);fallback(o,'SNAPSHOT_KEYS_OR_ROWS_UNVERIFIED');});
  test('incomplete source is blocked',()=>{const o=p();o.batch.days[0].sourceErrors.push('missing FX');fallback(o,'DAY_SOURCE_OR_HOLDINGS_UNVERIFIED');});
  test('empty after is unsafe without full holdings evidence',()=>{const o=p();o.batch.days[0].afterHoldingsComplete=false;fallback(o,'DAY_SOURCE_OR_HOLDINGS_UNVERIFIED');});
  test('unrelated stored difference cannot be covered by recent modification',()=>{const o=p();o.batch.days[0].stored.find(r=>r[1]===B)[8]++;fallback(o,'UNRELATED_STORED_DIFFERENCE');});
  test('stored before-image mismatch of in-scope code blocks overwrite',()=>{const o=p();o.batch.days[0].stored.find(r=>r[1]===A)[4]++;fallback(o,'STORED_PREIMAGE_MISMATCH');});
  test('independent recalculation change outside candidate scope triggers fallback',()=>{const o=p();o.batch.days[1].expectedAfter.find(r=>r[1]===B)[8]++;fallback(o,'OUT_OF_SCOPE_CALCULATION_DIFFERENCE');});
  test('protected or unknown source cannot be targeted for removal',()=>{
   for(const label of ['MANUAL','KRX_CARRY@2026-08-27','ACCEPT_ME']) {
    const o=p();for(const rows of [o.batch.days[0].expectedBefore,o.batch.days[0].stored])rows.find(r=>r[1]===A)[10]=label;
    fallback(restamp(o),'PROTECTED_OR_TEMPORARY_ROW');
   }
  });
  test('missing code, stale revision and ambiguous dates take the existing path',()=>{
   const o=p();o.catalogCodes=[B,C,F,Z];fallback(o,'TRADE_CODE_UNMAPPED');
   fallback({...p(),expectedRevision:'wrong'},'TRADE_LEDGER_REVISION_CONFLICT');
   fallback({...p(),latestClosedSnapshotDate:'2026-02-30'},'SNAPSHOT_BOUNDARY_UNVERIFIED');
  });
  test('source/stored/ledger race or mismatched evidence retained',()=>{
   for(const key of ['sourceDigestAfter','storedDigestAfter','ledgerAfter']){
    const o=p();o.batch[key]='0'.repeat(64);fallback(o,'BATCH_EVIDENCE_UNVERIFIED');
   }
   const o=p();o.batch.storedDigestBefore=o.batch.storedDigestAfter='0'.repeat(64);fallback(o,'STORED_BATCH_DIGEST_MISMATCH');
  });
  test('only bookkeeping timestamp changes are ignored',()=>{
   const o=p();o.batch.days[1].stored[0][11]='different';assert.equal(scoped(o).affected.length,1);
  });
  test('review never exposes financial figures or row values',()=>{
   const r=scoped(), shape=Object.keys(r.affected[0]).sort();
   assert.deepEqual(shape,['action','code','date']);
   assert.equal(Object.hasOwn(r,'expectedRows'),false);
  });
  console.log(count+' scope scenarios passed, including exact 9.320 GAS valuation with synthetic sheet and source inputs. No production writes.');
}
