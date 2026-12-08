import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source = fs.readFileSync('src/web/features/settings/settings_fetch.js', 'utf8');
const portfolioSource = fs.readFileSync('src/web/domain/portfolio/portfolio_service.js', 'utf8');
const dataSource = fs.readFileSync('src/web/domain/portfolio/data.js', 'utf8');
const netSource = fs.readFileSync('src/web/features/settings/settings_net.js', 'utf8');
assert.match(netSource, /function _recordLookupPerf\(stage, elapsedMs/);
assert.match(netSource, /samples.length > 60/);
assert.match(netSource, /_recordLookupPerf\('network\.' \+ \(o.action/);
assert.match(source, /_recordLookupPerf\('load.initial-restore'/);
assert.match(source, /_recordLookupPerf\('load.initial-prices'/);
assert.match(source, /_recordLookupPerf\('price.poll-render'/);
const resolver = source.match(/function _resolvePriceDateLabel\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/);
const polling = source.match(/async function pollCurrentPrices\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/);
const recompute = portfolioSource.match(/function recomputeRows\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/);
if (!polling || !recompute || !resolver
    || !/document\.hidden/.test(polling[1])
    || !/persist:\s*false/.test(polling[1])
    || !/저장 이력\/Snapshot 미변경/.test(polling[1])
    || !/마지막 정상값 유지/.test(polling[1])
    || !/setInterval\(pollCurrentPrices,\s*60\s*\*\s*1000\)/.test(source)
    || !/visibilitychange/.test(source)
    || !/startPricePolling\(\)/.test(source)) {
  console.error('❌ 현재가 polling의 비영속·hidden 중단·실패시 캐시 보존 경로가 없습니다.');
  process.exit(1);
}
if (!/async function fetchFromGsheet\(dateStr, options\)/.test(source)
    || !/const requestKey = targetUrl \+ '\\|' \+ generation \+ '\\|' \+ dateStr/.test(source)
    || !/_fetchFromGsheetInner\(dateStr, \{ \.\.\.\(options \|\| \{\}\), targetUrl, generation \}\)/.test(source)) {
  console.error('❌ polling/수동조회 옵션과 GAS 연결 식별자가 실제 요청에 전달되지 않습니다.');
  process.exit(1);
}

// Extract actual production functions; the mocked portfolio computation has
// explicit price * quantity semantics, not just a counter for recomputeRows.
const valuationSource = source.match(/function _applyPortfolioUsdValuationQuotes\(results\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(valuationSource);
const lookupGuard = source.slice(source.indexOf('function _needsServerOnlyPriceLookup()'),
  source.indexOf('// The verified 9.319 GET handlers'));
assert.match(lookupGuard,/^function _needsServerOnlyPriceLookup/);
const pollSource = lookupGuard + '\n' + 'async function pollCurrentPrices() {' + polling[1] + '\n}';
const recomputeSource = 'function recomputeRows() {' + recompute[1] + '\n}';
const resolverSource = 'function _resolvePriceDateLabel(baseLabel, key, responseMeta) {' + resolver[1] + '\n}';
const testPoll = async ({ view = 'gsheet', hidden = false, response = { '005930': 12345 }, fail = false,
  meta = { '005930':{ sourceDate:'2026-10-13', isFallback:false } }, resolvedDate = '2026-10-13', disconnect = false, hideAfterFetch = false,
  embeddedMeta = null, embeddedDate = null,
  selectedDate = '2026-10-13', selectHistoryAfterFetch = false,
  fullRestore = false, beginRestoreAfterFetch = false, rollDateAfterFetch = false,
  beginTradesRestoreAfterFetch = false, completeTradesRestoreAfterFetch = false,
  concurrent = false, concurrentContext = '',
  initialPrice = 1000, initialPriceLabel = '', initialUpdated = '2026.10.08',
  existingRows = false, exchangeRatesBefore = {}, exchangeRatesAfter = null } = {}) => {
  let networkCount = 0, repaintCount = 0, summaryCount = 0, cacheInvalidations = 0;
  let preservedTabCalls = 0;
  let persistedCount = 0, badge = null, status = null, connected = true;
  const releaseConcurrentFetch = [];
  let generation = 1;
  const cache = { '005930': initialPrice };
  const rows = existingRows ? [{evalAmt:initialPrice*2,costAmt:12000,pnl:initialPrice*2-12000}] : [];
  const savedPriceDates = initialPriceLabel ? {'005930':initialPriceLabel} : {};
  const rawHoldings = [{ code:'005930', qty:2, costAmt:12000 }];
  const dateInput = {value:selectedDate};
  let nowDate='2026-10-13';
  const context = vm.createContext({
    document:{ hidden }, GSHEET_API_URL:'https://script.google.com/macros/s/test/exec',
    _fullPortfolioUpdateInProgress:fullRestore,
    _gsBootRestored:true, _gsPortfolioRestoreRequired:false,
    _gsSettingsLoadEpoch:1,
    $el:id=>id==='quickDateInput'?dateInput:null,
    window:{ _gsheetPriceMeta:meta, _gsheetResolvedPriceDate:resolvedDate },
    getGsheetConnectionGeneration:()=>generation,
    isGsheetConnectionCurrent:(url,gen)=>connected && gen===generation && url===context.GSHEET_API_URL,
    savedPriceDates, lastUpdated:initialUpdated, exchangeRates:{...exchangeRatesBefore},
    currentView:view, savedPrices:cache, rows, rawHoldings,
    fetchFromGsheet:async (date, opts) => {
      networkCount++;
      if (concurrent || concurrentContext) await new Promise(resolve => { releaseConcurrentFetch.push(resolve); });
      assert.equal(opts.persist, false);
      assert.equal(opts.polling, true);
      if (fail) throw Error('network failure');
      if (disconnect) connected = false;
      if (hideAfterFetch) context.document.hidden = true;
      if (selectHistoryAfterFetch) dateInput.value='2026-10-09';
      if (beginRestoreAfterFetch) context._fullPortfolioUpdateInProgress=true;
      if (rollDateAfterFetch) nowDate='2026-10-14';
      if (beginTradesRestoreAfterFetch) {
        context._gsSettingsLoadEpoch=2;
        context._gsBootRestored=false;
        context._gsPortfolioRestoreRequired=true;
      }
      if (completeTradesRestoreAfterFetch) {
        context._gsSettingsLoadEpoch=2;
        context._gsBootRestored=true;
        context._gsPortfolioRestoreRequired=false;
      }
      if (exchangeRatesAfter !== null) Object.assign(context.exchangeRates, exchangeRatesAfter);
      if (response && embeddedMeta) Object.defineProperty(response, '__gsheetPriceMeta', {value:embeddedMeta});
      if (response && embeddedDate !== null) Object.defineProperty(response, '__gsheetResolvedPriceDate', {value:embeddedDate});
      return response;
    },
    getDateStr:()=> nowDate, updateDateBadge:(...args)=>{badge=args;},
    _priceLookupSummary:()=> 'test', _priceStatusLayout:(head,detail,note)=>head+' '+note,
    setStatusLabel:(...args)=>{status=args;},
    computeRows:holdings => holdings.map(h => ({
      evalAmt:cache[h.code] * h.qty, costAmt:h.costAmt, pnl:cache[h.code] * h.qty - h.costAmt
    })),
    invalidateViewCache:()=>{ cacheInvalidations++; },
    renderSummary:()=>{ summaryCount++; },
    // Other views keep the existing refreshAll contract. A Settings view must
    // never call it because that remounts the automation-status panel.
    refreshAll:(options)=> {
      repaintCount++;
      if (options?.preserveTabBar === true) preservedTabCalls++;
      vm.runInContext('recomputeRows()', context);
      cacheInvalidations++;
      summaryCount++;
    },
    savePriceCache:()=>{ persistedCount++; },
    console:{ warn:()=>{} }
  });
  vm.runInContext(recomputeSource + '\n' + resolverSource + '\nconst _portfolioUsdValuationQuotes = new Map();\n' + valuationSource + '\n' + pollSource, context);
  if (concurrent || concurrentContext) {
    const first = vm.runInContext('pollCurrentPrices()', context);
    if (concurrentContext === 'epoch') context._gsSettingsLoadEpoch = 2;
    if (concurrentContext === 'connection') {
      generation = 2;
      context.GSHEET_API_URL = 'https://script.google.com/macros/s/next/exec';
    }
    const second = vm.runInContext('pollCurrentPrices()', context);
    assert.equal(networkCount, concurrentContext ? 2 : 1,
      'same context coalesces; new GAS/restore epoch must start independent quote');
    assert.equal(releaseConcurrentFetch.length, concurrentContext ? 2 : 1);
    releaseConcurrentFetch.forEach(release => release());
    await Promise.all([first, second]);
  } else {
    await vm.runInContext('pollCurrentPrices()', context);
  }
  return {networkCount,repaintCount,summaryCount,cacheInvalidations,preservedTabCalls,persistedCount,cache,rows,
    dates:savedPriceDates, updated:context.lastUpdated, badge,status};
};

const settings = await testPoll({view:'gsheet'});
assert.equal(settings.networkCount,1,'설정 화면에서도 현재가 조회');
assert.equal(settings.repaintCount,0,'설정 패널 자동화 상태 DOM 보존');
assert.equal(settings.summaryCount,1,'설정 중에도 공통 상단 평가금액 갱신');
assert.equal(settings.cacheInvalidations,1,'설정 중에도 탭/차트 캐시 무효화');
assert.equal(settings.rows[0].evalAmt,24690,'설정→계좌/섹터 이동 전 rows 평가금액 갱신');
assert.equal(settings.rows[0].pnl,12690,'평가손익도 새로운 가격으로 갱신');
assert.equal(settings.cache['005930'],12345);
assert.equal(settings.dates['005930'],'2026.10.13 조회값');
assert.equal(settings.updated,'2026.10.13');
assert.equal(settings.badge[1],true);
assert.equal(settings.persistedCount,0,'polling에서 localStorage/GAS 가격이력 저장 금지');

const account = await testPoll({view:'acct'});
assert.equal(account.networkCount,1);
const concurrentAccount = await testPoll({view:'acct', concurrent:true});
assert.equal(concurrentAccount.networkCount,1);
assert.equal(concurrentAccount.repaintCount,1, 'simultaneous visibility/timer refreshes must render only once');
assert.equal(concurrentAccount.summaryCount,1);
for (const contextType of ['epoch','connection']) {
  const switched = await testPoll({view:'acct', concurrentContext:contextType});
  assert.equal(switched.networkCount,2, 'new verified context must not await stale quote');
  assert.equal(switched.repaintCount,1, 'discard stale old response; render fresh context once');
  assert.equal(switched.summaryCount,1);
}
assert.equal(account.repaintCount,1,'계좌 화면에서는 전체 새로 그리기');
assert.equal(account.preservedTabCalls,1,'가격만 변경 시 상단 탭 DOM은 재생성하지 않음');
assert.equal(settings.preservedTabCalls,0,'설정 화면은 기존 별도 revalue 경로 유지');
assert.equal(account.rows[0].evalAmt,24690);
assert.equal(account.cacheInvalidations,1);
assert.equal(account.summaryCount,1);

const hidden = await testPoll({view:'gsheet',hidden:true});
assert.equal(hidden.networkCount,0,'숨겨진 브라우저 탭에서는 polling 요청 차단');
assert.equal(hidden.repaintCount,0);
assert.equal(hidden.summaryCount,0);
assert.equal(hidden.cacheInvalidations,0);
assert.equal(hidden.cache['005930'],1000);

for (const options of [{view:'gsheet',response:null},{view:'gsheet',fail:true}]) {
  const unsuccessful = await testPoll(options);
  assert.equal(unsuccessful.rows.length,0,'조회 실패 시 새 파생 계산을 하지 않음');
  assert.equal(unsuccessful.cache['005930'],1000,'조회 실패 시 마지막 정상가격 유지');
  assert.equal(unsuccessful.summaryCount,0);
  assert.equal(unsuccessful.cacheInvalidations,0);
  assert.equal(unsuccessful.repaintCount,0);
}

const fallback = await testPoll({view:'gsheet',
  meta:{ '005930':{sourceDate:'2026-10-09',savedAt:'2026-10-13T18:30',isFallback:true} },
  resolvedDate:'2026-10-09'});
assert.equal(fallback.rows[0].evalAmt,24690,'휴장일에도 실제 확정가격으로 평가');
assert.equal(fallback.dates['005930'],'2026.10.09 기준일 이전값',
  '저장 시각이 오늘이어도 과거 종가 기준일 우선');
assert.equal(fallback.updated,'2026.10.09','조회일을 가격일로 오인하지 않음');
assert.equal(fallback.badge[1],false,'과거 종가를 실시간으로 표시하지 않음');


const pinned = await testPoll({view:'gsheet',
  meta:{'005930':{sourceDate:'2026-10-13',isFallback:false}},
  embeddedMeta:{'005930':{sourceDate:'2026-10-09',isFallback:true}},
  embeddedDate:'2026-10-09',resolvedDate:'2026-10-13'});
assert.equal(pinned.updated,'2026.10.09','다른 조회가 전역 메타데이터를 덮어도 응답 자체의 기준일 사용');
assert.equal(pinned.dates['005930'],'2026.10.09 기준일 이전값');

const mixed = await testPoll({view:'gsheet',response:{'005930':12345,'000660':180000},
  meta:{'005930':{sourceDate:'2026-10-13',isFallback:false},
    '000660':{sourceDate:'2026-10-09',isFallback:true}}});
assert.equal(mixed.updated,'2026.10.13','혼합 기준일 상단 최신일');
assert.equal(mixed.dates['000660'],'2026.10.09 기준일 이전값',
  '개별 종목은 오래된 가격을 식별');
const undated = await testPoll({view:'gsheet',meta:{},resolvedDate:''});
assert.equal(undated.updated,'2026.10.08','기준일 증거가 없으면 당일로 승격하지 않음');
assert.equal(undated.dates['005930'],'기준일 미확인');
assert.equal(undated.badge[1],false);
for (const options of [{view:'gsheet',disconnect:true},{view:'gsheet',hideAfterFetch:true}]) {
  const stale = await testPoll(options);
  assert.equal(stale.cache['005930'],1000,'응답 전 연결 변경/숨김 시 가격 적용 금지');
  assert.equal(stale.summaryCount,0);
}
// Historical display and a concurrent full restore must not receive today's
// periodic quotes, including when the date/restore changes during an await.
for (const opts of [
  {selectedDate:'2026-10-09'},
  {fullRestore:true},
  {selectHistoryAfterFetch:true},
  {beginRestoreAfterFetch:true},
  {beginTradesRestoreAfterFetch:true},
  {completeTradesRestoreAfterFetch:true},
  {rollDateAfterFetch:true}
]) {
  const blocked=await testPoll(opts);
  assert.equal(blocked.cache['005930'],1000,'out-of-date price must not overwrite historical/restore display');
  assert.equal(blocked.rows.length,0);
  assert.equal(blocked.summaryCount,0);
  assert.equal(blocked.persistedCount,0);
  if(opts.selectedDate || opts.fullRestore) assert.equal(blocked.networkCount,0,'blocked state must not call provider');
  else assert.equal(blocked.networkCount,1,'late state change discards completed response');
}

// Regression: identical confirmed quotes may update the status label but
// must not rebuild chart/table DOM on a 60s timer or manual price-only poll.
for (const view of ['acct','gsheet']) {
  const noChange=await testPoll({view,initialPrice:12345,
    initialUpdated:'2026.10.13',initialPriceLabel:'2026.10.13 조회값',
    existingRows:true});
  assert.equal(noChange.networkCount,1,'fresh source still checked');
  assert.equal(noChange.repaintCount,0,'unchanged quote must not repaint');
  assert.equal(noChange.preservedTabCalls,0,'변동 없는 가격은 탭 업데이트도 요구하지 않음');
  assert.equal(noChange.summaryCount,0,'unchanged quote must not recalculate totals');
  assert.equal(noChange.cacheInvalidations,0,'unchanged quote must retain view cache');
  assert.equal(noChange.rows[0].evalAmt,24690,'existing financial valuation preserved');
  assert.equal(noChange.persistedCount,0,'poll must remain entirely read-only');
  assert.match(noChange.status[0],/변동 없음/);
}
// Equal price but changed source date is a new dated valuation.
const updatedAsOf=await testPoll({view:'acct',initialPrice:12345,
  initialUpdated:'2026.10.09',initialPriceLabel:'2026.10.09 기준일 이전값',
  existingRows:true});
assert.equal(updatedAsOf.repaintCount,1,'new as-of must repaint even with equal value');
assert.equal(updatedAsOf.updated,'2026.10.13');
// Equal quote with changed FX can change KRW valuation even if the
// transport-level result has the same quoted price.
const changedFx=await testPoll({view:'acct',initialPrice:12345,
  initialUpdated:'2026.10.13',initialPriceLabel:'2026.10.13 조회값',
  existingRows:true,exchangeRatesBefore:{USD:1400},exchangeRatesAfter:{USD:1401}});
assert.equal(changedFx.repaintCount,1,'FX movement must not be hidden by quote no-op');
const firstPaint=await testPoll({view:'acct',initialPrice:12345,
  initialUpdated:'2026.10.13',initialPriceLabel:'2026.10.13 조회값',
  existingRows:false});
assert.equal(firstPaint.repaintCount,1,'first quote must paint even if cache is identical');
// Changed numeric quote always invalidates and revalues, never only status.
const changedQuote=await testPoll({view:'acct',initialPrice:12000,
  initialUpdated:'2026.10.13',initialPriceLabel:'2026.10.13 조회값',
  existingRows:true});
assert.equal(changedQuote.repaintCount,1);
assert.equal(changedQuote.rows[0].evalAmt,24690);
// Exercise the real renderer, not just the price-polling mock: normal data
// restore still rebuilds tabs, but quote-only updates preserve the DOM.
const refreshSource = dataSource.match(/function refreshAll\(options\)\s*\{([\s\S]*?)\n\}/);
assert.ok(refreshSource,'the production refreshAll must support a safe render option');
const renderSteps=[];
const refreshCtx=vm.createContext({
  recomputeRows:()=>renderSteps.push('rows'),
  invalidateViewCache:()=>renderSteps.push('invalidate'),
  renderSummary:()=>renderSteps.push('summary'),
  buildTabBar:()=>renderSteps.push('tabs'),
  shouldRenderCharts:()=>true,
  renderDonut:()=>renderSteps.push('donut'),
  renderView:()=>renderSteps.push('view'),
  currentView:'acct'
});
vm.runInContext('function refreshAll(options) {'+refreshSource[1]+'\n}',refreshCtx);
vm.runInContext('refreshAll()',refreshCtx);
assert.deepEqual(renderSteps,['rows','invalidate','summary','tabs','donut','view'],
  'full restore/ledger changes must preserve the original refresh path');
renderSteps.length=0;
vm.runInContext('refreshAll({preserveTabBar:true})',refreshCtx);
assert.deepEqual(renderSteps,['rows','invalidate','summary','donut','view'],
  'price-only updates skip only tab rebuilding, never revaluation or charts');
console.log('PRICE_POLL_UNCHANGED_RENDER_SKIP_PASS equalQuotes=2 dateFXChanges=2 firstPaint=1');
console.log('✅ 현재가 polling 설정 탭 rows·손익·캐시 갱신, DOM 보존, 비영속성, 실패/hidden 회귀 통과');

// Startup auto-quote is lower priority than an explicit user's full restore.
// The actual function must not compete with a p=1 update, nor apply an old
// response after the restore epoch, workbook, selection or manual poll changes.
const startupMatch = source.match(/async function autoLoadPrices\(\) \{([\s\S]*?)\n\}/);
assert.ok(startupMatch, 'startup price loader must be covered by actual-source VM');
const startupPriceBadge = source.match(/function _renderUnavailablePriceBadge\(\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(startupPriceBadge, 'startup preview must use the real stored-price badge');
const startupSource = lookupGuard + '\n' + startupPriceBadge + '\nasync function autoLoadPrices() {' + startupMatch[1] + '\n}';
async function testStartupAuto({busy=false, manual=false, historical=false,
  takeover='', empty=false}={}) {
  let calls=0, paints=0, localSaves=0, generation=1;
  let finish;
  const gate=new Promise(resolve=>{finish=resolve;});
  const selection={value:historical?'2026-11-14':'2026-11-15'};
  const priceCache={'005930':100};
  const badge={style:{}};
  const ctx=vm.createContext({
    _fullPortfolioUpdateInProgress:busy,
    _manualPriceRefreshInFlight:manual?{}:null,
    _gsSettingsLoadEpoch:1,
    GSHEET_API_URL:'test-gas',
    lastUpdated:'2026.11.14',
    savedPrices:priceCache,
    savedPriceDates:{'005930':'2026.11.14 종가'},
    window:{},
    getDateStr:daysAgo=>daysAgo===0?'2026-11-15':daysAgo===1?'2026-11-14':'2026-11-10',
    getGsheetConnectionGeneration:()=>generation,
    isGsheetConnectionCurrent:(url,gen)=>url===ctx.GSHEET_API_URL&&gen===generation,
    $el:id=>id==='dateBadge'?badge:id==='quickDateInput'?selection:null,
    fetchFromGsheet:async()=>{calls++;return gate;},
    _currentPriceTargetCount:()=>1,
    _startupPriceTargets:()=>({}),_startupCacheCoverage:()=>({cached:1,total:1}),_startupReadLabel:()=>'',
    _resolvePriceDateLabel:()=> '2026.11.15 조회값',
    _pricePortfolioSummary:()=>'',_priceDiagSummary:()=>'',_priceLookupSummary:()=>'',
    _priceStatusLayout:(primary)=>primary,
    setStatusLabel:()=>{}, updateDateBadge:()=>{}, savePriceCache:()=>{localSaves++;},
    refreshAll:()=>{paints++;}
  });
  vm.runInContext('const _portfolioUsdValuationQuotes = new Map();\n' + valuationSource + '\n' + startupSource,ctx);
  const done=vm.runInContext('autoLoadPrices()',ctx);
  await Promise.resolve();
  if(busy||manual||historical) {
    assert.equal(calls,0,'higher-priority action or past-date display must skip startup GET');
    await done;
    return {calls,paints,localSaves,cache:priceCache};
  }
  assert.equal(calls,1,'uncontended startup still fetches fresh GAS quotes');
  assert.equal(paints,1,'dated preview must paint before the network result');
  assert.match(badge.textContent,/2026\.11\.14 기존 종가/);
  assert.equal(localSaves,0,'stored preview must not persist a quote');
  if(takeover==='restore') {
    // User's latest full update finished before the startup network answered.
    ctx._fullPortfolioUpdateInProgress=true;
    ctx._gsSettingsLoadEpoch=2;
    ctx._fullPortfolioUpdateInProgress=false;
  } else if(takeover==='manual') {
    ctx._manualPriceRefreshInFlight={};
  } else if(takeover==='date') {
    selection.value='2026-11-14';
  } else if(takeover==='connection') {
    ctx.GSHEET_API_URL='next-gas';
    generation=2;
  }
  finish(empty?null:{'005930':150});
  await done;
  return {calls,paints,localSaves,cache:priceCache};
}
const startupNormal=await testStartupAuto();
assert.equal(startupNormal.calls,1);
assert.equal(startupNormal.paints,2,'stored preview and verified remote result each paint once');
assert.equal(startupNormal.cache['005930'],150);
assert.equal(startupNormal.localSaves,1);
for (const opts of [{busy:true},{manual:true},{historical:true}]) {
  const x=await testStartupAuto(opts);
  assert.equal(x.calls,0);
  assert.equal(x.paints,0);
  assert.equal(x.localSaves,0);
}
for (const takeover of ['restore','manual','date','connection']) {
  const x=await testStartupAuto({takeover});
  assert.equal(x.calls,1);
  assert.equal(x.paints,1,'only the earlier stored preview paints; stale GET must not repaint after '+takeover);
  assert.equal(x.localSaves,0,'stale startup GET must not persist cache after '+takeover);
  assert.equal(x.cache['005930'],100,'stale startup GET must not overwrite newer quote after '+takeover);
}
const emptyBeforeRestore=await testStartupAuto({takeover:'restore',empty:true});
assert.equal(emptyBeforeRestore.calls,1,'do not launch a second historical GET after restore takeover');
console.log('INITIAL_AUTO_PRICE_PRIORITY_PASS startupFresh=1 blockedBefore=3 staleAfter=4 financialWrites=0');

// Actual price loader: fund history must start before the stock request finishes.
// Deferred responses verify concurrency without a wall-clock performance threshold.
const innerLoader = source.match(/async function _fetchFromGsheetInner\(dateStr, options\) \{[\s\S]*?\n\}/)?.[0];
assert.ok(innerLoader);
async function checkParallelHistory({fundFailure=false, stale=false, stocks=true, funds=true, usdQuote=false, missingFx=false, journalRace=false}={}) {
  let finishStock, finishFund, connected=true, dirty=false;
  const calls=[];
  const stockResponse=new Promise(resolve=>{finishStock=resolve;});
  const fundResponse=new Promise((resolve,reject)=>{finishFund=fundFailure?reject:resolve;});
  const ctx=vm.createContext({
    GSHEET_API_URL:'test-gas',window:{},exchangeRates:{},console:{warn(){},info(){}},
    _getPortfolioRemoteDirty:()=>dirty?{}:null,
    getGsheetConnectionGeneration:()=>1,isGsheetConnectionCurrent:()=>connected,
    normName:x=>x,normalizeStockCode:x=>x,
    rawHoldings:stocks?[{name:'Stock',code:'005930',qty:1}]:[],
    fundDirect:funds?{Fund:1}:{},STOCK_CODE:{Stock:'005930'},_gsheetCodeList:[],
    EDITABLE_PRICES:funds?[{name:'Fund',code:''}]:[],
    getEPWithCode:()=>stocks?[{name:'Stock',code:'005930'}]:[],
    _kstDateOffset:()=> '2026-07-28',getDateStr:()=> '2026-10-26',
    requestGsheetActionJson:(action,params,opts)=>{
      calls.push({action,params,opts});
      return action==='getPrices'?stockResponse:params.codes==='005930'?Promise.resolve({status:'ok',prices:{}}):fundResponse;
    },
    MarketDataProvider:null,
  });
  ctx.window.MarketDataProvider={normalizeMarketPrice:({closePrice,marketDate})=>({
    status:closePrice>0?'OK':'NEEDS_REVIEW',closePrice,sourceDate:marketDate,fallback:false
  })};
  const targetPredicate=source.match(/function _isCurrentPriceTarget\(item\) \{[\s\S]*?\n\}/)[0];
  const currencyNormalizer=source.match(/function _normalizeFetchedPriceCurrency\([^]*?\n\}/)[0];
  vm.runInContext(lookupGuard+'\n'+currencyNormalizer+'\n'+targetPredicate+'\n'+innerLoader,ctx);
  const pending=vm.runInContext(`_fetchFromGsheetInner('2026-10-26',{persist:${!journalRace},polling:${journalRace},targetUrl:'test-gas',generation:1})`,ctx);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(calls.length,Number(stocks)+Number(funds),'both independent reads start before either finishes');
  if(funds) {
    const fundCall=calls.find(x=>x.action==='getPriceHistory');
    assert.equal(fundCall.params.codes,'Fund');
    assert.equal(fundCall.params.to,'2026-10-26');
    assert.equal(fundCall.opts.targetUrl,'test-gas');
    if(fundFailure)finishFund(Error('fund offline'));
    else finishFund({status:'ok',prices:{Fund:[
      {date:'2026-10-23',price:90},{date:'2026-10-26',price:100}
    ]}});
  }
  if(stale) connected=false;
  if(journalRace) dirty=true;
  if(stocks)finishStock({status:'ok',prices:{'005930':usdQuote?350:200},priceDates:{'005930':'2026-10-26'},...(usdQuote?{priceCurrencies:{'005930':'USD'},exchangeRates:missingFx?{}:{USD:1400}}:{})});
  const result=await pending;
  if(stale||journalRace){assert.equal(result,null);assert.equal(ctx.window._gsheetPriceMeta,undefined);assert.deepEqual(ctx.exchangeRates,{});return;}
  assert.equal(result?.['005930'],stocks?(usdQuote?(missingFx?undefined:490000):200):undefined);
  assert.equal(result?.Fund,funds&&!fundFailure?100:undefined);
  if(funds&&!fundFailure)assert.equal(result.__gsheetPriceMeta.Fund.sourceDate,'2026-10-26');
}
await checkParallelHistory();
await checkParallelHistory({fundFailure:true});
await checkParallelHistory({stale:true});
await checkParallelHistory({stocks:false});
await checkParallelHistory({funds:false});
console.log('PASS: independent stock/fund reads overlap; failure isolation and stale-connection guard preserved');

await checkParallelHistory({usdQuote:true,funds:false});
await checkParallelHistory({usdQuote:true,funds:false,journalRace:true});
await checkParallelHistory({usdQuote:true,missingFx:true,funds:false});


// Manual quote-only button must never run the full portfolio restore or a
// persistent price write. Keep the real button handler under VM test.
const html = fs.readFileSync('src/web/index.html', 'utf8');
const delegates = fs.readFileSync('src/web/app/event_delegation.js', 'utf8');
assert.match(html, /id="quickPriceBtn"/);
assert.match(html, /aria-label="현재가만 조회"/);
assert.match(delegates, /quickPriceBtn:\s*\(\) => typeof refreshCurrentPricesOnly/);
const manualMatch = source.match(/async function refreshCurrentPricesOnly\(\)\s*\{([\s\S]*?)\n\}/);
assert.ok(manualMatch,'missing manual price-only handler');
assert.doesNotMatch(manualMatch[1], /loadSettings\(|persist:\s*true|savePriceCache\(|getPriceHistory\(/);
assert.match(manualMatch[1], /await pollCurrentPrices\(\)/);
const manualSource = lookupGuard + '\n' + 'let _manualPriceRefreshInFlight = null;\n'
  + 'async function refreshCurrentPricesOnly() {' + manualMatch[1] + '\n}';
async function testManual({date='2026-11-01',connected=true,boot=true,fullBusy=false,
  result=true,pending=false,hasSeparatePanel=true}={}) {
  const calls=[],status=[];
  const btn={disabled:false,busy:false,label:{textContent:'현재가만 조회'},
    setAttribute(name){this.busy=name==='aria-busy';},
    removeAttribute(name){if(name==='aria-busy')this.busy=false;},
    querySelector(){return this.label;}};
  const full={disabled:fullBusy};
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const ctx=vm.createContext({
    GSHEET_API_URL: connected?'https://script.google.com/macros/s/TEST/exec':'',
    _gsBootRestored: boot,_gsPortfolioRestoreRequired:false,
    _fullPortfolioUpdateInProgress:fullBusy,_resetParallelPriceStatus(){},_clearStaleParallelPriceStatus(){},
    getDateStr:()=> '2026-11-01',
    $el:id=>id==='quickPriceBtn'?btn:id==='quickFetchBtn'?full:id==='quickDateInput'?{value:date}:id==='parallel-price-status'&&hasSeparatePanel?{}:null,
    setStatusLabel:(message,type)=>status.push({message,type}),
    _showServerStoredPriceLookup:async(_input,_date,{parallel}={})=>{calls.push(parallel?'parallel-server-only':'server-only');return true;},
    pollCurrentPrices:async()=>{calls.push('poll');if(pending)await gate;return result;}
  });
  vm.runInContext(manualSource,ctx);
  const p=vm.runInContext('refreshCurrentPricesOnly()',ctx);
  if(pending) {
    await Promise.resolve();
    assert.equal(btn.disabled,true,'manual request must block duplicate clicks');
    assert.equal(full.disabled,true,'manual request must block concurrent full restore');
    const duplicate=vm.runInContext('refreshCurrentPricesOnly()',ctx);
    assert.equal(calls.length,1,'repeated manual clicks share one request');
    release();
    assert.equal(await duplicate,result);
  }
  const ok=await p;
  assert.equal(btn.disabled,false);
  assert.equal(btn.busy,false);
  assert.equal(btn.label.textContent,'현재가만 조회');
  assert.equal(full.disabled,fullBusy,'full button must be restored to original state');
  return {ok,calls,status};
}
const manualOk=await testManual({pending:true});
assert.equal(manualOk.ok,true);
assert.equal(manualOk.calls.length,1);
assert.equal((await testManual({date:'2026-10-30'})).calls.length,0,'past-date quote must not overwrite historical view');
assert.deepEqual((await testManual({boot:false})).calls,['server-only'],'unverified bootstrap never polls or blocks the isolated lookup');
assert.deepEqual((await testManual({fullBusy:true})).calls,['parallel-server-only'],'a running restore allows only the separated stored-price read');
assert.equal((await testManual({fullBusy:true,hasSeparatePanel:false})).calls.length,0,'a mixed cached page cannot use the shared status in parallel');
assert.equal((await testManual({connected:false})).calls.length,0,'no GAS must not request price');
const manualMissing=await testManual({result:false});
assert.equal(manualMissing.ok,false);
assert.equal(manualMissing.calls.length,1);
assert.match(manualMissing.status.at(-1).message,/마지막 정상 평가가격 유지/);
console.log('PRICE_ONLY_MANUAL_REFRESH PASS readonly=true fullRestore=false pastDateGuard=true');

// Verify non-persistent quotes never join a persistent writer's in-flight
// request for the same workbook, generation, and date.
const fetchOuter = source.match(/async function fetchFromGsheet\(dateStr, options\)\s*\{([\s\S]*?)\n\}/);
assert.ok(fetchOuter, 'must test actual fetchFromGsheet wrapper');
assert.match(fetchOuter[1], /'\|p='\s*\+\s*\(options\?\.persist/);
{
  const calls=[], pending=[];
  const context=vm.createContext({
    GSHEET_API_URL:'https://script.google.com/macros/s/test/exec',
    getGsheetConnectionGeneration:()=>1,
    isGsheetPortfolioWriteReady:()=>true,
    _fetchFromGsheetInner:async (date,opts)=>{
      const mode=opts.persist?'write':'read';
      calls.push({date,mode});
      return await new Promise(resolve=>pending.push({mode,resolve}));
    }
  });
  vm.runInContext('const _inFlightFetches = {};\nasync function fetchFromGsheet(dateStr, options) {'
    + fetchOuter[1] + '\n}',context);
  const quote1=vm.runInContext("fetchFromGsheet('2026-11-01',{persist:false})",context);
  const quote2=vm.runInContext("fetchFromGsheet('2026-11-01',{persist:false})",context);
  const writer=vm.runInContext("fetchFromGsheet('2026-11-01',{persist:true})",context);
  assert.equal(calls.length,2,'same mode deduplicated, read/write mode isolated');
  assert.deepEqual(calls.map(x=>x.mode),['read','write']);
  pending.find(x=>x.mode==='read').resolve({kind:'quote-only'});
  assert.equal((await quote1).kind,'quote-only');
  assert.equal((await quote2).kind,'quote-only');
  pending.find(x=>x.mode==='write').resolve({kind:'price-writer'});
  assert.equal((await writer).kind,'price-writer');

  const next=vm.runInContext("fetchFromGsheet('2026-11-01',{persist:false})",context);
  assert.equal(calls.length,3,'completed in-flight key must be released');
  pending.at(-1).resolve({kind:'fresh-quote'});
  assert.equal((await next).kind,'fresh-quote');
}
console.log('PASS: read-only price lookup isolated from same-date persist=true writer');

// Exercise the actual toolbar + isolated read functions, not a replacement
// that can accidentally pass while the production handler remains coupled.
const isolatedLookupSource = source.slice(source.indexOf('function _needsServerOnlyPriceLookup()'),
  source.indexOf('function startPricePolling()')) + '\n'
  + source.slice(source.indexOf('function _priceStatusLayout('),source.indexOf('function _pricePortfolioSummary('));
const storedHoldings = [
  {code:'A005930',qty:2,assetType:'주식'},
  {code:'F00001',qty:1,assetType:'펀드'},
  {code:'F00080',qty:1,assetType:'펀드'},
  {code:'ZZZ',qty:0,assetType:'주식'},
  {code:'VT',qty:2,assetType:'ETF'}
];
const storedPrices = { '005930':[{date:'2026-12-03',price:60000},{date:'2026-12-02',price:59000}],
  F00001:[{date:'2026-12-04',price:100500}], VT:[{date:'2026-12-04',price:130.25}],
  DIRTY:[{date:'2026-12-04',price:99999}] };
async function testStoredLookup({boot=false,dirty=false,pendingEmpty=false,date='2026-12-04',change,
  missing=false, badPrice=null, badHolding=null, denied=false, duplicate=false}={}) {
  const events=[], statuses=[], access=[];
  const input={value:date};
  const label={textContent:'현재가만 조회'};
  const btn={disabled:false,setAttribute(){},removeAttribute(){},querySelector(){return label;}};
  const full={disabled:false};
  const local={version:'LOCAL-UNSAVED',rawTrades:[{code:'DIRTY',qty:999}],prices:{DIRTY:77}};
  for(const val of [local.rawTrades[0], local.rawTrades, local.prices,local])Object.freeze(val);
  const writes=()=>assert.fail('storage, restoration or valuation must not be called');
  const today='2026-12-07';
  let generation=22, epoch=9, reads=0;
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const ctx=vm.createContext({
    GSHEET_API_URL:'workbook-A',_gsBootRestored:boot,_gsPortfolioRestoreRequired:false,_gsSettingsLoadEpoch:epoch,
    document:{hidden:false},getDateStr:()=>today,getGsheetConnectionGeneration:()=>generation,
    isGsheetConnectionCurrent:(t,g)=>t==='workbook-A'&&g===generation,
    _getPortfolioRemoteDirty:()=>dirty?local:null,
    _getPendingExplicitEmptyTradeSync:()=>pendingEmpty?local:null,
    savedPrices:local.prices,rawTrades:local.rawTrades,savePriceCache:writes,refreshAll:writes,
    loadSettings:writes,lsSave:writes,requestGsheetFormJson:writes,
    $el:id=>id==='quickDateInput'?input:id==='quickPriceBtn'?btn:id==='quickFetchBtn'?full:null,
    setStatusLabel:(msg,type)=>statuses.push({msg,type}),
    pollCurrentPrices:async()=>{events.push('LIVE');return true;},
    requestGsheetActionJson:async(action,params,opts)=>{
      events.push(action);
      access.push(JSON.parse(JSON.stringify({params,opts})));
      if(action==='getHoldings'){
        if(++reads===1&&duplicate)await gate;
        if(denied)return {status:'error',message:'unauthorized'};
        let rows=storedHoldings;
        if(badHolding)rows=rows.concat(badHolding);
        if(reads===2&&change==='holdings')rows=rows.filter(x=>x.code!=='VT');
        if(reads===2&&change==='type')rows=rows.concat({code:'VT',qty:1,assetType:'펀드'});
        if(reads===2&&change==='order')rows=[...rows].reverse();
        return {status:'ok',holdings:rows};
      }
      assert.equal(action,'getPriceHistory');
      if(change==='target'){generation++;ctx.GSHEET_API_URL='workbook-B';}
      if(change==='epoch')ctx._gsSettingsLoadEpoch=++epoch;
      if(change==='hidden')ctx.document.hidden=true;
      if(change==='date')input.value='2026-12-03';
      return {status:'ok',prices:missing?{}:{...storedPrices,...badPrice}};
    }
  });
  vm.runInContext(isolatedLookupSource,ctx);
  const run=()=>vm.runInContext('refreshCurrentPricesOnly()',ctx);
  const task=run();
  if(duplicate){
    assert.equal(btn.disabled,true); assert.equal(full.disabled,true);
    const also=run();
    assert.deepEqual(events,['getHoldings']);
    release();
    assert.equal(await also,true);
  }
  const ok=await task;
  assert.equal(btn.disabled,false); assert.equal(full.disabled,false);
  assert.deepEqual(local.prices,{DIRTY:77}); assert.equal(local.rawTrades[0].qty,999);
  assert.equal(ctx._gsBootRestored,boot);
  for(const got of access){
    assert.equal(got.opts.targetUrl,'workbook-A');
    assert.equal(got.opts.generation,22); assert.equal(got.opts.retry,0);
  }
  return {ok, events, access, msg:statuses.at(-1)?.msg};
}
for(const state of [{},{boot:true,dirty:true},{boot:true,pendingEmpty:true},{duplicate:true},{change:'order'}]){
  const got=await testStoredLookup(state);
  assert.equal(got.ok,true);
  assert.deepEqual(got.events,['getHoldings','getPriceHistory','getHoldings']);
  assert.deepEqual(got.access[1].params,{from:'2026-11-28',to:'2026-12-04',codes:'005930,F00001,VT'});
  assert.match(got.msg,/서버 저장값 3\/3건/);
  assert.match(got.msg,/005930 · 60,000 · 기준일 2026-12-03/);
  assert.match(got.msg,/펀드 · 저장 총 평가액\(NAV 아님\)/);
  assert.match(got.msg,/평가 재계산 아님/);
  assert.doesNotMatch(got.msg,/DIRTY|ZZZ|F00080|59,000/);
}
for(const change of ['target','date','holdings','type','epoch','hidden']){
  const got=await testStoredLookup({change});
  assert.equal(got.ok,false);
  assert.doesNotMatch(got.msg,/60,000|100,500/);
}
assert.deepEqual((await testStoredLookup({denied:true})).events,['getHoldings']);
assert.deepEqual((await testStoredLookup({date:'2026-02-30'})).events,[]);
assert.deepEqual((await testStoredLookup({date:'2026-12-08'})).events,[]);
assert.deepEqual((await testStoredLookup({boot:true,date:'2026-12-07'})).events,['LIVE']);
assert.equal((await testStoredLookup({badHolding:{code:'A111111',qty:'x'}})).ok,false);
assert.equal((await testStoredLookup({missing:true})).ok,false);
const bad = await testStoredLookup({badPrice:{ VT:[{date:'2026-12-04',price:101},{date:'2026-12-04',price:102}]}});
assert.match(bad.msg,/서버 저장값 2\/3건/);
assert.doesNotMatch(bad.msg,/VT ·/);
console.log('PC_MOBILE_SERVER_ONLY_LOOKUP_PASS cases=18 liveLedgerWrites=0 localLedgerWrites=0');
