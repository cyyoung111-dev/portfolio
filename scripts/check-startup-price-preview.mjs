import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../src/web/features/settings/settings_fetch.js',import.meta.url),'utf8');
const start=source.indexOf('async function autoLoadPrices()'), end=source.indexOf('// 현재가 polling',start);
const fxHelpers=source.slice(source.indexOf('const _portfolioUsdValuationQuotes'),source.indexOf('function _isCurrentPriceTarget'));
const lookupGuard=source.slice(source.indexOf('function _needsServerOnlyPriceLookup()'),source.indexOf('// The verified 9.319 GET handlers'));
const selected=fxHelpers+lookupGuard+source.slice(start,end);
const startWrapper=source.indexOf('let initialPriceResult');
const wrap=source.slice(startWrapper,source.indexOf('  startPricePolling();',startWrapper));
const date='2026-12-05',past='2026-12-04';
const make=({cache=true,last=past,view='portfolio',ready=true,res=[],picked=date,dirty=false}={})=>{
 const log=[], badge={style:{}}, input={value:picked};
 let next=0, connection=true;
 const ctx=vm.createContext({
  Date,GSHEET_API_URL:'https://example.invalid',_fullPortfolioUpdateInProgress:false,
  _manualPriceRefreshInFlight:null,_getPortfolioRemoteDirty:()=>dirty?{}:null,_gsBootRestored:ready,_gsPortfolioRestoreRequired:!ready,
  _gsSettingsLoadEpoch:1,currentView:view,window:{},lastUpdated:last,
  savedPrices:cache?{x:10}:{},savedPriceDates:{},
  getGsheetConnectionGeneration:()=>1,isGsheetConnectionCurrent:()=>connection,
  _startupPriceTargets:()=>({}),_startupCacheCoverage:()=>({cached:cache?1:0,total:1}),
  _startupReadLabel:e=>e.quote==='CLIENT_TIMEOUT'?'현재가 시간 초과':e.quote==='CLOSED'?'현재가 휴장·생략':'',
  getDateStr:i=>i===0?date:i===1?past:'2026-11-30',
  $el:id=>id==='dateBadge'?badge:input,_renderUnavailablePriceBadge:()=>{badge.textContent='기존 가격';log.push(['cachedBadge']);},
  setStatusLabel:(s,t)=>log.push(['status',s,t]),
  refreshAll:()=>log.push(['render']),recomputeRows:()=>log.push(['recompute']),invalidateViewCache:()=>log.push(['invalidate']),renderSummary:()=>log.push(['summary']),
  fetchFromGsheet:(...args)=>{log.push(['query',...args]);if(args[1]?.readEvidence)args[1].readEvidence.quote='CLIENT_TIMEOUT';return Promise.resolve(res[next++]);},
  updateDateBadge:(d,live)=>log.push(['badge',d,live]),
  savePriceCache:()=>log.push(['saveLocal']),_resolvePriceDateLabel:x=>x,_currentPriceTargetCount:()=>1,
  _pricePortfolioSummary:()=>'',_priceDiagSummary:()=>'',_priceLookupSummary:()=>'',_priceStatusLayout:s=>s
 });
 return {ctx,log,badge,move:()=>{connection=false;},go:()=>vm.runInContext(selected+'\nautoLoadPrices()',ctx)};
};
const deferred=Promise.withResolvers();
const fresh=make({res:[deferred.promise]});
const pending=fresh.go();
assert.deepEqual(fresh.log.map(r=>r[0]),['cachedBadge','status','render','query']);
assert.match(fresh.log[1][1],/최근 저장 가격/);
assert(!fresh.log.some(x=>x[0]==='saveLocal'||x[0]==='badge'));
deferred.resolve({x:11});
assert.equal(await pending,'CURRENT');
assert(fresh.log.some(x=>x[0]==='badge'&&x[2]===true));
const historyQuote=Object.defineProperties({x:10},{__gsheetResolvedPriceDate:{value:past},__gsheetUsedStockHistory:{value:true}});
const history=make({res:[historyQuote]});
assert.equal(await history.go(),'HISTORY');assert(history.log.some(x=>x[0]==='status'&&x[1].includes('최근 가격이력 반영')));
const fallback=make({res:[null,null]});
assert.equal(await fallback.go(),'CACHED_ONLY');assert.equal(fallback.log.filter(x=>x[0]==='query').length,1,'startup must not request a second history window');assert.equal(fallback.log.filter(x=>x[0]==='render').length,1);
assert(!fallback.log.some(x=>x[0]==='saveLocal'));
assert(fallback.log.some(x=>x[0]==='status'&&x[1].includes('현재가 시간 초과')));
const unknownDate=make({last:'',res:[null]});
assert.equal(await unknownDate.go(),'CACHED_ONLY');
assert(unknownDate.log.some(x=>x[0]==='status'&&x[1].includes('기준일 미확인')));
const closedSameDate=make({res:[Object.defineProperties({x:11},{
  __gsheetUsedStockHistory:{value:true},__gsheetClosedSessionHistoryOnly:{value:true},__gsheetResolvedPriceDate:{value:date}
})]});
assert.equal(await closedSameDate.go(),'HISTORY');
assert(closedSameDate.log.some(x=>x[0]==='badge'&&x[2]===false));
const noCache=make({cache:false,res:[null,null]});
assert.equal(await noCache.go(),'FAILED');assert(!noCache.log.some(x=>x[0]==='render'));
const futureCache=make({last:'2026-12-06',res:[{x:11}]});
assert.equal(await futureCache.go(),'CURRENT');assert.equal(futureCache.log[0][0],'status');assert(futureCache.log[0][1].includes('NH·KRX'));
const invalid=make({ready:false});
assert.equal(await invalid.go(),'SKIPPED');assert(!invalid.log.some(x=>x[0]==='query'));
const warmDirty=make({dirty:true});
assert.equal(await warmDirty.go(),'SKIPPED');assert(!warmDirty.log.some(x=>x[0]==='query'));
const otherDate=make({picked:past});
assert.equal(await otherDate.go(),'SKIPPED');assert.equal(otherDate.log.length,0);
const settings=make({view:'gsheet',res:[null,null]});
assert.equal(await settings.go(),'CACHED_ONLY');
assert.deepEqual(settings.log.map(x=>x[0]).slice(0,6),['cachedBadge','status','recompute','invalidate','summary','query']);
assert(!settings.log.some(x=>x[0]==='render'));
const race=Promise.withResolvers();
const switched=make({res:[race.promise]});
const w=switched.go();switched.move();race.resolve({x:13});
assert.equal(await w,'SKIPPED');assert(!switched.log.some(x=>x[0]==='saveLocal'));
for(const [result,wanted] of [['CURRENT','ok'],['HISTORY','ok'],['CACHED_ONLY','error'],['FAILED','error'],['SKIPPED',null]]){
 const calls=[];
 const ctx=vm.createContext({Date,priceStartedAt:Date.now(),autoLoadPrices:async()=>result,_recordLookupPerf:(stage,ms,value)=>calls.push(value)});
 await vm.runInContext('(async()=>{'+wrap+'})()',ctx);
 assert.deepEqual(calls,wanted?[wanted]:[]);
}
console.log('Passed: cached price before slow lookup; current/history/failure; no-cache; view/date/connection guards; truthful timing.');
