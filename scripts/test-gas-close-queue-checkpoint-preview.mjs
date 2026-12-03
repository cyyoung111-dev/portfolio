import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {composeGasCloseQueueCheckpointPreview,closeQueueCheckpoint} from './compose-gas-close-queue-checkpoint-preview.mjs';

const candidate=composeGasCloseQueueCheckpointPreview();
const published=composeGas9318EsClockFormat();
const extract=(source,name)=>{
 const start=source.indexOf('function '+name+'(');
 assert.ok(start>=0);
 return source.slice(start,source.indexOf('\n}',start)+2);
};
function run(source,{calendar='OPEN',defer=true,replay=false,needed=true,complete=true,successDate='',queue=[],canReadQueue=true,finish=false,integrity='VALID'}={}){
 const day='2026-12-03';
 const properties=new Map([['snapshot_last_success_date',successDate],['pending',JSON.stringify(queue)]]);
 const props={getProperty:k=>properties.get(k)||'',
  setProperty:(k,v)=>{if(k==='pending'&&!canReadQueue)throw Error('QUEUE_WRITE_FAILED');properties.set(k,v);},
  deleteProperty:k=>properties.delete(k)};
 const steps=[];
 let pendingAtFirstPriceWrite;
 const items=needed?[{code:'A'}]:[{code:'US'}];
 const context=vm.createContext({
  today:()=>day,CONFIG:{TIMEZONE:'Asia/Seoul'},Utilities:{formatDate:()=>day,getUuid:()=> 'snapshot-op'},
  LockService:{getScriptLock:()=>({waitLock(){steps.push('lock');},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>props},_snapshotBackupOperationId:'',
  _normalizeDate:v=>v,getss:()=>({}),getCodeItems:()=>items,_getDailyHeldCodeItems:()=>items,
  _assertSupportedDailyCloseMarkets_:()=>{},_seedMissingKrxCloseDates_:()=>{},Logger:{log(){}},
  _isKrxDailyCloseTarget_:x=>x.code==='A',_isFundCode:()=>false,
  fetchDomesticRegularCloses:()=>needed?{A:{price:1,usedDate:day}}:{},
  fetchPricesGoogleFinance:()=>({US:{price:1,usedDate:day}}),
  _verifyForeignDailyCloseCoverage_:()=>{},_readStoredOfficialKrxClosesForHoliday_:()=>({}),
  _latestConfirmedForeignCloseDate_:()=>day,_krxCalendarStatus_:()=>calendar,
  _assessDailyKrxStockClose:()=>({required:needed,date:day,confirmed:complete?1:0,expected:1}),
  _hasKrxHoldingsForCloseDate_:()=>false,
  PORTFOLIO_CLOSE_PENDING_KRX_DATES_KEY:'pending',
  _selectPortfolioCloseSnapshotDate_:()=>day,_buildSnapshotRowsFromTradeAndPriceHistory:()=>[{code:'A'}],
  _snapshotRewritePlan:()=>({needsRewrite:true,unsafe:[]}),SpreadsheetApp:{flush(){}},
  writeSnapshotRows:()=>steps.push('snapshot-write'),diagnoseSnapshotIntegrity:()=>({status:integrity}),
  _settleSnapshotBackupOperation:()=>{},_completePendingKrxCloseDate_:()=>steps.push('queue-cleanup'),
  batchUpsertPriceHistory:()=>{
   steps.push('price-write-started');
   // Clone durable values at the simulated hard-stop boundary, before any
   // catch/finally can run. The process-level evidence is this clone, not the
   // subsequent in-process failure return.
   pendingAtFirstPriceWrite=JSON.parse(properties.get('pending'));
   if(!finish)throw Error('TEST_STOP_AT_PRICE_WRITE');
  }
 });
 for(const name of ['_readPendingKrxCloseDates_','_enqueuePendingKrxCloseDate_','saveDailyPriceHistory'])
  vm.runInContext(extract(source,name),context);
 let error,result;
 try{result=context.saveDailyPriceHistory(replay?day:undefined,{deferQueueCompletion:defer});}catch(e){error=e.message;}
 return {error,result,steps,pendingAtFirstPriceWrite,lastSuccess:properties.get('snapshot_last_success_date'),queue:JSON.parse(properties.get('pending'))};
}
test('the actual published CLOSE can hit the first price write before recording any recovery date',()=>{
 const before=run(published);
 assert.deepEqual(before.steps,['lock','price-write-started']);
 assert.deepEqual(before.queue,[]);
 assert.deepEqual(before.pendingAtFirstPriceWrite,[]);
 const after=run(candidate);
 assert.equal(after.error,'TEST_STOP_AT_PRICE_WRITE');
 assert.deepEqual(after.steps,before.steps);
 assert.deepEqual(after.queue,['2026-12-03']);
 assert.deepEqual(after.pendingAtFirstPriceWrite,['2026-12-03']);
 assert.equal(candidate.replace(closeQueueCheckpoint,''),published,'candidate changes only pre-write queue checkpoint');
});
test('existing queue, historical replay, manual close, holidays, unknown calendar and previously verified day are unaffected',()=>{
 for(const opts of [{calendar:'CLOSED'},{calendar:'UNKNOWN'},{defer:false},{replay:true},
    {needed:false},{successDate:'2026-12-03'},{complete:false}])
  assert.deepEqual(run(candidate,opts).queue,[],JSON.stringify(opts));
 const already=['2026-11-30','2026-12-03'];
 assert.deepEqual(run(candidate,{queue:already}).queue,already);
});
test('without a persisted recovery date this exact-date scheduled run does not start writing prices',()=>{
 const r=run(candidate,{canReadQueue:false});
 assert.equal(r.error,'QUEUE_WRITE_FAILED');
 assert.deepEqual(r.steps,['lock']);
 assert.deepEqual(r.queue,[]);
});

test('normal close leaves date for the existing summary handshake; a failed Snapshot keeps the date',()=>{
 const ok=run(candidate,{finish:true});
 assert.equal(ok.result.ok,true);
 assert.equal(ok.lastSuccess,'2026-12-03');
 assert.deepEqual(ok.steps,['lock','price-write-started','snapshot-write']);
 assert.deepEqual(ok.queue,['2026-12-03']);
 const failed=run(candidate,{finish:true,integrity:'MISMATCH'});
 assert.match(failed.error,/MISMATCH/);
 assert.equal(failed.lastSuccess,'');
 assert.deepEqual(failed.queue,['2026-12-03']);
});
test('today still has a slot when the ordinary historical queue is full',()=>{
 const history=Array.from({length:300},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const r=run(candidate,{queue:history});
 assert.deepEqual(r.pendingAtFirstPriceWrite,[...history,'2026-12-03']);
});
