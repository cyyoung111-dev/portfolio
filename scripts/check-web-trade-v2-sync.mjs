// Run the real web sync routine with a verified v2 Bootstrap and fake GAS.
// No network, production data, or deployment side effects.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {TextEncoder} from 'node:util';
const web=fs.readFileSync('src/web/features/settings/settings_sync.js','utf8');
const extract=name=>{
 const p=web.indexOf('function '+name+'('),start=web.slice(p-6,p)==='async '?p-6:p;
 const end=web.indexOf('\n}',start)+2;
 assert.ok(p>=0&&end>start,'missing '+name);
 return web.slice(start,end);
};
const names=['_normalizeSyncCode','_hasTradeFxMetadataProtocol',
 '_tradeV2PinnedBaseline','_tradeV2NormalizeCode','_tradeV2BrowserCanonical',
 '_tradeV2BrowserSha256','_prepareTradeV2SyncContract','_markTradeV2ReadbackConfirmed_','_recoverOutstandingTradeV2Receipt','_preflightTradeV2Receipt','syncTradesToGsheet'];
const url='https://gas.example/v2',generation=7;
const before={id:'tr_test00001',date:'2026-11-06',tradeType:'buy',
 acct:'US',name:'TEST',code:'005930',qty:10,price:209925,
 assetType:'주식',memo:'',priceRaw:155.5,fxRateAtBuy:1350};
const next={...before,acct:'ISA',memo:'edited'};
const baseline={targetUrl:url,generation,protocol:2,
 revision:'a'.repeat(64),trades:[before]};
const w={_tradeLedgerV2BaselineTargets:{[url]:baseline},
 _tradeFxMetadataTargets:{[url]:true}};
let remote=[before],readHash='',writes=[],legacyWrites=0,forceBadRead=false;
const recoveryRecords={};
const ctx=vm.createContext({window:w,crypto:webcrypto,TextEncoder,
 JSON,Array,Map,Set,Number,String,Date,Math,Uint8Array,
 GSHEET_API_URL:url,rawTrades:[next],STOCK_CODE:{TEST:'005930'},
 normalizeStockCode:v=>String(v||''),
 isGsheetPortfolioWriteReady:()=>true,
 getGsheetConnectionGeneration:()=>generation,
 isGsheetConnectionCurrent:(target,g)=>target===url&&g===generation,
 getEPByCode:()=>({code:'005930',name:'TEST',assetType:'주식'}),
 getEP:()=>({code:'005930',name:'TEST',assetType:'주식'}),
 getEPType:(ep,fallback)=>ep?.assetType||fallback,
 isCodeLessDirectFundTrade:()=>false,
 showToast:()=>{},_syncWarn:()=>{},
 _hasPortfolioReceiptProtocol:()=>false,
 _readPortfolioRecoveryReceipts:()=>recoveryRecords,
 _savePortfolioRecoveryReceipts:()=>true,
 syncIssuesToGsheet:async()=>{},
 requestGsheetFormJson:async(action,params)=>{
  legacyWrites++;return {status:'ok',saveState:'success',
    synced:JSON.parse(params.data).length,tradeFxMetadataVersion:1};
 },
 _requestPortfolioRecoveryWrite:async(action,params,opts)=>{
  writes.push({action,params,opts});
  recoveryRecords[url]={syncTradesV2:{action,id:'pr_test'+writes.length,
    attempted:true,completed:true,params:{...params}}};
  assert.equal(action,'syncTradesV2');
  assert.equal(opts.retry,0);
  assert.equal(opts.recoveryScope,'trade-v2:'+w._tradeLedgerV2BaselineTargets[url].revision);
  remote=JSON.parse(params.data);
  readHash=await ctx._tradeV2BrowserSha256(remote.slice().sort((a,b)=>
    String(a.date||'').localeCompare(String(b.date||'')))
    .map(ctx._tradeV2BrowserCanonical));
  return {status:'ok',receiptState:'COMPLETE',synced:remote.length,
    tradeLedgerProtocolVersion:2,ledgerRevision:readHash};
 },
 requestGsheetActionJson:async action=>{
  assert.equal(action,'getTrades');
  return {status:'ok',tradeLedgerProtocolVersion:2,
    ledgerRevision:forceBadRead?'wrong':readHash,trades:remote};
 }
});
vm.runInContext(names.map(extract).join('\n')
 +'\nglobalThis.save=syncTradesToGsheet;',ctx);
const success=await ctx.save({targetUrl:url,generation});
assert.equal(success.status,'ok',JSON.stringify(success));
assert.equal(success.tradeLedgerProtocolVersion,2);
assert.equal(writes.length,1);
assert.equal(legacyWrites,0);
assert.equal(JSON.parse(writes[0].params.intents)[0].type,'update');
assert.equal(JSON.parse(writes[0].params.data)[0].id,next.id);
assert.equal(w._tradeLedgerV2BaselineTargets[url].revision,readHash);
assert.equal(w._tradeLedgerV2BaselineTargets[url].trades[0].acct,'ISA');
// Implicit device-side omission must not become a remote FX deletion.
ctx.rawTrades=[{...next,id:'tr_new00002'}];
const deleted=await ctx.save({targetUrl:url,generation});
assert.equal(deleted.errorCode,'TRADE_DELETE_INTENT_REQUIRED');
assert.equal(writes.length,1);
// Explicit deletion of the last trade follows the one-use allowEmpty path.
ctx.rawTrades=[];
const explicit=await ctx.save({targetUrl:url,generation,allowEmpty:true});
assert.equal(explicit.status,'ok',JSON.stringify(explicit));
assert.equal(writes.length,2);
assert.equal(JSON.parse(writes[1].params.intents)[0].type,'delete');
assert.equal(w._tradeLedgerV2BaselineTargets[url].trades.length,0);
// An unverified post-write getTrades must not advance browser baseline.
const second={...next,id:'tr_created1'};
ctx.rawTrades=[second];
forceBadRead=true;
const failed=await ctx.save({targetUrl:url,generation});
assert.equal(failed.errorCode,'TRADE_V2_READBACK_UNVERIFIED');
assert.equal(w._tradeLedgerV2BaselineTargets[url].trades.length,0);
forceBadRead=false;
w._tradeLedgerV2BaselineTargets[url]=null;
const old=await ctx.save({targetUrl:url,generation});
assert.equal(old.status,'ok','9.284 fallback must retain legacy route');
assert.equal(legacyWrites,1);
assert.equal(writes.length,3);
console.log('WEB_TRADE_V2_REAL_SYNC_PASS '+JSON.stringify({
 v2Writes:3,legacyWrites,explicitDeletes:true,
 readbackFailClosed:true,productionWrites:0}));
// #734: two isolated browser devices against one CAS-enforcing synthetic GAS.
// This is a code-level regression only, NOT a PC/Android hardware or production
// receipt test. A stale mobile/PC edit must never overwrite a newer ledger.
const shared={
 trades:[{...before}],
 revision:await ctx._tradeV2BrowserSha256([ctx._tradeV2BrowserCanonical(before)]),
 commits:0
};
const seedRevision=shared.revision;
function createDevice(label) {
 const receipts={},deviceWindow={
  _tradeLedgerV2RequiredTargets:{[url]:true},
  _tradeFxMetadataTargets:{[url]:true},
  _tradeLedgerV2BaselineTargets:{[url]:{
   targetUrl:url,generation,protocol:2,revision:shared.revision,
   trades:shared.trades.map(t=>({...t}))
  }}
 };
 const metrics={attempts:0,reads:0,legacy:0,conflicts:0};
 const device=vm.createContext({
  window:deviceWindow,crypto:webcrypto,TextEncoder,
  JSON,Array,Map,Set,Number,String,Date,Math,Uint8Array,
  GSHEET_API_URL:url,rawTrades:shared.trades.map(t=>({...t})),
  STOCK_CODE:{TEST:'005930'},
  normalizeStockCode:v=>String(v||''),
  isGsheetPortfolioWriteReady:()=>true,
  getGsheetConnectionGeneration:()=>generation,
  isGsheetConnectionCurrent:(target,g)=>target===url&&g===generation,
  getEPByCode:()=>({code:'005930',name:'TEST',assetType:'주식'}),
  getEP:()=>({code:'005930',name:'TEST',assetType:'주식'}),
  getEPType:(ep,fallback)=>ep?.assetType||fallback,
  isCodeLessDirectFundTrade:()=>false,
  showToast:()=>{},_syncWarn:()=>{},
  _readPortfolioRecoveryReceipts:()=>receipts,
  _savePortfolioRecoveryReceipts:()=>true,
  _acknowledgePortfolioTradeV2Sync:()=>true,
  syncIssuesToGsheet:async()=>{},
  requestGsheetFormJson:async()=>{
   metrics.legacy++;throw Error('LEGACY_ROUTE_FORBIDDEN_ON_V2');
  },
  _requestPortfolioRecoveryWrite:async(action,params,opts)=>{
   metrics.attempts++;
   assert.equal(action,'syncTradesV2',label);
   assert.equal(opts.retry,0,label);
   assert.equal(params.tradeLedgerProtocolVersion,'2',label);
   // The synthetic server faithfully enforces expectedLedgerRevision
   // BEFORE any data mutation, like an atomic source CAS.
   if(params.expectedLedgerRevision!==shared.revision){
    metrics.conflicts++;
    return {status:'error',saveState:'failed',
     errorCode:'TRADE_V2_REVISION_CONFLICT'};
   }
   const after=JSON.parse(params.data);
   const digest=await device._tradeV2BrowserSha256(
    after.slice().sort((a,b)=>
     String(a.date||'').localeCompare(String(b.date||'')))
     .map(device._tradeV2BrowserCanonical));
   shared.trades=after.map(t=>({...t}));
   shared.revision=digest;
   shared.commits++;
   receipts[url]={syncTradesV2:{
    action,id:'pr_'+label+'_'+shared.commits,attempted:true,
    completed:true,params:{...params}
   }};
   return {status:'ok',receiptState:'COMPLETE',
    synced:after.length,tradeLedgerProtocolVersion:2,
    ledgerRevision:shared.revision};
  },
  requestGsheetActionJson:async action=>{
   assert.equal(action,'getTrades',label);
   metrics.reads++;
   return {status:'ok',tradeLedgerProtocolVersion:2,
    ledgerRevision:shared.revision,
    trades:shared.trades.map(t=>({...t}))};
  }
 });
 vm.runInContext(names.map(extract).join('\n')
  +'\nglobalThis.save=syncTradesToGsheet;',device);
 return {device,deviceWindow,metrics};
}
const pc=createDevice('pc'),mobile=createDevice('android');
pc.device.rawTrades=[{...before,memo:'PC edit'}];
const pcSaved=await pc.device.save({targetUrl:url,generation});
assert.equal(pcSaved.status,'ok',JSON.stringify(pcSaved));
assert.equal(pcSaved.ledgerRevision,shared.revision);
assert.equal(shared.commits,1);
const pcRevision=shared.revision;
// Stock-tab manual sync previously wrote Settings/Codes/Holdings before
// detecting a stale trade CAS. Its new guard MUST be read-only and block
// those earlier writes when another device has advanced the ledger.
const tabSyncSource=fs.readFileSync('src/web/features/settings/settings_tabsync.js','utf8');
const guardStart=tabSyncSource.indexOf('async function _manualStockSyncV2ReadGuard(');
const guardEnd=tabSyncSource.indexOf('\n}',guardStart)+2;
assert.ok(guardStart>=0&&guardEnd>guardStart,'stock manual v2 read guard exists');
assert.match(tabSyncSource,
 /const tradeGuardOk = await _manualStockSyncV2ReadGuard\(\);\s*blockedByStaleTradeV2 = !tradeGuardOk;\s*const settingsSaved = tradeGuardOk \? await saveSettings\(true\) : false;/,
 'Settings write must be downstream of the read-only trade CAS guard');
assert.match(tabSyncSource,/if \(blockedByStaleTradeV2\) \{/,
 'a blocked manual sync must show an actionable status');
for(const d of [pc,mobile])
 vm.runInContext(tabSyncSource.slice(guardStart,guardEnd)
  +'\nglobalThis.manualStockV2Guard=_manualStockSyncV2ReadGuard;',d.device);
assert.equal(await pc.device.manualStockV2Guard(),true,
 'fresh PC guard must admit the current exact-digest ledger');
const mobileWritesBeforeGuard=mobile.metrics.attempts;
assert.equal(await mobile.device.manualStockV2Guard(),false,
 'stale Android guard blocks before Settings/Holdings writes');
assert.equal(mobile.metrics.attempts,mobileWritesBeforeGuard,
 'preflight cannot perform a remote trade write');

// Android was opened before PC committed; its stale CAS MUST fail closed.
mobile.device.rawTrades=[{...before,memo:'Android stale edit'}];
const staleAndroid=await mobile.device.save({targetUrl:url,generation});
assert.equal(staleAndroid.errorCode,'TRADE_V2_REVISION_CONFLICT');
assert.equal(shared.commits,1,'stale Android cannot overwrite PC');
assert.equal(shared.trades[0].memo,'PC edit');
assert.equal(mobile.deviceWindow._tradeLedgerV2BaselineTargets[url].revision,
 seedRevision,'rejected device must not advance local revision');

// An explicit read-only reconnect/Bootstrap-equivalent on the second device
// supplies a verified new CAS. Do not treat this as an actual mobile UI test.
const pulled=await mobile.device.requestGsheetActionJson('getTrades');
assert.equal(pulled.ledgerRevision,pcRevision);
mobile.deviceWindow._tradeLedgerV2BaselineTargets[url]={
 targetUrl:url,generation,protocol:2,
 revision:pulled.ledgerRevision,trades:pulled.trades.map(t=>({...t}))
};
assert.equal(await mobile.device.manualStockV2Guard(),true,
 'a verified remote refresh makes the second device eligible again');
const originalRead=mobile.device.requestGsheetActionJson;
mobile.device.requestGsheetActionJson=async()=>({
 status:'ok',tradeLedgerProtocolVersion:2,
 ledgerRevision:pcRevision,
 trades:[{...pulled.trades[0],qty:999}]
});
assert.equal(await mobile.device.manualStockV2Guard(),false,
 'a response claiming the pinned revision but different contents is rejected');
mobile.device.requestGsheetActionJson=originalRead;
const savedBaseline=mobile.deviceWindow._tradeLedgerV2BaselineTargets[url];
mobile.deviceWindow._tradeLedgerV2BaselineTargets[url]=null;
assert.equal(await mobile.device.manualStockV2Guard(),false,
 'a v2-required connection without its baseline fails closed');
mobile.deviceWindow._tradeLedgerV2BaselineTargets[url]=savedBaseline;
mobile.deviceWindow._tradeLedgerV2BaselineTargets[url]={
 ...savedBaseline,trades:[{...savedBaseline.trades[0],memo:'tampered local preimage'}]
};
assert.equal(await mobile.device.manualStockV2Guard(),false,
 'corrupted local baseline cannot authorize earlier Settings/Holdings writes');
mobile.deviceWindow._tradeLedgerV2BaselineTargets[url]=savedBaseline;
mobile.device.rawTrades=[{...pulled.trades[0],acct:'ISA',memo:'Android after pull'}];
const mobileSaved=await mobile.device.save({targetUrl:url,generation});
assert.equal(mobileSaved.status,'ok',JSON.stringify(mobileSaved));
assert.equal(shared.commits,2);
assert.equal(shared.trades[0].acct,'ISA');

// The first browser is now stale. It too must fail, without losing Android's edit.
pc.device.rawTrades=[{...pc.device.rawTrades[0],acct:'OTHER'}];
const pcWritesBeforeGuard=pc.metrics.attempts;
assert.equal(await pc.device.manualStockV2Guard(),false,
 'the PC must also reject its stale revision before unrelated writes');
assert.equal(pc.metrics.attempts,pcWritesBeforeGuard,
 'stale preflight makes zero financial writes');
const stalePc=await pc.device.save({targetUrl:url,generation});
assert.equal(stalePc.errorCode,'TRADE_V2_REVISION_CONFLICT');
assert.equal(shared.commits,2);
assert.equal(shared.trades[0].memo,'Android after pull');
assert.equal(shared.trades[0].acct,'ISA');
assert.equal(pc.metrics.legacy+mobile.metrics.legacy,0,
 'v2 baseline failures must never silently downgrade to legacy writes');
assert.equal(pc.metrics.conflicts,1);
assert.equal(mobile.metrics.conflicts,1);
console.log('ISSUE734_TWO_DEVICE_CAS_SHADOW_PASS '+JSON.stringify({
 successfulCommits:shared.commits,staleRejections:2,
 remoteReadOnlyRebase:true,legacyWrites:0,realFinanceWrites:0,
 pcOrAndroidHardwareVerified:false,
 stockTabReadOnlyGuard:true,upstreamSettingsWritesProtected:true
}));

// Terminal FAILED plus a newer PC journal: preview, explicit commit, original
// persisted, exact readback, and conflict or incomplete results fail closed.
async function repairFixture(options={}) {
 const target='https://gas.example/repair',gen=18,oldId='pr_failed_repair0001';
 const prior={...before,acct:'ISA'};
 const updated={...prior,date:'2026-11-09'};
 const additions=Array.from({length:12},(_,i)=>({...prior,id:'tr_newrepair'+String(i).padStart(3,'0'),
   date:'2026-11-10',qty:i+1,priceRaw:undefined,fxRateAtBuy:undefined,price:1200}));
 const rows=[updated,...additions];
 const sort=a=>a.slice().sort((x,y)=>x.date.localeCompare(y.date));
 const digest=a=>ctx._tradeV2BrowserSha256(sort(a).map(ctx._tradeV2BrowserCanonical));
 const base={targetUrl:target,protocol:2,revision:await digest([prior]),trades:[prior]};
 const failedParams=await ctx._prepareTradeV2SyncContract(base,[updated],[]);
 const original={action:'syncTradesV2',id:oldId,attempted:true,completed:false,
   scope:'previous',params:failedParams};
 const clone=(x)=>JSON.parse(JSON.stringify(x));
 const state={dict:{portfolio_recovery_receipts_v1:{[target]:{syncTradesV2:original}}},
   dirty:{target,epoch:'epoch-1',receiptProtocol:1,tradeV2DeleteIds:[],tradeV2Baseline:base,
     trades:clone(rows),holdings:[],fundDirect:{}},server:clone([prior]),writes:0,reads:0};
 const get=(k,d)=>state.dict[k]===undefined?d:clone(state.dict[k]);
 const env=vm.createContext({window:{},GSHEET_API_URL:target,crypto:webcrypto,TextEncoder,
   rawTrades:clone(rows),getGsheetConnectionGeneration:()=>gen,
   isGsheetConnectionCurrent:(t,g)=>t===target&&g===gen,
   _saveHoldingsGasTimer:null,_portfolioRemoteSyncQueuesByTarget:new Map(),
   _pendingExplicitEmptyTradeSyncFlightsByTarget:new Map(),_getPendingExplicitEmptyTradeSync:()=>null,
   _getPortfolioRemoteDirty:()=>state.dirty,
   lsGet:get,lsSave:(k,v)=>{if(!options.archiveFailure||!k.includes('archive'))state.dict[k]=clone(v);},
   _acknowledgePortfolioTradeV2Sync:(_t,b,v)=>{
     assert.equal(state.dirty.tradeV2Baseline.revision,b.revision);
     state.dirty.tradeV2Baseline={...b,...v};return true;
   },
   requestGsheetActionJson:async action=>{
     assert.equal(action,'getTrades');state.reads++;
     let revision=await digest(state.server);
     if(options.badReadback&&state.writes)revision='0'.repeat(64);
     return {status:'ok',tradeLedgerProtocolVersion:2,ledgerRevision:revision,trades:clone(state.server)};
   },
   requestGsheetFormJson:async(action,params,opts)=>{
     if(action==='getPortfolioSyncReceipt'){
       const receiptState=params.operationId===oldId?(options.priorState||'FAILED'):
         options.unavailableBefore?'UNKNOWN':state.ackId===params.operationId?'COMPLETE':'NOT_FOUND';
       return {status:'ok',kind:params.kind,operationId:params.operationId,receiptState};
     }
     assert.equal(action,'syncTradesV2');assert.equal(opts.retry,0);
     state.writes++;
     const changes=JSON.parse(params.intents), payload=JSON.parse(params.data);
     assert.equal(params.expectedLedgerRevision,await digest(state.server));
     assert.equal(changes.filter(x=>x.type==='create').length,12);
     assert.equal(changes.filter(x=>x.type==='update').length,1);
     assert.equal(changes.some(x=>x.type==='delete'),false);
     assert.equal(payload[0].id,prior.id);
     assert.equal(payload[0].date,updated.date);
     assert.ok(Object.values(get('pf_trade_v2_rebase_archive_v1',{}))
       .some(x=>x.priorReceipt.id===oldId && x.priorDirtyJournal.trades.length===13));
     state.server=payload;state.ackId=params.operationId;
     if(options.lostAck)return null;
     return {status:'ok',receiptState:'COMPLETE',operationId:params.operationId};
   }});
 const wrappers=['_tradeV2NormalizeCode','_tradeV2BrowserCanonical','_tradeV2BrowserSha256',
  '_prepareTradeV2SyncContract','_markTradeV2ReadbackConfirmed_','_readPortfolioRecoveryReceipts',
  '_savePortfolioRecoveryReceipts','_requestPortfolioRecoveryWrite','_repairFailedTradeV2Delta'];
 const declarations="const PORTFOLIO_RECOVERY_RECEIPTS_KEY='portfolio_recovery_receipts_v1';"
  +"const _tradeRepairArchiveKey='pf_trade_v2_rebase_archive_v1';let _tradeRepairPreview=null;let _tradeRepairBusy=false;";
 vm.runInContext(declarations+wrappers.map(extract).join('\n'),env);
 return {state,env,target,oldId,prior,run:(apply)=>env._repairFailedTradeV2Delta(apply)};
}
{
 const a=await repairFixture({lostAck:true});
 assert.equal((await a.run(true)).code,'PREVIEW_REQUIRED');
 const plan=await a.run(false);
 assert.equal(plan.ok,true,JSON.stringify(plan));assert.equal(plan.adds,12);assert.equal(plan.updates,1);
 assert.equal(a.state.writes,0);assert.equal(Object.keys(a.state.dict).length,1);
 const result=await a.run(true);
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.count,13);
 assert.equal(a.state.writes,1);
 assert.equal((await a.run(true)).code,'PREVIEW_REQUIRED');
 assert.equal(a.state.writes,1);assert.ok(a.state.dirty,'never clear non-ledger local work');
 const conflict=await repairFixture();assert.equal((await conflict.run(false)).ok,true);
 conflict.state.server[0].memo='concurrent change';
 assert.equal((await conflict.run(true)).code,'SERVER_LEDGER_CHANGED_OR_UNVERIFIED');
 assert.equal(conflict.state.writes,0);
 const local=await repairFixture();assert.equal((await local.run(false)).ok,true);
 local.state.dirty.epoch='epoch-2';
 assert.equal((await local.run(true)).code,'PREVIEW_CHANGED');assert.equal(local.state.writes,0);
 const unconfirmed=await repairFixture({priorState:'PARTIAL'});
 assert.equal((await unconfirmed.run(false)).code,'FAILED_RECEIPT_NOT_CONFIRMED');
 const noBackup=await repairFixture({archiveFailure:true});assert.equal((await noBackup.run(false)).ok,true);
 assert.equal((await noBackup.run(true)).code,'LOCAL_ARCHIVE_WRITE_FAILED');assert.equal(noBackup.state.writes,0);
 const notStarted=await repairFixture({unavailableBefore:true});assert.equal((await notStarted.run(false)).ok,true);
 assert.equal((await notStarted.run(true)).code,'NEW_SAVE_NOT_STARTED');assert.equal(notStarted.state.writes,0);
 assert.equal(notStarted.state.dict.portfolio_recovery_receipts_v1[notStarted.target].syncTradesV2.id,notStarted.oldId);
 const badRead=await repairFixture({badReadback:true});assert.equal((await badRead.run(false)).ok,true);
 const uncertain=await badRead.run(true);
 assert.equal(uncertain.code,'SERVER_LEDGER_CHANGED_OR_UNVERIFIED');assert.equal(uncertain.submitted,true);
 assert.equal(badRead.state.writes,1);assert.equal((await badRead.run(true)).code,'PREVIEW_REQUIRED');
 const duplicate=await repairFixture();
 duplicate.state.dirty.trades.push({...duplicate.state.dirty.trades[1],id:'tr_duplicate_new'});
 duplicate.env.rawTrades.push({...duplicate.env.rawTrades[1],id:'tr_duplicate_new'});
 assert.equal((await duplicate.run(false)).code,'POSSIBLE_DUPLICATE_TRADE');
 assert.equal(duplicate.state.writes,0);
 const deletion=await repairFixture();deletion.state.dirty.tradeV2DeleteIds.push(deletion.prior.id);
 assert.equal((await deletion.run(false)).code,'UNVERIFIED_LOCAL_JOURNAL');assert.equal(deletion.state.writes,0);
 const events=fs.readFileSync('src/web/app/event_delegation.js','utf8');
 const view=fs.readFileSync('src/web/views/views_history.js','utf8');
 assert.match(events,/portfolio-delta-preview.*reviewFailedTradeDeltaFromUI\(false\)/);
 assert.match(events,/portfolio-delta-apply.*reviewFailedTradeDeltaFromUI\(true\)/);
 assert.match(view,/portfolio-delta-apply"[^>]*hidden/);
 console.log('PC_TRADE_FAILED_DELTA_RECOVERY_PASS '+JSON.stringify({reviewedAdds:12,reviewedEdits:1,
  duplicateWrites:0,oldReceiptPreserved:true,conflictBlocked:true,partialBlocked:true,
  unverifiedReadbackNotCompleted:true,productionWrites:0}));
}
