// Keep saved numeric prices in the editable item's declared currency. The quote
// currency is transport metadata, never a mutation of the financial master.
function _normalizeFetchedPriceCurrency(price, quoteCurrency, itemCurrency, rates) {
  const value = Number(price), target = String(itemCurrency || 'KRW').toUpperCase();
  const source = String(quoteCurrency || target).toUpperCase();
  if (!(value > 0) || !Number.isFinite(value)) return null;
  let converted = value;
  if (source !== target) {
    const fromRate = source === 'KRW' ? 1 : Number(rates?.[source]);
    const toRate = target === 'KRW' ? 1 : Number(rates?.[target]);
    if (!(fromRate > 0) || !(toRate > 0) || !Number.isFinite(fromRate) || !Number.isFinite(toRate)) return null;
    converted = value * fromRate / toRate;
  }
  return target === 'KRW' ? Math.round(converted) : converted;
}

// ════════════════════════════════════════════════════════════════
//  settings_fetch.js — GAS 가격 조회·자동로드 (fetchFromGsheet, autoLoadPrices)
//  의존: settings.js, data.js
// ════════════════════════════════════════════════════════════════

// ★ [버그수정] 같은 날짜에 대한 가격 조회가 동시에 여러 곳(자동조회/업데이트 버튼/현재가 편집창)에서
//   겹쳐 호출되면, 나중에 도착한 응답이 먼저 것을 덮어써서 "2번 눌러야 반영되는" 문제와
//   "이미 조회 중인데 또 새로 조회를 시작해 오래 걸리는" 문제가 함께 발생했음
//   → 같은 날짜 요청이 이미 진행 중이면 새로 조회하지 않고 그 결과를 같이 기다림 (요청 1개로 통합)
const _inFlightFetches = {};

// Only consume dated USD/KRW from the same workbook. Live FX still assists
// trade entry, but never stands in for a missing valuation history row.
const _portfolioUsdValuationQuotes = new Map();
let _portfolioUsdFxRead = null;
function _selectPortfolioUsdFx(payload, from, asOf) {
  if (payload?.status !== 'CONFIRMED' || payload.source !== '환율이력' || !Array.isArray(payload.history)) return null;
  const byDate = new Map();
  for (const row of payload.history) {
    const date = String(row?.date || ''), rate = Number(row?.rate);
    if (row?.currency !== 'USD' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < from || date > asOf
        || !Number.isFinite(rate) || rate < 10 || rate > 10000) continue;
    if (byDate.has(date) && byDate.get(date) !== rate) return null;
    byDate.set(date, rate);
  }
  const date = Array.from(byDate.keys()).sort().pop();
  return date ? {date, rate:byDate.get(date), asOf} : null;
}
function _readPortfolioUsdFx(asOf, targetUrl, generation, forceFresh) {
  const now = Date.now(), key = JSON.stringify([asOf,targetUrl,generation]);
  if (!forceFresh && _portfolioUsdFxRead?.key === key && now - _portfolioUsdFxRead.startedAt < 300000)
    return _portfolioUsdFxRead.promise;
  const from = _kstDateOffset(asOf, -4);
  const promise = Promise.resolve().then(() => requestGsheetActionJson(
    'getExchangeRateHistory', {from,to:asOf,currencies:'USD'}, {timeoutMs:12000,retry:0,targetUrl}
  )).then(result => _selectPortfolioUsdFx(result, from, asOf)).catch(() => null);
  _portfolioUsdFxRead = {key, startedAt:now, promise};
  return promise;
}
function _applyPortfolioUsdValuationQuotes(results) {
  const evidence = results?.__portfolioUsdValuation;
  if (!evidence) return false;
  let changed = false;
  for (const [code, next] of Object.entries(evidence)) {
    const previous = _portfolioUsdValuationQuotes.get(code) || null;
    if (JSON.stringify(next) !== JSON.stringify(previous)) changed = true;
    if (next) _portfolioUsdValuationQuotes.set(code, next);
    else _portfolioUsdValuationQuotes.delete(code);
  }
  return changed;
}
function _portfolioUsdValuationFor(code, price) {
  const evidence = _portfolioUsdValuationQuotes.get(code);
  return evidence && evidence.quote === price
    && (typeof isGsheetConnectionCurrent !== 'function'
      || isGsheetConnectionCurrent(evidence.targetUrl,evidence.generation)) ? evidence : null;
}


function _isCurrentPriceTarget(item) {
  const rawItemName = String(item?.name || '').trim();
  const itemName = normName(rawItemName);
  const itemCode = normalizeStockCode(item?.code || '');
  if (fundDirect && (Object.prototype.hasOwnProperty.call(fundDirect, rawItemName)
      || Object.prototype.hasOwnProperty.call(fundDirect, itemName))) return true;
  return rawHoldings.some(holding => {
    if (!(Number(holding?.qty) > 0)) return false;
    const holdingName = normName(holding?.name || '');
    const holdingCode = normalizeStockCode(holding?.code || STOCK_CODE[holdingName] || STOCK_CODE[holding?.name] || '');
    return (itemCode && holdingCode === itemCode) || (itemName && holdingName === itemName);
  });
}

function _currentPriceTargetCount() {
  const fetchedCount = Number(window._gsheetPriceTargetCount);
  if (Number.isFinite(fetchedCount) && fetchedCount >= 0) return fetchedCount;
  return EDITABLE_PRICES.filter(_isCurrentPriceTarget).length;
}

// Automatic startup only. Calendar arrays are checked against the existing
// source calendars by the startup regression, not inferred from empty quotes.
const STARTUP_PRICE_CLOSED_DATES = {"KR": {"2026": ["2026-01-01", "2026-02-16", "2026-02-17", "2026-02-18", "2026-03-02", "2026-05-01", "2026-05-05", "2026-05-25", "2026-06-03", "2026-07-17", "2026-08-17", "2026-09-24", "2026-09-25", "2026-10-05", "2026-10-09", "2026-12-25", "2026-12-31"], "2027": ["2027-01-01", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-03", "2027-05-05", "2027-05-13", "2027-07-19", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-04", "2027-10-11", "2027-12-27", "2027-12-31"]}, "US": {"2026": ["2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25"], "2027": ["2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"]}};
function _startupMarketClock(now, zone) {
  const parts = new Intl.DateTimeFormat('en-GB', {timeZone:zone, year:'numeric',
    month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return {date:p.year+'-'+p.month+'-'+p.day, minutes:Number(p.hour)*60+Number(p.minute)};
}
function _startupMarketSession(market, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return 'UNKNOWN';
  const d = new Date(date+'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==date) return 'UNKNOWN';
  if (d.getUTCDay()===0 || d.getUTCDay()===6) return 'CLOSED';
  const days = STARTUP_PRICE_CLOSED_DATES[market]?.[date.slice(0,4)];
  return Array.isArray(days) ? (days.includes(date)?'CLOSED':'OPEN') : 'UNKNOWN';
}
function _startupTargetMarket(item) {
  const market=String(item?.market || '').trim().toUpperCase();
  if (['US','USA','NYSE','NASDAQ','AMEX','OTC'].includes(market)) return 'US';
  if (['KR','KOR','KRX','KOSPI','KOSDAQ','KONEX'].includes(market)) return 'KR';
  // Domestic instrument identifiers, not currency alone. A real explicit
  // foreign market or a USD record without a market is not guessed.
  if ((!market || market==='UNSPECIFIED') && String(item?.currency||'').toUpperCase()!=='USD'
    && (/^[0-9]{4}[0-9A-Z]{2}$/.test(item?.code||'') || /^F\d{5}$/.test(item?.code||''))) return 'KR';
  return '';
}
function _startupClosedTarget(item, iso, now) {
  try {
    const market=_startupTargetMarket(item);
    const kr=_startupMarketClock(now,'Asia/Seoul');
    if (!market || kr.date!==iso) return null;
    if (market==='KR') return _startupMarketSession('KR',iso)==='CLOSED'?{market,to:iso}:null;
    const ny=_startupMarketClock(now,'America/New_York');
    if (_startupMarketSession('US',ny.date)==='CLOSED'
      // Saturday KST can still be Friday's open session in New York.
      // Only cut over after the US regular close; no new weekday polling policy.
      || (_startupMarketSession('KR',iso)==='CLOSED' && ny.date<iso
        && _startupMarketSession('US',ny.date)==='OPEN' && ny.minutes>=960))
      return {market,to:ny.date};
  } catch (_) {}
  return null;
}
function _startupPriceTargets() {
  const byCode = new Map(), uncoded = new Map();
  const add=(item)=>{
    const name=String(item?.name || '').trim();
    const code=normalizeStockCode(item?.code||'');
    if (!name || !code || byCode.has(code)) return;
    byCode.set(code,{...item,code,name});
  };
  if (typeof getEPWithCode==='function') getEPWithCode().filter(_isCurrentPriceTarget).forEach(add);
  const source=typeof _gsheetCodeList!=='undefined'&&Array.isArray(_gsheetCodeList)?_gsheetCodeList:[];
  source.filter(_isCurrentPriceTarget).forEach(add);
  for (const item of rawHoldings || []) {
    if (item?.fund || !(Number(item?.qty)>0) || !item.name) continue;
    const code=normalizeStockCode(item.code || STOCK_CODE[normName(item.name)] || STOCK_CODE[item.name] || '');
    const master=code&&typeof getEPByCode==='function' ? getEPByCode(code) : null;
    add({...item,...master,code,name:master?.name||item.name});
  }
  const codesByName = new Map(), trackName=(name,code)=>{
    const key=normName(name); if(!key||!code||!byCode.has(code))return;
    if(!codesByName.has(key))codesByName.set(key,new Set());
    codesByName.get(key).add(code);
  };
  for (const [code,item] of byCode) trackName(item.name,code);
  for (const item of rawHoldings || []) if (item?.name && Number(item?.qty)>0)
    trackName(item.name,normalizeStockCode(item.code || STOCK_CODE[normName(item.name)] || STOCK_CODE[item.name] || ''));
  for(const item of EDITABLE_PRICES || []) {
    const key=normName(item?.name||'');
    if(!item?.code && key && !codesByName.has(key) && !uncoded.has(key) && _isCurrentPriceTarget(item))
      uncoded.set(key,item);
  }
  return {coded:[...byCode.values()],uncoded:[...uncoded.values()],codesByName};
}
function _startupCacheCoverage(targets, cache) {
  const ownPositive=key=>!!key&&Object.prototype.hasOwnProperty.call(cache,key)
    && Number.isFinite(Number(cache[key]))&&Number(cache[key])>0;
  const hits=new Set(), uncoded=new Set(targets.uncoded.map(i=>normName(i.name)));
  const codeSet=new Set(targets.coded.map(i=>i.code));
  for (const k of Object.keys(cache)) {
    if (!ownPositive(k)) continue;
    if (codeSet.has(k)) { hits.add('c:'+k);continue; }
    const name=normName(k), matched=targets.codesByName.get(name);
    if(matched?.size===1)hits.add('c:'+matched.values().next().value);
    else if(!matched&&uncoded.has(name))hits.add('n:'+name);
  }
  return {cached:hits.size,total:targets.coded.length+targets.uncoded.length};
}
function _startupReadOutcome(data) {
  if (data?.status==='ok' && data.prices && typeof data.prices==='object') return 'OK';
  if (['CLIENT_TIMEOUT','HTTP_401','HTTP_403','HTTP_429','INVALID_RESPONSE','SERVER_ERROR'].includes(data?.errorCode))
    return data.errorCode;
  return 'UNVERIFIED';
}
function _startupReadLabel(evidence) {
  const labels={CLOSED:'휴장·생략',OK:'응답 확인',EMPTY:'확정값 없음',PARTIAL:'일부 확인',
    CLIENT_TIMEOUT:'시간 초과',HTTP_401:'인증 실패',HTTP_403:'접근 거부',HTTP_429:'요청 제한',
    INVALID_RESPONSE:'응답 형식 오류',SERVER_ERROR:'서버·네트워크 오류',UNVERIFIED:'응답 미확인'};
  return [['quote','현재가'],['stockHistory','종가 이력'],['fundHistory','펀드 이력']]
    .filter(([key])=>Object.hasOwn(labels,evidence[key]))
    .map(([key,label])=>label+' '+labels[evidence[key]]).join(' · ');
}

async function fetchFromGsheet(dateStr, options) {
  const targetUrl = String(GSHEET_API_URL || '').trim();
  // Known owner projection is never a legacy price/financial input route.
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(targetUrl))return null;
  const generation = typeof getGsheetConnectionGeneration === 'function'
    ? getGsheetConnectionGeneration()
    : 0;
  if (!targetUrl) return null;
  if (typeof isGsheetPortfolioWriteReady === 'function'
      && !isGsheetPortfolioWriteReady({ targetUrl, generation })) return null;
  // Read-only quotes must never reuse a writer's getPrices(persist=1) request.
  // Requests with the same date/connection but different persistence contracts
  // are independent, while same-mode requests still share one in-flight call.
  // Exact-day and windowed price requests must never share an in-flight result.
  const historyWindowStart = typeof options?.historyWindowStart === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(options.historyWindowStart)
    && options.historyWindowStart <= dateStr ? options.historyWindowStart : '';
  const requestKey = targetUrl + '|' + generation + '|' + dateStr
    + '|p=' + (options?.persist ? '1' : '0')
    + '|h=' + historyWindowStart + '|startup=' + (options?.startupBudget === true && !options?.persist ? '1' : '0');
  const forceFresh = !!options?.forceFresh;
  // 다른 연결의 in-flight 요청은 재사용하거나 기다리지 않습니다.
  if (forceFresh && _inFlightFetches[requestKey]) {
    const pending = _inFlightFetches[requestKey];
    await pending;
    if (_inFlightFetches[requestKey] === pending) delete _inFlightFetches[requestKey];
  }
  if (_inFlightFetches[requestKey]) return _inFlightFetches[requestKey];
  const promise = _fetchFromGsheetInner(dateStr, { ...(options || {}), targetUrl, generation });
  _inFlightFetches[requestKey] = promise;
  try {
    return await promise;
  } finally {
    if (_inFlightFetches[requestKey] === promise) delete _inFlightFetches[requestKey];
  }
}

async function _fetchFromGsheetInner(dateStr, options) {
  const targetUrl = String(options?.targetUrl || GSHEET_API_URL || '').trim();
  const generation = Number.isInteger(options?.generation)
    ? options.generation
    : (typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : 0);
  if (!targetUrl) return null;
  const localPriceView = !options?.persist && (options?.polling || options?.startupBudget);
  const isCurrentConnection = () => (typeof isGsheetConnectionCurrent !== 'function'
    || isGsheetConnectionCurrent(targetUrl, generation))
    && (!localPriceView || !_needsServerOnlyPriceLookup());
  if (!isCurrentConnection()) return null;
  try {
    const pickLatestPreferManual = (list) => {
      if (!Array.isArray(list) || list.length === 0) return null;
      const byLatest = (a, b) => (a?.savedAt || a?.date || '').localeCompare(b?.savedAt || b?.date || '');
      const manual = list.filter(e => e && e.price > 0 && e.savedAt).sort(byLatest);
      if (manual.length > 0) return manual[manual.length - 1];
      const valid = list.filter(e => e && e.price > 0).sort(byLatest);
      return valid.length > 0 ? valid[valid.length - 1] : null;
    };
    const pickLatestOnOrBefore = (list, targetDate) => {
      if (!Array.isArray(list) || list.length === 0) return null;
      const valid = list
        .filter(e => e && e.price > 0 && (!e.date || e.date <= targetDate))
        .sort((a, b) => {
          const byDate = (a?.date || '').localeCompare(b?.date || '');
          if (byDate !== 0) return byDate;
          return (a?.savedAt || '').localeCompare(b?.savedAt || '');
        });
      return valid.length > 0 ? valid[valid.length - 1] : null;
    };
    // ★ EDITABLE_PRICES 코드 + rawHoldings STOCK_CODE + GSheet 코드목록 합산 (중복 제거)
    const epWithCode = getEPWithCode().filter(_isCurrentPriceTarget);
    const epCodeSet = new Set(epWithCode.map(i => i.code));
    // rawHoldings 기반 보완: EDITABLE_PRICES에 없지만 STOCK_CODE에 등록된 종목
    const holdingExtras = rawHoldings
      .filter(h => !h.fund && h.name && Number(h.qty) > 0)
      .map(h => ({ name: h.name, code: STOCK_CODE[normName(h.name)] || STOCK_CODE[h.name] || '' }))
      .filter(i => i.code && !epCodeSet.has(i.code));
    holdingExtras.forEach(i => epCodeSet.add(i.code));
    // _gsheetCodeList에는 있지만 EDITABLE_PRICES엔 없는 종목 보완
    const extraItems = [
      ...holdingExtras,
      ..._gsheetCodeList.filter(g => g.code && !epCodeSet.has(g.code) && _isCurrentPriceTarget(g))
    ];
    const isToday = dateStr === getDateStr(0);
    const boundedStartup = options?.startupBudget === true && !options?.persist && isToday;
    const startupTargets = boundedStartup ? _startupPriceTargets() : null;
    const epItems = startupTargets ? startupTargets.coded : [...epWithCode, ...extraItems];
    const usdCodes = new Set(epItems.filter(i => String(i.currency || '').toUpperCase() === 'USD').map(i => i.code));
    const usdFxPromise = usdCodes.size
      ? _readPortfolioUsdFx(dateStr, targetUrl, generation, !!options?.forceFresh)
      : null;

    const epNoCode = startupTargets ? startupTargets.uncoded
      : EDITABLE_PRICES.filter(i => !i.code && _isCurrentPriceTarget(i)); // 현재 보유 중인 코드 없는 종목 (펀드·TDF)
    window._gsheetPriceTargetCount = epItems.length + epNoCode.length;
    // Only bounded holiday fallback may select the latest within a date range.
    const historyWindowStart = typeof options?.historyWindowStart === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(options.historyWindowStart)
      && options.historyWindowStart <= dateStr ? options.historyWindowStart : '';

    const codeToName = {};
    epItems.forEach(i => { codeToName[i.code] = i.name; });

    // ── 코드 있는 종목: 오늘이면 getPrices(실시간), 과거면 getPriceHistory
    let codeResults = {};
    let missingCodes = [];
    const priceMeta = {};
    let responseResolvedPriceDate = '';
    let usedStockHistory = false;
    // Narrow budget for the automatic non-writing startup only. Manual sync
    // and price polling retain their existing timeout/retry semantics.
    const readEvidence = boundedStartup ? options?.readEvidence : null;
    const noteRead = (stage,data)=>{if(readEvidence)readEvidence[stage]=_startupReadOutcome(data);};
    const startupHistory = {timeoutMs:12000, retry:0, waitForBody:true, preserveError:true, targetUrl};
    const startupQuote = {timeoutMs:30000, retry:0, waitForBody:true, preserveError:true, targetUrl};
    const closed = new Map();
    if (boundedStartup) {
      const clock = options?.startupClock || new Date();
      for(const item of epItems){
        const state=_startupClosedTarget(item,dateStr,clock);
        if(state)closed.set(item.code,state);
      }
    }

    // 펀드 이력은 주식 현재가/이력과 독립적인 읽기이므로 먼저 시작합니다.
    // 실패는 즉시 처리하여 주식 응답을 기다리는 동안 미처리 rejection을 만들지 않습니다.
    const noCodeHistoryPromise = epNoCode.length > 0
      ? Promise.resolve().then(() => requestGsheetActionJson(
          'getPriceHistory',
          { from: _kstDateOffset(dateStr, -90), to: dateStr, codes: epNoCode.map(i => i.name).join(',') },
          boundedStartup ? startupHistory : { timeoutMs: 15000, retry: 1, targetUrl }
        )).catch(() => null)
      : Promise.resolve(null);

    if (epItems.length > 0) {
      const codes = epItems.map(i => i.code).join(',');
      if (isToday) {
        // Manual/polling keep the existing path. Closed startup targets go
        // straight into the single dated history request, not the live batch.
        const liveItems = boundedStartup ? epItems.filter(item=>!closed.has(item.code)) : epItems;
        missingCodes = epItems.filter(item=>closed.has(item.code)).map(i=>({name:i.name,code:i.code}));
        if (!liveItems.length && readEvidence) readEvidence.quote='CLOSED';
        if (liveItems.length) try {
          window._lastPriceLookup = null;
          window._gsheetResolvedPriceDate = '';
          const roundTripStarted = Date.now();
          const data = await requestGsheetActionJson(
            'getPrices',
            { codes: liveItems.map(i=>i.code).join(','), persist: options?.persist ? '1' : '0' },
            boundedStartup ? startupQuote : { timeoutMs: 90000, retry: 0, targetUrl }
          );
          if (!isCurrentConnection()) return null;
          noteRead('quote',data);
          if (!data || data.status !== 'ok' || !data.prices) {
            throw new Error(data?.message || '실시간 가격 응답 오류');
          }
          // ★ [환율 연동] 응답에 환율 데이터가 있으면 전역 exchangeRates에 저장
          if (data.exchangeRates && typeof data.exchangeRates === 'object') {
            Object.assign(exchangeRates, data.exchangeRates);
          }
          if (data.priceLookup && typeof data.priceLookup === 'object') {
            data.priceLookup.clientRoundTripMs = Date.now() - roundTripStarted;
            window._lastPriceLookup = data.priceLookup;
            console.info('[평가가격 조회 경로]', data.priceLookup);
          }
          const responsePriceDates = data.priceDates && typeof data.priceDates === 'object' ? data.priceDates : {};
          responseResolvedPriceDate = Object.values(responsePriceDates)
            .map(v => String(v || ''))
            .filter(v => /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= dateStr)
            .sort()
            .slice(-1)[0] || '';
          window._gsheetResolvedPriceDate = responseResolvedPriceDate;
          liveItems.forEach(i => {
            const price = _normalizeFetchedPriceCurrency(data.prices[i.code], data.priceCurrencies?.[i.code], i.currency, data.exchangeRates || {});
            const sourceDate = String(responsePriceDates[i.code] || '');
            const normalized = window.MarketDataProvider.normalizeMarketPrice({
              symbol: i.code, marketDate: sourceDate, closePrice: price,
              source: sourceDate === dateStr ? 'GET_PRICES' : 'STORED_CONFIRMED_CLOSE',
              fallback: sourceDate !== dateStr
            });
            if (normalized.status !== 'NEEDS_REVIEW') {
              codeResults[i.code] = normalized.closePrice;  // item currency, including fractional USD
              if (normalized.sourceDate) {
                priceMeta[i.code] = {
                  sourceDate: normalized.sourceDate,
                  isFallback: normalized.fallback
                };
              }
            }
            else missingCodes.push({ name: i.name, code: i.code });
          });
          if (readEvidence && readEvidence.quote==='OK') {
            const hits=liveItems.filter(item=>Object.hasOwn(codeResults,item.code)).length;
            if(hits!==liveItems.length)readEvidence.quote=hits?'PARTIAL':'EMPTY';
          }
        } catch(e) {
          if (readEvidence && !readEvidence.quote) noteRead('quote',null);
          if (!boundedStartup) console.warn('[fetchFromGsheet] getPrices 실패, 가격 이력으로 대체:', e.message);
          missingCodes = epItems.map(i => ({ name: i.name, code: i.code }));
        }
        // ★ 실시간 조회에서 못 받은 종목은 getPriceHistory로 재시도
        if (missingCodes.length > 0) {
          try {
            const missingCodesStr = missingCodes.map(m => m.code).join(',');
            const data2 = await requestGsheetActionJson(
              'getPriceHistory',
              { from: _kstDateOffset(dateStr, -7), to: dateStr, codes: missingCodesStr },
              boundedStartup ? startupHistory : { timeoutMs: 15000, retry: 1, targetUrl }
            );
            if (!isCurrentConnection()) return null;
            noteRead('stockHistory',data2);
            if (data2 && data2.status === 'ok' && data2.prices) {
              const attempted=missingCodes.length;
              missingCodes = missingCodes.filter(m => {
                const list = data2.prices[m.code] || [];
                const session=closed.get(m.code);
                const firstDate=_kstDateOffset(dateStr,-7);
                const datedList = boundedStartup ? (Array.isArray(list) ? list : []).filter(e =>
                  /^\d{4}-\d{2}-\d{2}$/.test(String(e?.date || '')) && e.date >= firstDate
                  && e.date <= (session?.to||dateStr)
                  && (!session || _startupMarketSession(session.market,e.date)==='OPEN')) : list;
                const entry = pickLatestOnOrBefore(datedList, dateStr);
                if (entry && entry.price > 0) {
                  usedStockHistory = true;
                  codeResults[m.code] = usdCodes.has(m.code) ? Number(entry.price) : Math.round(entry.price);
                  priceMeta[m.code] = {
                    savedAt: entry.savedAt || '',
                    sourceDate: entry.date || '',
                    isFallback: !!entry.date && entry.date !== dateStr
                  };
                  return false;
                }
                return true;
              });
              if (readEvidence && missingCodes.length)
                readEvidence.stockHistory=missingCodes.length===attempted?'EMPTY':'PARTIAL';
            }
          } catch(e) { if (readEvidence && !readEvidence.stockHistory) noteRead('stockHistory',null); }
        }
      } else {
        // Exact historical dates preserve manual override precedence. A
        // 5-day holiday window selects the latest dated close per holding.
        const data = await requestGsheetActionJson(
          'getPriceHistory',
          { from: historyWindowStart || dateStr, to: dateStr, codes },
          { timeoutMs: 20000, retry: 1, targetUrl }
        );
        if (!isCurrentConnection()) return null;
        if (data && data.status === 'ok' && data.prices) {
          epItems.forEach(i => {
            const list = data.prices[i.code] || [];
            const dated = historyWindowStart
              ? list.filter(e => /^\d{4}-\d{2}-\d{2}$/.test(String(e?.date || ''))
                && e.date >= historyWindowStart && e.date <= dateStr)
              : list;
            const entry = historyWindowStart
              ? pickLatestOnOrBefore(dated, dateStr) : pickLatestPreferManual(dated);
            if (entry && entry.price > 0) {
              codeResults[i.code] = String(i.currency || '').toUpperCase() === 'USD'
                ? Number(entry.price) : Math.round(entry.price);
              priceMeta[i.code] = historyWindowStart
                ? { savedAt: entry.savedAt || '', sourceDate: entry.date,
                    isFallback: entry.date !== dateStr }
                : usdCodes.has(i.code) ? { savedAt: entry.savedAt || '', sourceDate: entry.date || '' }
                  : (entry.savedAt ? { savedAt: entry.savedAt } : {});
            } else missingCodes.push({ name: i.name, code: i.code });
          });
        }
      }
    }

    // ── 코드 없는 종목: getPriceHistory로 name 키로 조회
    // 기준일 평가금액 정확도 보장:
    //   ① 기준일(dateStr) 값이 있으면 그 값을 최우선 사용
    //   ② 없을 때만 기준일 이전 최근값 fallback (다른 기기 저장값 연동 보완)
    let noCodeResults = {};
    if (epNoCode.length > 0) {
      try {
        const data = await noCodeHistoryPromise;
        if (!isCurrentConnection()) return null;
        noteRead('fundHistory',data);
        if (data && data.status === 'ok' && data.prices) {
          epNoCode.forEach(i => {
            const entries = data.prices[i.name];
            if (!entries || entries.length === 0) return;
            // ① 기준일 정확 일치값 우선
            const exact = entries.filter(e => e && e.date === dateStr && e.price > 0).slice(-1)[0];
            // ② 없으면 기준일 이전 최근값 fallback
            const fallback = entries.filter(e => e && e.date <= dateStr && e.price > 0).slice(-1)[0];
            const picked = exact || fallback;
            if (picked && picked.price > 0) {
              noCodeResults[i.name] = Math.round(picked.price);
              priceMeta[i.name] = {
                savedAt: picked.savedAt || '',
                sourceDate: picked.date || '',
                isFallback: !exact && !!fallback && fallback.date !== dateStr
              };
            }
          });
        }
      } catch(e) { if (readEvidence && !readEvidence.fundHistory) noteRead('fundHistory',null); }
      const hits=Object.keys(noCodeResults).length;
      if (readEvidence && readEvidence.fundHistory==='OK' && hits!==epNoCode.length)
        readEvidence.fundHistory=hits?'PARTIAL':'EMPTY';
    }

    if (!isCurrentConnection()) return null;
    // 같은 종목명 중복 제거 (코드만 다른 항목은 첫 번째만 표시)
    const seenMissingNames = new Set();
    window._gsheetMissingCodes = missingCodes.filter(m => {
      if (!_isCurrentPriceTarget(m)) return false;
      if (seenMissingNames.has(m.name)) return false;
      seenMissingNames.add(m.name);
      return true;
    });
    const results = Object.assign({}, codeResults, noCodeResults);
    // These per-request, non-enumerable fields prevent a concurrent historical
    // fetch from replacing the provenance of this polling/manual result.
    const datedResults = Object.keys(results)
      .map(key => String(priceMeta[key]?.sourceDate || ''))
      .filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= dateStr)
      .sort();
    const resultDate = datedResults[datedResults.length - 1] || responseResolvedPriceDate;
    const usdFx = usdFxPromise ? await usdFxPromise : null;
    if (!isCurrentConnection()) return null;
    const usdValuation = Object.create(null);
    for (const code of usdCodes) {
      const quote = Number(results[code]), quoteDate = String(priceMeta[code]?.sourceDate || '');
      const hasDatedQuote = Number.isFinite(quote) && quote > 0
        && /^\d{4}-\d{2}-\d{2}$/.test(quoteDate) && quoteDate <= dateStr
        && quoteDate >= _kstDateOffset(dateStr,-7);
      // A dated USD quote can support USD-only valuation even without FX.
      usdValuation[code] = hasDatedQuote ? {...usdFx, quote, quoteDate, targetUrl, generation} : null;
    }
    Object.defineProperties(results, {
      __portfolioUsdValuation: {value:usdValuation},
      __gsheetPriceMeta: { value: priceMeta },
      __gsheetResolvedPriceDate: { value: resultDate },
      __gsheetUsedStockHistory: { value: usedStockHistory },
      __gsheetClosedSessionHistoryOnly: {value: !!epItems.length && closed.size===epItems.length}
    });
    window._gsheetPriceMeta = priceMeta;
    return Object.keys(results).length > 0 ? results : null;

  } catch(e) {
    const msg = String(e?.message || '').toLowerCase();
    if (msg.includes('aborted') || msg.includes('abort')) return null;
    console.warn('[fetchFromGsheet]', e.message);
    return null;
  }
}

const PRICE_DIAG_MODE = /(?:\?|&)diag=1(?:&|$)/.test(location.search || '');

function _priceDiagSummary(results) {
  if (!PRICE_DIAG_MODE || !results || typeof results !== 'object') return '';
  const entries = Object.entries(results);
  if (entries.length === 0) return '';
  const changed = [];
  entries.forEach(([key, next]) => {
    const prev = savedPrices[key];
    if (prev > 0 && next > 0 && Math.round(prev) !== Math.round(next)) {
      changed.push({ key, prev: Math.round(prev), next: Math.round(next) });
    }
  });
  if (changed.length === 0) return `<span class="c-muted">🧪 검증 변경 0/${entries.length}</span>`;
  const sample = changed.slice(0, 3).map(i => `${i.key}:${i.prev}→${i.next}`).join(', ');
  return `<span style="color:var(--amber)">🧪 검증 변경 ${changed.length}/${entries.length}${sample ? ' (' + sample + (changed.length > 3 ? ' 외' : '') + ')' : ''}</span>`;
}

// Friendly UI timing in seconds; never replace absent timing with zero.
function _priceLookupDuration(ms) {
  if (ms === null || ms === undefined || ms === '') return '미확인';
  const n = Number(ms);
  return Number.isFinite(n) && n >= 0
    ? (Math.round(n / 100) / 10).toFixed(1) + '초' : '미확인';
}

function _priceLookupSummary() {
  const meta = window._lastPriceLookup;
  if (!meta || typeof meta !== 'object') return '';
  const elapsed = _priceLookupDuration(meta.serverElapsedMs);
  const roundTrip = _priceLookupDuration(meta.clientRoundTripMs);
  const tripMs = meta.clientRoundTripMs === null || meta.clientRoundTripMs === undefined
    ? NaN : Number(meta.clientRoundTripMs);
  // Timing color is a hint about delay, NOT whether prices are correct.
  const latencyTone = Number.isFinite(tripMs) && tripMs >= 30000 ? ' is-slow'
    : Number.isFinite(tripMs) && tripMs >= 10000 ? ' is-elevated' : '';
  const toss = Math.max(0, Number(meta.tossResultCount) || 0);
  const krx = Math.max(0, Number(meta.krxResultCount) || 0);
  const history = Math.max(0, Number(meta.recentHistoryFallbackCount) || 0);
  const tossStatus = String(meta.tossStatus || (toss > 0 ? 'SUCCESS' : 'UNKNOWN'));
  const tossSuffix = tossStatus === 'ERROR' ? ' · 오류' : tossStatus === 'EMPTY' ? ' · 응답 0'
    : tossStatus === 'NOT_RUN' ? ' · 미실행' : '';
  return `<details class="price-lookup-summary" aria-label="조회 상세">
    <summary class="price-lookup-summary-head">
      <strong class="price-lookup-summary-title">조회 상세</strong>
    </summary>
    <div class="price-lookup-expanded">
      <div class="price-lookup-source-chips" aria-label="가격 조회 원천 및 처리시간">
        <button type="button" class="price-status-chip is-action" data-price-detail="providers">NH ${toss}건${tossSuffix}</button>
        <span class="price-status-chip">KRX ${krx}건</span>
        <button type="button" class="price-status-chip is-action" data-price-detail="recent-history">최근이력 ${history}건</button>
        <button type="button" class="price-status-chip is-action" data-price-detail="timings">GAS ${elapsed}</button>
      </div>
      <div class="price-lookup-foot">
        <span class="price-lookup-latency${latencyTone}">왕복 <strong>${roundTrip}</strong></span>
        <span class="price-lookup-muted">GOOGLEFINANCE 미사용</span>
        ${meta.cacheHit ? '<span class="price-lookup-muted">60초 캐시</span>' : ''}
      </div>
      <div id="price-lookup-detail" class="price-lookup-detail" hidden></div>
    </div>
  </details>`;
}

function _priceLookupDetail(kind) {
  // The fixed toolbar toggle changes only the native details open state.
  // No request, recalculation or persistence is performed.
  if (kind === 'toggle-summary') {
    const button = $el('btn-price-lookup-toggle');
    const detail = $el('price-updated-label')?.querySelector?.('details.price-lookup-summary');
    if (!button || button.disabled || !detail) return;
    detail.open = !detail.open;
    button.setAttribute('aria-expanded', String(detail.open));
    return;
  }
  const wrap = document.getElementById('price-lookup-detail');
  const meta = window._lastPriceLookup;
  if (!wrap) return;
  if (kind === 'close') {
    wrap.hidden = true;
    wrap.dataset.open = '';
    wrap.innerHTML = '';
    return;
  }
  if (!meta || typeof meta !== 'object') return;
  if (wrap.dataset.open === kind) {
    wrap.hidden = true;
    wrap.dataset.open = '';
    wrap.innerHTML = '';
    return;
  }
  const close = '<button type="button" class="price-lookup-detail-close" data-price-detail="close" aria-label="상세 닫기">닫기</button>';
  if (kind === 'providers') {
    const tossStatus = String(meta.tossStatus || 'UNKNOWN');
    const tossLabel = tossStatus === 'SUCCESS' ? '정상 응답' : tossStatus === 'EMPTY' ? '요청했으나 유효 가격 0건' : tossStatus === 'ERROR' ? '요청 오류' : tossStatus === 'NOT_RUN' ? '미실행' : '상태 미확인';
    const krxLabel = meta.krxExecuted ? `실행 · ${Math.max(0, Number(meta.krxResultCount) || 0)}건` : '미실행';
    wrap.innerHTML = `<div class="price-lookup-detail-head"><b>현재가 provider 상태</b>${close}</div><ul><li><span>NH</span> · ${_escapeHtml(tossLabel)} · ${Math.max(0, Number(meta.tossResultCount) || 0)}건</li><li><span>KRX</span> · ${_escapeHtml(krxLabel)}</li><li><span>최근 확정 이력 fallback</span> · ${Math.max(0, Number(meta.recentHistoryFallbackCount) || 0)}건</li></ul>`;
  } else if (kind === 'recent-history') {
    const items = Array.isArray(meta.recentHistoryFallbackItems) ? meta.recentHistoryFallbackItems : [];
    const rows = items.length
      ? items.map(item => `<li><b>${_escapeHtml(item.name || item.code || '-')}</b> <span>${_escapeHtml(item.code || '-')}</span> · ${_escapeHtml(item.priceDate || '-')}</li>`).join('')
      : '<li>최근 확정 이력 fallback 종목 없음</li>';
    wrap.innerHTML = `<div class="price-lookup-detail-head"><b>최근 확정 이력 fallback</b>${close}</div><ul>${rows}</ul>`;
  } else if (kind === 'timings') {
    const timings = meta.timings && typeof meta.timings === 'object' ? meta.timings : {};
    const labels = {
      setup: '설정/캐시 준비', codeItems: '종목 master', initialPriceHistory: '초기 가격이력',
      tossToken: 'NH 인증', tossPricesHttp: 'NH 시세 HTTP', krx: 'KRX',
      recentHistory: '최근 확정 이력', snapshot: '가격이력/Snapshot', other: '기타', finalize: '마무리'
    };
    const rows = Object.keys(labels).map(key => `<li><span>${labels[key]}</span><b>${Math.max(0, Math.round(Number(timings[key]) || 0))}ms</b></li>`).join('');
    // Same expandable diagnostics on PC and mobile; no extra always-visible chips.
    const clientSamples = Array.isArray(window.__PF_LOOKUP_TIMES) ? window.__PF_LOOKUP_TIMES : [];
    const latestMs = stage => {
      for (let i = clientSamples.length - 1; i >= 0; i--) {
        if (clientSamples[i]?.stage === stage) return clientSamples[i].ms;
      }
      return null;
    };
    const clientLabels = {
      'load.initial-restore': '초기 거래·보유 복원',
      'load.initial-prices': '초기 자동 가격조회',
      'price.poll-network': '현재가 네트워크/응답',
      'price.poll-render': '현재가 화면 반영',
      'price.poll-total': '현재가 총 소요',
      'load.full-update': '전체 업데이트',
      'load.full-restore': '전체 데이터 복원',
      'load.full-prices': '가격 재조회',
      'load.full-render': '화면 재계산'
    };
    const clientRows = Object.entries(clientLabels).map(([stage, label]) => {
      const ms = latestMs(stage);
      return ms === null ? '' : `<li><span>${label}</span><b>${ms}ms</b></li>`;
    }).join('');
    wrap.innerHTML = `<div class="price-lookup-detail-head"><b>GAS 단계별 처리시간</b>${close}</div><ul>${rows}</ul>`
      + (clientRows ? `<div class="price-lookup-detail-head"><b>이 기기 조회시간</b></div><ul>${clientRows}</ul>` : '');
  } else {
    return;
  }
  wrap.hidden = false;
  wrap.dataset.open = kind;
}

function _priceStatusLayout(primaryHtml, metaHtml, noteHtml, lookupHtml = '', noteTone = 'warn') {
  return `<div class="price-status-content">
    <div class="price-status-primary">${primaryHtml}</div>
    ${metaHtml ? `<div class="price-status-meta">${metaHtml}</div>` : ''}
    ${lookupHtml}
    ${noteHtml ? `<div class="price-status-note${noteTone === 'info' ? ' is-info' : ''}">${noteHtml}</div>` : ''}
  </div>`;
}

function _pricePortfolioSummary() {
  const tradeCount = Array.isArray(rawTrades) ? rawTrades.length : 0;
  // A trade-derived holding row already includes a direct fund (F00001/02).
  // Count fundDirect only for legacy holdings that do NOT contain that fund.
  // This count is UI metadata; it must not change positions or valuation.
  const holdings = Array.isArray(rawHoldings) ? rawHoldings : [];
  const holdingNames = new Set(holdings.map(h => String(h?.name || '').trim()));
  const separateFunds = (fundDirect && typeof fundDirect === 'object')
    ? Object.keys(fundDirect).filter(name => !holdingNames.has(String(name).trim())).length
    : 0;
  const holdingCount = holdings.length + separateFunds;
  const missing = Array.isArray(window._gsheetMissingCodes) ? window._gsheetMissingCodes : [];
  const missingStr = missing.map(item => `${item.code || ''} ${item.name || ''}`.trim()).filter(Boolean).join(', ');
  const missingChip = `<button type="button" data-status-action="gsheet" class="price-status-chip is-action${missing.length ? ' is-missing' : ''}" title="${_escapeHtml(missingStr ? '미조회 종목: ' + missingStr : '미조회 종목 없음')}">미조회 ${missing.length}개</button>`;
  return `<span class="price-status-chips"><span class="price-status-chip">거래 ${tradeCount}건</span><span class="price-status-chip">보유 ${holdingCount}건</span>${missingChip}</span>`;
}

function setStatusLabel(html, type) {
  if (typeof _clearStaleParallelPriceStatus === 'function') _clearStaleParallelPriceStatus();
  // type: 'idle' | 'loading' | 'ok' | 'warn' | 'error'
  const el = $el('price-updated-label');
  if (!el) return;
  const markup = String(html || '');
  const hasDetails = markup.includes('price-status-content');
  const nextClass = `action-status-label sl-${type in {idle:1,loading:1,ok:1,warn:1,error:1} ? type : 'idle'}${hasDetails ? ' has-price-details' : ''}`;
  // Repeated timer/visibility notifications must not unnecessarily replace a
  // live details DOM (or reset the user's open state).
  if (el.className !== nextClass || el.innerHTML !== markup) {
    const priorDetailOpen = hasDetails && el.querySelector?.('details.price-lookup-summary')?.open === true;
    el.className = nextClass;
    el.innerHTML = markup;
    if (priorDetailOpen) {
      const detail = el.querySelector?.('details.price-lookup-summary');
      if (detail) detail.open = true;
    }
  }
  // Keep the command row stable even when no diagnostic metadata is available.
  // Old cached HTML without this button retains the original native summary.
  const button = $el('btn-price-lookup-toggle');
  if (button && button !== el) {
    const detail = el.querySelector?.('details.price-lookup-summary');
    button.disabled = !detail;
    button.setAttribute('aria-expanded', String(detail?.open === true));
  }
}

function _resolvePriceDateLabel(baseLabel, key, responseMeta) {
  const meta = responseMeta && typeof responseMeta === 'object' ? responseMeta
    : ((window._gsheetPriceMeta && typeof window._gsheetPriceMeta === 'object') ? window._gsheetPriceMeta : {});
  const m = meta[key];
  if (!m) return baseLabel;
  // A later save timestamp does not make an older close today's price.
  if (m.isFallback && m.sourceDate) return m.sourceDate.replace(/-/g,'.') + ' 기준일 이전값';
  if (m.savedAt) return m.savedAt.replace(/-/g,'.').slice(0,16) + ' 입력';
  if (m.sourceDate) return m.sourceDate.replace(/-/g,'.') + ' 조회값';
  return baseLabel;
}

// The requested picker date is not evidence of a displayed price.
function _renderUnavailablePriceBadge() {
  const badge = $el('dateBadge');
  if (!badge) return;
  const input = String(lastUpdated || '');
  const parsed = input.match(/^(\d{4})[-.](\d{2})[-.](\d{2})$/);
  const iso = parsed ? parsed.slice(1).join('-') : '';
  const stamp = Date.parse(iso + 'T00:00:00Z');
  const normalized = Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10) === iso
    && iso <= getDateStr(0) ? iso.replace(/-/g,'.') : '';
  const keys = Object.keys(savedPrices || {}).filter(key =>
    Number.isFinite(Number(savedPrices[key])) && Number(savedPrices[key]) > 0);
  // In-memory old prices may include intraday, fallback or manual prices.
  // Only display "종가" if the priced entries themselves support the label.
  const knownClose = keys.length > 0 && keys.every(key => savedPriceDates?.[key] === normalized + ' 종가');
  badge.className = 'date-badge date-badge-fallback';
  badge.style.display = 'inline-block';
  badge.textContent = normalized && keys.length
    ? normalized + (knownClose ? ' 기존 종가' : ' 기존 가격') : '가격 확인 불가';
}

let _fullPortfolioUpdateInProgress = false;

// The update card reports the authenticated managed-writer status only.
// A same-origin bulletin can announce preparation even before the GAS status
// route is deployed. It never represents a lock, authorizes a save, or claims resume.
let _snapshotPreparationNotice = { checkedAt:0, until:0 };
function _snapshotPreparationUntil(payload, now) {
  const max = 3 * 60 * 60 * 1000;
  if (payload?.version !== 1 || payload.kind !== 'snapshot-preparation'
      || !Number.isSafeInteger(payload.start) || !Number.isSafeInteger(payload.end)
      || payload.end <= now || payload.start > now || payload.end <= payload.start
      || payload.end - payload.start > max) return 0;
  return payload.end;
}
async function _readSnapshotPreparationNotice() {
  const now = Date.now(), prior = _snapshotPreparationNotice;
  if (now - prior.checkedAt < 30000) return prior.until > now;
  let until = 0;
  try {
    const url = new URL('./snapshot-maintenance-window.json', location.href);
    if (url.origin !== location.origin) return false;
    const response = await fetch(url.href,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(2000)});
    if (response.ok) until = _snapshotPreparationUntil(await response.json(),Date.now());
  } catch (_) { /* do not infer a write lock from a failed bulletin */ }
  _snapshotPreparationNotice = { checkedAt:now, until };
  return until > Date.now();
}
let _portfolioMaintenanceStatus = null;
let _portfolioPreparationScreen = null;
function _renderPortfolioMaintenanceStatus(view, phase) {
  const message = {
    paused:'포트폴리오 점검 중 · 저장과 전체 동기화를 잠시 멈췄습니다. 재개 안내 전에는 Google 시트도 직접 수정하지 마세요.',
    preparing:'스냅샷 점검 준비 중입니다. 저장이 실제로 중지된 상태는 아직 확인되지 않았습니다.',
    checking:'점검 재개 여부를 확인하지 못했습니다. 확인될 때까지 저장과 시트 직접 수정을 잠시 기다려 주세요.',
    resumed:'포트폴리오 저장과 전체 동기화가 재개됐습니다.'
  }[phase] || '';
  if (view.textContent !== message) view.textContent = message;
  view.hidden = !message;
  view.classList.toggle('sl-ok', phase === 'resumed');
  view.classList.toggle('sl-warn', phase !== 'resumed');
}
async function _readPortfolioMaintenanceStatus() {
  const view = $el('portfolio-maintenance-status');
  if (!view || typeof requestGsheetFormJson !== 'function' || typeof getGsheetAccessToken !== 'function'
      || typeof getGsheetConnectionGeneration !== 'function'
      || typeof isGsheetConnectionCurrent !== 'function') return false;
  const target = typeof GSHEET_API_URL === 'string' ? GSHEET_API_URL : '';
  const generation = getGsheetConnectionGeneration();
  if (!target || !getGsheetAccessToken()) {
    clearTimeout(_portfolioMaintenanceStatus?.timer);
    _portfolioMaintenanceStatus = null;
    if (_portfolioPreparationScreen?.timer) clearTimeout(_portfolioPreparationScreen.timer);
    // The same-origin preparation notice contains no account data or write permission.
    const screen = _portfolioPreparationScreen = {};
    const preparing = await _readSnapshotPreparationNotice();
    if (_portfolioPreparationScreen !== screen
        || getGsheetConnectionGeneration() !== generation
        || ((typeof GSHEET_API_URL === 'string' && GSHEET_API_URL) && getGsheetAccessToken())) return false;
    _renderPortfolioMaintenanceStatus(view, preparing ? 'preparing' : '');
    if (preparing) screen.timer = setTimeout(() => {
      if (_portfolioPreparationScreen === screen) _renderPortfolioMaintenanceStatus(view, '');
    }, Math.max(1, _snapshotPreparationNotice.until - Date.now()));
    return false;
  }
  if (_portfolioPreparationScreen?.timer) clearTimeout(_portfolioPreparationScreen.timer);
  _portfolioPreparationScreen = null;
  let state = _portfolioMaintenanceStatus;
  if (!state || state.target !== target || state.generation !== generation) {
    clearTimeout(state?.timer);
    state = _portfolioMaintenanceStatus = {target,generation,checkedAt:null,paused:false,pending:null,timer:null};
    _renderPortfolioMaintenanceStatus(view, '');
  }
  if (state.pending) return state.pending;
  if (state.checkedAt !== null && Date.now() - state.checkedAt < 30000) return state.paused;
  const current = () => _portfolioMaintenanceStatus === state && isGsheetConnectionCurrent(target,generation);
  const pending = Promise.resolve().then(() => requestGsheetFormJson('getWriterGateStatus', {}, {
    targetUrl:target,timeoutMs:3500,retry:0,waitForBody:true
  })).catch(() => null).then(async payload => {
    if (!current()) return true; // a stale response must not start a save on a changed connection
    state.checkedAt = Date.now();
    const mode = payload?.status === 'ok' ? payload.writerGate?.mode : null;
    if (mode === 'DRAINING') {
      state.paused = true;
      state.resumed = false;
      _renderPortfolioMaintenanceStatus(view, 'paused');
    } else if (mode === 'OPEN' && state.paused) {
      state.paused = false;
      state.resumed = true;
      _renderPortfolioMaintenanceStatus(view, 'resumed');
    } else if (state.paused) {
      _renderPortfolioMaintenanceStatus(view, 'checking');
    } else {
      // OPEN permits normal saves, but does not erase a future maintenance notice.
      state.preparing = await _readSnapshotPreparationNotice();
      if (!current()) return true;
      _renderPortfolioMaintenanceStatus(view,state.preparing && !state.resumed ? 'preparing' : '');
    }
    clearTimeout(state.timer);
    // Look for the next maintenance window even when the screen stays open.
    // Do not poll a disconnected, hidden, or legacy endpoint that never answered.
    state.supported = state.supported || mode === 'OPEN' || mode === 'DRAINING';
    state.timer = (state.supported || state.preparing) && typeof document !== 'undefined' && !document.hidden
      ? setTimeout(() => { if (current() && !document.hidden) void _readPortfolioMaintenanceStatus(); }, state.paused ? 31000 : 61000) : null;
    return state.paused;
  }).finally(() => { if (state.pending === pending) state.pending = null; });
  state.pending = pending;
  return pending;
}

async function quickFetchByDate() {
  // A price-only request must finish before an authoritative GAS restore starts.
  if (_fullPortfolioUpdateInProgress || _manualPriceRefreshInFlight) return;
  const dateInput = $el('quickDateInput');
  const btn = $el('quickFetchBtn');
  _resetParallelPriceStatus();

  if (!dateInput.value) dateInput.value = getDateStr(0);
  const targetDate = dateInput.value;
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim())){
    if(targetDate!==getDateStr(0)){
      // The current v1 copy contains verified daily totals, not historical
      // position rows. Never fall back to legacy data or show latest rows
      // as the selected day's holdings. Preserve the latest confirmed table.
      dateInput.value=getDateStr(0);
      const ok=typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734({manual:true});
      const row=ok&&typeof _operatingHistory734==='function'?(_operatingHistory734(targetDate)||[]).find(r=>r.date===targetDate):null;
      const safeDate=/^\d{4}-\d{2}-\d{2}$/.test(targetDate)?targetDate:'선택일';
      if(row&&[row.evalAmt,row.costAmt,row.pnl].every(Number.isFinite))setStatusLabel(safeDate+' 저장 평가 '+row.evalAmt.toLocaleString('ko-KR')+'원 · 손익 '+row.pnl.toLocaleString('ko-KR')+'원 · 종목 목록은 최신 확정 기준','info');
      else setStatusLabel('⚠️ '+safeDate+' 저장 평가 없음 또는 조회 불가 · 기존 확정 평가 유지','warn');
      return;
    }
    const ok=typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734({manual:true});
    if(!ok)setStatusLabel('⚠️ 저장 평가 조회 불가 · 기존 금융 경로를 실행하지 않습니다.','warn');
    return;
  }
  if(targetDate===getDateStr(0)&&typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734({manual:true}))return;

  const fullUpdateStartedAt = Date.now();
  let fullUpdateSucceeded = false;
  let verifiedPriceBadge = false;
  // One user click = one timing record, unlike independent stage samples.
  // In-memory only: no account/position/price/URL/date in the record.
  const fullUpdateTiming = {restoreMs:null,pricesMs:null,renderMs:null};
  _fullPortfolioUpdateInProgress = true;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  // 고정 너비 버튼 안에서 날짜·상태 영역과 겹치지 않도록 로딩 문구를 짧게 유지합니다.
  btn.querySelector('span').textContent = '로딩';
  setStatusLabel('⏳ ' + targetDate + ' 종가 조회 중...', 'loading');

  if (!GSHEET_API_URL) {
    _renderUnavailablePriceBadge();
    setStatusLabel('❌ 구글시트 미연동 · <button data-status-action="gsheet" class="btn-link">🔗 연동 →</button>', 'error');
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.querySelector('span').textContent = '전체 동기화';
    _fullPortfolioUpdateInProgress = false;
    return;
  }

  try {
    if (await _readPortfolioMaintenanceStatus()) {
      setStatusLabel('점검 중이거나 연결이 변경돼 동기화를 시작하지 않았습니다.', 'warn');
      return false;
    }
    // 상단 업데이트 버튼은 현재가뿐 아니라 GAS에 저장된 설정·거래·보유·배당·부동산도
    // 다시 읽어야 합니다. 초기 부트스트랩이 일시적으로 실패했더라도 사용자가 이 버튼으로
    // 전체 데이터를 재복원할 수 있도록 가격 조회보다 먼저 통합 로드를 재시도합니다.
    let restoreWarning = '';
    // loadSettings owns the dirty/pending journals: it restores and verifies
    // local edits against the pinned server master before any authoritative
    // pull. Skipping it while pending strands an empty page forever.
    setStatusLabel('⏳ 로컬 자료 보존·GAS 데이터 복원 중...', 'loading');
    const restoreStartedAt = Date.now();
    const settingsLoaded = typeof loadSettings === 'function'
      ? await loadSettings(
          message => setStatusLabel('⏳ ' + message, 'loading'),
          { forcePortfolioRestore: true }
        )
      : false;
    fullUpdateTiming.restoreMs = Date.now() - restoreStartedAt;
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('load.full-restore', fullUpdateTiming.restoreMs,
        settingsLoaded ? 'ok' : 'error');
    if (!settingsLoaded) {
      const detail = typeof getGsheetSettingsLoadFailure === 'function'
        ? getGsheetSettingsLoadFailure() : '';
      const safeDetail = detail ? ' · ' + String(detail).replace(/[&<>"']/g, char => ({
        '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
      })[char]) : '';
      const receiptUnconfirmed = /SYNC_RECEIPT_|LEGACY_SAVE_UNCONFIRMED/.test(String(detail));
      const receiptHint = String(detail).includes('LEGACY_SAVE_UNCONFIRMED')
        ? '이전 버전의 전송 결과를 확인할 수 없습니다'
        : String(detail).includes('SYNC_RECEIPT_BUSY') ? '서버에서 저장 작업이 진행 중입니다'
        : String(detail).includes('SYNC_RECEIPT_PARTIAL') ? '저장 후 재계산 완료를 확인하지 못했습니다'
        : String(detail).includes('SYNC_RECEIPT_CHANGED') ? '서버 자료가 이전 저장 내용과 달라졌습니다'
        : '서버 저장 완료 기록을 확인할 수 없습니다';
      const timeoutStage = String(detail).includes('HOLDINGS_SAVE_TIMEOUT') ? '보유 자료'
        : String(detail).includes('TRADES_SAVE_TIMEOUT') ? '거래 자료' : '';
      setStatusLabel(receiptUnconfirmed
        ? '⚠️ ' + receiptHint + ' · 재전송 보류 · 이 기기의 미전송 자료 보존'
        : timeoutStage
        ? '⚠️ ' + timeoutStage + ' 저장 응답 시간 초과 · 서버 반영 여부 미확인 · 이 기기의 미전송 자료 보존 · 반복 재시도 전 서버 저장 상태 확인 필요'
        : '❌ 거래·보유 자료 복원 실패 · 로컬 미전송 자료 보존' + safeDetail
          + ' · 연결 상태를 확인해 주세요', 'error');
      try { refreshAll(); } catch(e) {}
      return;
    }
    // Delay the expensive full view repaint until the price request completes.
    // Restore has already reconciled the ledger; avoid rendering it twice.
    if ((Array.isArray(rawTrades) ? rawTrades.length : 0) === 0
        && (Array.isArray(rawHoldings) ? rawHoldings.length : 0) === 0
        && (!fundDirect || Object.keys(fundDirect).length === 0)) {
      setStatusLabel('⚠️ 연결된 GAS에 거래·보유 자료가 없습니다 · 구글시트 연결을 확인해주세요', 'error');
      try { refreshAll(); } catch(e) {}
      return;
    }

    setStatusLabel('⏳ ' + targetDate + ' 종가 조회 중...' + (settingsLoaded ? ' · GAS 데이터 확인 완료' : ''), 'loading');
    // 버튼 클릭은 자동 조회 중 생성된 결과를 재사용하지 않고 GAS 최종값을 새로 확인합니다.
    const priceStartedAt = Date.now();
    let results = await fetchFromGsheet(targetDate, { forceFresh: true, persist: true });
    let usedDate = targetDate;
    if (targetDate === getDateStr(0)) {
      const resolvedDate = results?.__gsheetResolvedPriceDate ?? window._gsheetResolvedPriceDate;
      if (resolvedDate && resolvedDate < targetDate) usedDate = resolvedDate;
    }

    // Holiday fallback: one bounded historical request, not five
    // sequential GAS round trips.
    if ((!results || Object.keys(results).length === 0) && targetDate === getDateStr(0)) {
      results = await fetchFromGsheet(getDateStr(1), { historyWindowStart: getDateStr(5) });
      usedDate = results?.__gsheetResolvedPriceDate || getDateStr(1);
    }

    fullUpdateTiming.pricesMs = Date.now() - priceStartedAt;
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('load.full-prices', fullUpdateTiming.pricesMs,
        results && Object.keys(results).length ? 'ok' : 'error');
    if (results && Object.keys(results).length > 0) {
      const isToday = (usedDate === getDateStr(0));
      const isFallback = (usedDate !== targetDate);
      const label = isToday ? '실시간' : usedDate.replace(/-/g, '.') + ' 종가';
      _applyPortfolioUsdValuationQuotes(results);
      Object.entries(results).forEach(([key, price]) => {
        savedPrices[key]     = price;
        savedPriceDates[key] = _resolvePriceDateLabel(label, key, results?.__gsheetPriceMeta);
      });
      lastUpdated = usedDate.replace(/-/g, '.');
      updateDateBadge(lastUpdated, isToday);
      verifiedPriceBadge = true;
      savePriceCache();
      const cnt   = Object.keys(results).length;
      const total = _currentPriceTargetCount();
      const dayLabel = isToday ? '실시간' : usedDate.replace(/-/g,'.') + ' 종가';
      const primary = `✅ 업데이트 완료 <span class="price-status-divider">·</span> <span class="c-gold">${dayLabel}</span> <span class="price-status-count">${cnt}/${total}개</span>`;
      const meta = _pricePortfolioSummary() + restoreWarning + _priceDiagSummary(results);
      const lookupMsg = _priceLookupSummary();
      let note = '';
      if (isFallback) {
        note = `↩ 요청일 ${targetDate.replace(/-/g,'.')} 데이터 없음 · ${usedDate.replace(/-/g,'.')} 사용`;
      }
      setStatusLabel(_priceStatusLayout(primary, meta, note, lookupMsg), 'ok');
      const renderStartedAt = Date.now();
      refreshAll();
      fullUpdateTiming.renderMs = Date.now() - renderStartedAt;
      if (typeof _recordLookupPerf === 'function')
        _recordLookupPerf('load.full-render', fullUpdateTiming.renderMs);
      fullUpdateSucceeded = true;
    } else {
      setStatusLabel('❌ 자료 복원 완료 · ' + targetDate + ' 가격 조회 결과 없음 · 보유종목 코드와 가격 원천을 확인해주세요' + restoreWarning, 'error');
      try { refreshAll(); } catch(e) {}
    }
  } catch(e) {
    setStatusLabel('❌ 조회 실패: ' + e.message, 'error');
    // A successfully restored ledger must remain visible if price refresh fails.
    try { refreshAll(); } catch(ignore) {}
  } finally {
    if (!verifiedPriceBadge) _renderUnavailablePriceBadge();
    _fullPortfolioUpdateInProgress = false;
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.querySelector('span').textContent = '전체 동기화';
    const totalMs = Date.now() - fullUpdateStartedAt;
    // A failed restore/prices/render is recorded as failed, with absent
    // substage durations left null (NEVER 0ms success). Financial events
    // and unverified requests are not logged or retransmitted.
    if (typeof window !== 'undefined' && Number.isFinite(totalMs)) {
      const completed = Array.isArray(window.__PF_FULL_UPDATE_RUNS)
        ? window.__PF_FULL_UPDATE_RUNS : (window.__PF_FULL_UPDATE_RUNS = []);
      completed.push({
        result: fullUpdateSucceeded ? 'ok' : 'error',
        totalMs: Math.max(0, Math.round(totalMs)),
        restoreMs: fullUpdateTiming.restoreMs === null ? null : Math.max(0, Math.round(fullUpdateTiming.restoreMs)),
        pricesMs: fullUpdateTiming.pricesMs === null ? null : Math.max(0, Math.round(fullUpdateTiming.pricesMs)),
        renderMs: fullUpdateTiming.renderMs === null ? null : Math.max(0, Math.round(fullUpdateTiming.renderMs))
      });
      if (completed.length > 12) completed.splice(0, completed.length - 12);
    }
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('load.full-update', totalMs,
        fullUpdateSucceeded ? 'ok' : 'error');
  }
}

// ★ [버그수정] new Date() 로컬 타임존 의존 → _kstNow() / _kstDateOffset() 으로 교체
//   시스템 타임존이 KST가 아닌 환경(해외, VPN 등)에서 날짜가 하루 밀리는 문제 방지
//   daysAgo=0: 오늘(KST), 1: 어제(KST), ...
function getDateStr(daysAgo) {
  const base = _kstTodayStr();
  if (!daysAgo) return base;
  return _kstDateOffset(base, -(daysAgo || 0));
}


// ★ [개선] GAS 버전 불일치 감지 — getSettings 응답의 gasVersion과 비교
//   GAS 재배포 없이 프론트만 업데이트됐을 때 경고 토스트 표시
const EXPECTED_GAS_VERSION = '9.285';
// The checked-in GAS source stays pinned at the staged 9.285 baseline.
// Production 9.318 was independently verified and uses the same bootstrap
// response contract. The pinned 9.320 and 9.321 candidates preserve it.
// An exact compatibility entry is not an approval to publish that build.
// An explicitly approved live version must not trigger a spurious redeploy
// warning. Unknown future versions still warn (no broad numeric >= match).
const COMPATIBLE_GAS_VERSIONS = Object.freeze(['9.281', '9.282', '9.283', '9.284', EXPECTED_GAS_VERSION, '9.286', '9.287', '9.294', '9.295', '9.296', '9.297', '9.298', '9.300', '9.301', '9.302', '9.303', '9.304','9.305','9.306','9.307','9.308','9.309','9.310','9.318','9.319','9.320','9.321']);


// Do not let a late startup check replace the verified manual stored-price result.
async function autoLoadPrices() {
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim())){
    if(_fullPortfolioUpdateInProgress||_manualPriceRefreshInFlight)return 'SKIPPED';
    if(typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734())return 'CONFIRMED_STORED_DISPLAY';
    setStatusLabel('⚠️ 저장 평가 조회 불가 · 기존 금융 경로를 실행하지 않습니다.','warn');return 'FAILED';
  }
  if(typeof _refreshOperatingDisplay734==='function'&&!_fullPortfolioUpdateInProgress&&!_manualPriceRefreshInFlight&&await _refreshOperatingDisplay734())return 'CONFIRMED_STORED_DISPLAY';
  // The startup read has lower priority than an explicit user refresh.
  // Never launch a competing read while a full restore or price-only request
  // already owns the viewport. This avoids p=0/p=1 overlapping GAS calls.
  if (_fullPortfolioUpdateInProgress || _manualPriceRefreshInFlight) return 'SKIPPED';
  const dateStr = getDateStr(0);
  const badge = $el('dateBadge');
  const selectedDate = $el('quickDateInput');
  if (selectedDate?.value && selectedDate.value !== dateStr) return 'SKIPPED';
  const targetUrl = String(GSHEET_API_URL || '').trim();
  const generation = typeof getGsheetConnectionGeneration === 'function'
    ? getGsheetConnectionGeneration() : null;
  const restoreEpoch = typeof _gsSettingsLoadEpoch !== 'undefined'
    ? _gsSettingsLoadEpoch : null;
  const stillCurrent = () =>
    !_fullPortfolioUpdateInProgress && !_manualPriceRefreshInFlight
    && !_needsServerOnlyPriceLookup()
    && getDateStr(0) === dateStr
    && (!selectedDate?.value || selectedDate.value === dateStr)
    && String(GSHEET_API_URL || '').trim() === targetUrl
    && (restoreEpoch === null || _gsSettingsLoadEpoch === restoreEpoch)
    && (generation === null || typeof isGsheetConnectionCurrent !== 'function'
      || isGsheetConnectionCurrent(targetUrl, generation));

  // ── 중요: GSHEET 연동 시에는 항상 원격 재조회 ──
  // 과거에는 "오늘 캐시가 있으면 스킵" 최적화가 있었지만,
  // 같은 날짜 내 다른 기기/GAS 수동저장 최신값을 놓쳐 평가금액 불일치가 발생할 수 있어 제거.
  const cachedDate = lastUpdated;
  const cached = _startupCacheCoverage(_startupPriceTargets(),savedPrices || {});
  const cacheCount = cached.cached;
  const readEvidence = {};
  const failDetail=()=>{
    const detail=_startupReadLabel(readEvidence);
    return detail ? ' · '+detail : '';
  };
  const cachedIso = String(cachedDate || '').replace(/\./g, '-');
  const cachedMs = Date.parse(cachedIso + 'T00:00:00Z');
  const datedCache = cacheCount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(cachedIso)
    && Number.isFinite(cachedMs) && new Date(cachedMs).toISOString().slice(0,10) === cachedIso && cachedIso <= dateStr;

  if (!GSHEET_API_URL) {
    _renderUnavailablePriceBadge();
    if (cacheCount > 0) {
      setStatusLabel(`📦 캐시 종가 사용 중 · ${cacheCount}/${cached.total}개 · <button data-status-action="gsheet" class="btn-link-blue">⚙️ 재동기화 설정 →</button>`, 'warn');
    } else {
      setStatusLabel('💡 재동기화 설정 시 자동 종가 조회 · <button data-status-action="gsheet" class="btn-link-blue">⚙️ 설정하기 →</button>', 'idle');
    }
    refreshAll();
    return 'SKIPPED';
  }

  // A failed bootstrap is a Settings/connection failure, not evidence of
  // missing stock codes or missing close prices. Startup never calls the
  // separate, user-initiated server-only lookup.
  if (_needsServerOnlyPriceLookup()) {
    const manual = autoLoadPrices.confirmedManualStoredPriceView;
    if (manual?.date === dateStr && manual.generation === generation
        && manual.epoch === restoreEpoch && manual.target === targetUrl
        && manual.input === selectedDate) return 'SKIPPED';
    const reason = typeof getGsheetSettingsLoadFailure === 'function'
      ? getGsheetSettingsLoadFailure() : '';
    const safeReason = String(reason || '전체 거래·보유 복원 완료 확인 필요')
      .replace(/[&<>"']/g, ch => ({
        '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
      })[ch]);
    _renderUnavailablePriceBadge();
    setStatusLabel('⚠️ GAS 전체 복원 미완료 · ' + safeReason
      + ' · 현재가만 조회에서 서버 저장값 확인 가능 · 원본 보존 · <button type="button" data-status-action="gsheet" class="btn-link-blue">외부연동 진단 확인 →</button>', 'warn');
    // Local cached valuation may still be displayed, but never marked live.
    if (cacheCount > 0) refreshAll();
    return 'SKIPPED';
  }

  // Reuse the restored ledger and previously stored prices for this display
  // only. Do not save or certify the stored prices as a fresh quote.
  if (!stillCurrent()) return 'SKIPPED';
  let previewRendered = false;
  if (datedCache) {
    _renderUnavailablePriceBadge();
    setStatusLabel('최근 저장 가격 표시 · 최신 가격 확인 중', 'info');
    try {
      if (typeof currentView !== 'undefined' && currentView === 'gsheet') {
        recomputeRows();
        if (typeof invalidateViewCache === 'function') invalidateViewCache();
        renderSummary();
      } else {
        refreshAll({ preserveTabBar: true });
      }
      previewRendered = true;
    } catch (_) { /* a preview failure never blocks the authenticated refresh */ }
  } else if (badge) {
    badge.textContent = '⏳ 종가 조회 중...';
    badge.style.display = 'inline-block';
    badge.className = 'date-badge date-badge-loading';
  }
  if (!datedCache) setStatusLabel('⏳ NH·KRX 평가가격 조회 중...', 'loading');

  try {
    let results = null;
    let usedDateStr = dateStr;
    // A single inner history fallback is enough. Never start a second
    // five-day request from the automatic first screen.

    // 오늘 조회
    results = await fetchFromGsheet(dateStr, { startupBudget: true, readEvidence });
    // A manual restore may have completed while this lower-priority read was
    // in flight; never reapply its earlier quote or start a history fallback.
    if (!stillCurrent()) return 'SKIPPED';
    const resolvedDate = results?.__gsheetResolvedPriceDate ?? window._gsheetResolvedPriceDate;
    if (resolvedDate && resolvedDate < dateStr) {
      usedDateStr = resolvedDate;
    }

    if (results && Object.keys(results).length > 0) {
      const isToday = usedDateStr === dateStr && !results.__gsheetClosedSessionHistoryOnly;
      const isFallback = usedDateStr !== dateStr;
      const dateLabel = isToday ? '실시간' : usedDateStr.replace(/-/g,'.') + ' 종가';
      _applyPortfolioUsdValuationQuotes(results);
      Object.entries(results).forEach(([key, price]) => {
        savedPrices[key]     = price;
        savedPriceDates[key] = _resolvePriceDateLabel(dateLabel, key, results?.__gsheetPriceMeta);
      });
      lastUpdated = usedDateStr.replace(/-/g,'.');
      updateDateBadge(lastUpdated, isToday);
      savePriceCache();
      const cnt      = Object.keys(results).length;
      const total    = _currentPriceTargetCount();
      const dayLabel = isToday ? '실시간' : usedDateStr.replace(/-/g,'.') + ' 종가';
      const portfolioMsg = _pricePortfolioSummary();
      const diagMsg = _priceDiagSummary(results);
      const lookupMsg = _priceLookupSummary();
      const usedHistory = results.__gsheetUsedStockHistory === true || isFallback;
      const caption = usedHistory ? '최근 가격이력 반영' : '가격 조회 완료';
      const primary = `✅ ${caption} <span class="price-status-divider">·</span> <span class="c-gold">${dayLabel}</span> <span class="price-status-count">${cnt}/${total}개</span>`;
      const fallbackNote = isFallback ? `↩ ${usedDateStr.replace(/-/g,'.')} 기준 · ${results.__gsheetClosedSessionHistoryOnly?'휴장일 종가 조회':'이전 종가 사용'}` : '';
      const note = [fallbackNote,_startupReadLabel(readEvidence)].filter(Boolean).join(' · ');
      setStatusLabel(_priceStatusLayout(primary, portfolioMsg + diagMsg, note, lookupMsg), 'ok');
      refreshAll({ preserveTabBar: true });
      return usedHistory ? 'HISTORY' : 'CURRENT';
    } else {
      // ── GSheet 실패 → 캐시 가격으로 대체 ──
      _renderUnavailablePriceBadge();
      if (cacheCount > 0) {
        setStatusLabel(`⚠️ 조회 실패 · 캐시 종가 사용 중 <span class="c-muted">(${datedCache?cachedIso:'기준일 미확인'})</span> · ${cacheCount}/${cached.total}개${failDetail()}`, 'warn');
        if (!previewRendered) refreshAll();
      } else {
        setStatusLabel('❌ 종가 조회 실패 · 사용할 저장 종가 없음' + failDetail(), 'error');
      }
    }
  } catch(e) {
    if (!stillCurrent()) return 'SKIPPED';
    _renderUnavailablePriceBadge();
    if (cacheCount > 0) {
      setStatusLabel(`⚠️ 조회 오류 · 캐시 종가 사용 중 <span class="c-muted">(${datedCache?cachedIso:'기준일 미확인'})</span> · ${cacheCount}/${cached.total}개${failDetail()}`, 'warn');
      if (!previewRendered) refreshAll();
    } else {
      setStatusLabel('❌ 가격 조회 오류' + failDetail(), 'error');
    }
  }
  return cacheCount > 0 ? 'CACHED_ONLY' : 'FAILED';
}

// 현재가 polling은 화면 표시용으로만 사용합니다. GAS의 persist=0을 명시해
// 가격이력·Snapshot을 매 주기 저장하지 않으며, 탭이 숨겨지면 요청 자체를 중단합니다.
let _pricePollingTimer = null;
let _pricePollingVisibilityBound = false;

async function pollCurrentPrices() {
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim())){
    if(document.hidden||_fullPortfolioUpdateInProgress)return false;
    return typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734();
  }
  if(!document.hidden&&!_fullPortfolioUpdateInProgress&&typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734())return true;
  if (document.hidden || !GSHEET_API_URL || _fullPortfolioUpdateInProgress) return false;
  if (_needsServerOnlyPriceLookup()) return false;
  // Coalesce only calls from the same connection, restore epoch and KST date.
  // A slow/stale old GAS connection must never block a newly restored one.
  const requestDate = getDateStr(0);
  const settingsLoadEpoch = typeof _gsSettingsLoadEpoch !== 'undefined'
    ? _gsSettingsLoadEpoch : null;
  const dateInput = typeof $el === 'function' ? $el('quickDateInput') : null;
  if (dateInput?.value && dateInput.value !== requestDate) return false;
  const targetUrl = String(GSHEET_API_URL || '').trim();
  const generation = typeof getGsheetConnectionGeneration === 'function'
    ? getGsheetConnectionGeneration() : 0;
  const active = window.__pfPricePollingInFlight;
  if (active && active.date === requestDate && active.targetUrl === targetUrl
      && active.generation === generation && active.settingsLoadEpoch === settingsLoadEpoch) {
    return active.run;
  }
  const pollStartedAt = Date.now();
  const run = (async () => {
  try {
    // getPrices may update exchangeRates while it is fetching quotes.
    // Equal stock prices with a different FX rate still require valuation.
    const fxBefore = typeof exchangeRates === 'undefined' ? ''
      : JSON.stringify(exchangeRates);
    const priceRequestStartedAt = Date.now();
    const results = await fetchFromGsheet(requestDate, { persist: false, polling: true });
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('price.poll-network', Date.now() - priceRequestStartedAt, results ? 'ok' : 'error');
    // Never apply an in-flight request to a different workbook or hidden tab.
    if (document.hidden || _fullPortfolioUpdateInProgress
        || _needsServerOnlyPriceLookup()
        || (settingsLoadEpoch !== null && _gsSettingsLoadEpoch !== settingsLoadEpoch)
        || getDateStr(0) !== requestDate
        || (dateInput?.value && dateInput.value !== requestDate)
        || String(GSHEET_API_URL || '').trim() !== targetUrl
        || (typeof isGsheetConnectionCurrent === 'function'
          && !isGsheetConnectionCurrent(targetUrl, generation))) return false;
    if (!results || Object.keys(results).length === 0) return false;
    const entries = Object.entries(results).filter(([, price]) => Number(price) > 0);
    if (!entries.length) return false;
    const meta = results.__gsheetPriceMeta
      || ((window._gsheetPriceMeta && typeof window._gsheetPriceMeta === 'object')
        ? window._gsheetPriceMeta : {});
    const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))
      && date <= requestDate;
    const dated = entries.map(([key]) => String(meta[key]?.sourceDate || ''))
      .filter(validDate).sort();
    const responseDate = String(results.__gsheetResolvedPriceDate
      ?? window._gsheetResolvedPriceDate ?? '');
    const latestSourceDate = dated.length ? dated[dated.length - 1]
      : (validDate(responseDate) ? responseDate : '');
    const allDated = dated.length === entries.length;
    const isToday = allDated && latestSourceDate === requestDate;
    const baseLabel = latestSourceDate
      ? (isToday ? '실시간' : latestSourceDate.replace(/-/g, '.') + ' 종가')
      : '기준일 미확인';
    const nextLabels = entries.map(([key]) => validDate(meta[key]?.sourceDate)
      ? _resolvePriceDateLabel(baseLabel, key, meta)
      : '기준일 미확인');
    // Reusing equal quotes does not justify recalculating 39 holdings and
    // rebuilding desktop/mobile tables, charts and Settings state every 60s.
    // Compare display dates and FX too: equal amounts alone are not enough.
    const nextUpdated = latestSourceDate ? latestSourceDate.replace(/-/g, '.') : lastUpdated;
    const valuationChanged = _applyPortfolioUsdValuationQuotes(results);
    const sameQuoteInputs = !valuationChanged && Array.isArray(rows) && rows.length > 0
      && Object.is(nextUpdated, lastUpdated)
      && entries.every(([key, price], i) =>
        Object.is(savedPrices[key], price) && savedPriceDates[key] === nextLabels[i])
      && fxBefore === (typeof exchangeRates === 'undefined' ? '' : JSON.stringify(exchangeRates));
    entries.forEach(([key, price], i) => {
      savedPrices[key] = price;
      savedPriceDates[key] = nextLabels[i];
    });
    // A successful poll does not prove the source price was from today.
    if (latestSourceDate) lastUpdated = latestSourceDate.replace(/-/g, '.');
    if (lastUpdated) updateDateBadge(lastUpdated, isToday);
    const lookupMsg = _priceLookupSummary();
    const dateNotice = !allDated ? '일부 종목 기준일 미확인'
      : (isToday ? '' : latestSourceDate.replace(/-/g, '.') + ' 확정가격');
    setStatusLabel(_priceStatusLayout(
      sameQuoteInputs
        ? `✅ 현재가 확인 · ${entries.length}개 · 변동 없음`
        : `✅ 현재가 갱신 · ${entries.length}개 · 화면만 반영`,
      '',
      [dateNotice, '저장 이력/Snapshot 미변경'].filter(Boolean).join(' · '),
      lookupMsg,
      'info'
    ), 'ok');
    if (sameQuoteInputs) return true;
    const repaintStartedAt = Date.now();
    // Current-price polling must not recreate the Settings/GAS panel.
    // renderGsheetView() issues getAutomationStatus every time it mounts;
    // a portfolio-wide refresh would erase the visible status and refetch
    // it every 60 seconds even though prices do not change its contents.
    if (typeof currentView === 'undefined' || currentView !== 'gsheet') {
      // Quotes may revalue every active table/chart, but never change the tab
      // definitions. Retain the navigation DOM and its horizontal scroll.
      refreshAll({ preserveTabBar: true });
    } else {
      // Keep the Settings/GAS panel mounted, but do not leave rows, totals
      // or cached account/sector/chart views priced at the previous quote.
      // switchView() only renders the next view; it does not recompute rows.
      recomputeRows();
      if (typeof invalidateViewCache === 'function') invalidateViewCache();
      renderSummary();
    }
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('price.poll-render', Date.now() - repaintStartedAt);
    return true;
  } catch (e) {
    console.warn('[price-polling] 현재가 갱신 실패:', e.message);
    setStatusLabel('⚠️ 현재가 polling 실패 · 마지막 정상값 유지', 'warn');
    return false;
  }
  })();
  window.__pfPricePollingInFlight = {
    run, date: requestDate, targetUrl, generation, settingsLoadEpoch
  };
  try {
    return await run;
  } finally {
    if (window.__pfPricePollingInFlight?.run === run) window.__pfPricePollingInFlight = null;
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('price.poll-total', Date.now() - pollStartedAt);
  }
}

// Pending local edits do not authorize revaluing local holdings with new quotes.
function _needsServerOnlyPriceLookup() {
  return (typeof _gsBootRestored !== 'undefined'
      && (!_gsBootRestored || _gsPortfolioRestoreRequired))
    || (typeof _isPortfolioRemoteSyncPending === 'function' && _isPortfolioRemoteSyncPending())
    || (typeof _getPortfolioRemoteDirty === 'function' && !!_getPortfolioRemoteDirty())
    || (typeof _getPendingExplicitEmptyTradeSync === 'function'
      && !!_getPendingExplicitEmptyTradeSync());
}

// The verified 9.319 GET handlers below do not settle the save journal.
// Do not use getBootstrap/getTrades: server reads there can settle code deletes.
async function _readServerStoredPriceLookup(date, stillCurrent, targetUrl, generation, reportFailure) {
  // Only fixed, local categories are returned to the status label; never pass
  // responses, credentials, financial values or remote error text to it.
  const fail = (stage, reason) => {
    if (stillCurrent() && typeof reportFailure === 'function') reportFailure(stage, reason);
    return null;
  };
  const reasonFor = data => {
    if (data?.status === 'ok') return '응답 형식 불일치';
    const code = data?.status === 'error' ? data.errorCode : null;
    if (code === 'HTTP_401' || code === 'HTTP_403' || code === 'AUTH_REQUIRED'
        || (data?.status === 'error' && data.message === '인증 실패')) return '인증 또는 권한 거부';
    if (code === 'HTTP_429') return '서버 요청 한도';
    if (code === 'CLIENT_TIMEOUT') return '응답 시간 초과';
    if (code === 'INVALID_RESPONSE') return '응답 형식 불일치';
    return '서버 응답 확인 불가';
  };
  const validDay = day => {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const t = Date.parse(day + 'T00:00:00Z');
    return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === day;
  };
  if (!stillCurrent()) return null;
  if (!validDay(date) || date > getDateStr(0)) return fail('조회 날짜', '날짜 확인 필요');
  const from = new Date(Date.parse(date + 'T00:00:00Z') - 6*86400000).toISOString().slice(0,10);
  const read = async (action, params) => {
    try {
      return await requestGsheetActionJson(action, params, {
        targetUrl,generation,timeoutMs:20000,retry:0,preserveError:true,waitForBody:true,
        fetchOptions:{cache:'no-store'}
      });
    } catch (error) {
      return {status:'error',errorCode:error?.name === 'AbortError' ? 'CLIENT_TIMEOUT' : 'SERVER_ERROR'};
    }
  };
  const readUniverse = async stage => {
    const data = await read('getHoldings', {});
    if (!stillCurrent()) return null;
    if (data?.status !== 'ok' || !Array.isArray(data.holdings)) return fail(stage, reasonFor(data));
    const codes = new Map();
    for (const holding of data.holdings) {
      if (typeof holding?.qty !== 'number' || !Number.isFinite(holding.qty)) return fail(stage, '응답 형식 불일치');
      if (holding.qty <= 0) continue;
      const code = String(holding.code || '').trim().toUpperCase().replace(/^A(?=\d{6}$)/,'');
      if (!/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(code)) continue;
      const type = String(holding.assetType || '').trim().toUpperCase();
      const kind = ['F00001','F00002','F00003'].includes(code) ? 'fund'
        : !type || /^F\d{5}$/.test(code) || /펀드|TDF|FUND/.test(type) ? 'unknown' : 'unit';
      const previous = codes.get(code);
      codes.set(code, previous && previous !== kind ? 'unknown' : kind);
    }
    if (codes.size > 120) return fail(stage, '지원 조회 범위 초과');
    return [...codes].sort(([a],[b]) => a.localeCompare(b));
  };
  const universe = await readUniverse('보유 목록 조회');
  if (!universe || !stillCurrent()) return null;
  const eligible = universe.filter(([,kind]) => kind !== 'unknown');
  if (!eligible.length) return {rows:[], eligible:0, excluded:universe.length};
  const result = await read('getPriceHistory', {from,to:date,codes:eligible.map(([code])=>code).join(',')});
  if (!stillCurrent()) return null;
  if (result?.status !== 'ok' || !result.prices
      || typeof result.prices !== 'object' || Array.isArray(result.prices)) return fail('가격이력 조회', reasonFor(result));
  const confirm = await readUniverse('보유 목록 재확인');
  // Only the code/type set is used. Quantities and account balances are never
  // displayed or combined with prices, even if a save is still pending.
  if (!stillCurrent() || !confirm) return null;
  if (JSON.stringify(confirm) !== JSON.stringify(universe)) return fail('보유 목록 재확인', '조회 중 보유 목록 변경');
  const rows = [];
  for (const [code,kind] of eligible) {
    if (!Object.hasOwn(result.prices,code)) continue;
    const points = result.prices[code];
    if (!Array.isArray(points) || !points.length || points.length > 7
        || !points.every(p => validDay(p?.date) && p.date >= from && p.date <= date
          && typeof p.price === 'number' && Number.isFinite(p.price) && p.price > 0)
        || new Set(points.map(p=>p.date)).size !== points.length) continue;
    const last = points.reduce((a,b)=>a.date > b.date ? a : b);
    rows.push({code,kind,day:last.date,price:last.price});
  }
  return {rows,eligible:eligible.length,excluded:universe.length-eligible.length};
}

// A concurrent read has its own status, so it cannot hide a restore/save error.
var _parallelPriceStillCurrent = null;
function _resetParallelPriceStatus() {
  _parallelPriceStillCurrent = null;
  const el = $el('parallel-price-status');
  if (!el) return;
  el.hidden = true;
  el.className = 'd-none';
  el.textContent = '';
}
function _clearStaleParallelPriceStatus() {
  if (_parallelPriceStillCurrent && !_parallelPriceStillCurrent()) _resetParallelPriceStatus();
}
function _setParallelPriceStatus(html,type,stillCurrent) {
  const el = $el('parallel-price-status');
  if (!el || !stillCurrent()) return false;
  _parallelPriceStillCurrent = stillCurrent;
  el.className = 'action-status-label sl-' + (type === 'loading' || type === 'ok' ? type : 'warn');
  el.innerHTML = html;
  el.hidden = false;
  return true;
}

async function _showServerStoredPriceLookup(dateInput, selectedDate, {parallel=false}={}) {
  const target = String(GSHEET_API_URL || '').trim();
  const generation = getGsheetConnectionGeneration();
  const epoch = _gsSettingsLoadEpoch;
  if (!parallel && typeof autoLoadPrices === 'function') autoLoadPrices.confirmedManualStoredPriceView = null;
  const sameConnection = () => isGsheetConnectionCurrent(target,generation)
    && _gsSettingsLoadEpoch === epoch;
  const stillCurrent = () => sameConnection() && !document.hidden
    && $el('quickDateInput') === dateInput
    && (dateInput?.value || getDateStr(0)) === selectedDate;
  // Stored-value lookups must not replace a pending restoration or save warning.
  const separateStatus = !!$el('parallel-price-status');
  const report = separateStatus ? (html,type) => _setParallelPriceStatus(html,type,stillCurrent) : setStatusLabel;
  report('⏳ 서버 저장 가격 확인 중 · 저장 작업 없음', 'loading');
  let result = null;
  let failureLabel = '';
  const onFailure = (stage,reason) => { failureLabel = ' · '+stage+': '+reason; };
  try { result = await _readServerStoredPriceLookup(selectedDate,stillCurrent,target,generation,onFailure); }
  catch (_) {}
  if (!stillCurrent()) {
    if (separateStatus) _clearStaleParallelPriceStatus();
    else if (sameConnection()) setStatusLabel('⚠️ 조회 조건이 바뀌어 결과를 표시하지 않았습니다', 'warn');
    return false;
  }
  if (!result?.rows.length) {
    report(result
      ? '⚠️ 선택일 이전 7일(선택일 포함)에 표시할 수 있는 서버 저장값 없음'
      : '⚠️ 서버 저장값 확인 불가'+failureLabel+' · 기존 평가와 저장 상태는 변경하지 않았습니다', 'warn');
    return false;
  }
  const count = result.rows.length;
  const total = result.eligible;
  const summary = '서버 저장값 '+count+'/'+total+'건';
  if (!parallel && typeof autoLoadPrices === 'function')
    autoLoadPrices.confirmedManualStoredPriceView = {target,generation,epoch,date:selectedDate,input:dateInput};
  const missing = total-count;
  if (!missing && !result.excluded) {
    report('✅ '+summary+' · 실시간 아님', 'ok');
    return true;
  }
  const fmt = new Intl.NumberFormat('ko-KR',{maximumFractionDigits:8});
  const groups = [['unit','일반 종목 · 저장 단가'],['fund','펀드 · 저장 총 평가액(NAV 아님)']];
  const detail = groups.map(([kind,label]) => {
    const subset = result.rows.filter(r=>r.kind===kind);
    return subset.length ? '<strong>'+label+'</strong><ul>'+subset.map(r =>
      '<li>'+r.code+' · '+fmt.format(r.price)+' · 기준일 '+r.day+'</li>').join('')+'</ul>' : '';
  }).join('');
  // Every dynamic HTML value is strict ASCII code, strict ISO date or a formatted finite number.
  report(_priceStatusLayout('⚠️ '+summary+(missing?' · 누락 '+missing+'건':''),
    '', '실시간 가격·환산·평가 재계산 아님 · 미저장 거래와 저장 보호 유지'
     +(result.excluded?' · 종목 유형 미확인 '+result.excluded+'건 제외':''),
    '<details class="price-lookup-summary" aria-label="서버 저장값 조회 상세"><summary class="price-lookup-summary-head">'+(separateStatus?'서버 저장값 상세 보기':summary+' 보기')+'</summary>'+detail+'</details>'), 'warn');
  return true;
}

let _manualPriceRefreshInFlight = null;

// A verified local portfolio uses the non-persistent polling path. A pending
// restore uses only the independent server display, never a local revaluation.
async function refreshCurrentPricesOnly() {
  // This connected operating route must never fall back to the legacy getPrices
  // path: it can re-arm old schedules even with persist=0. A disabled live
  // capability is an honest held result, not a saved close called real-time.
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim())){
    if(_fullPortfolioUpdateInProgress||_manualPriceRefreshInFlight)return false;
    if(typeof _refreshOperatingLiveQuotes734==='function')return _refreshOperatingLiveQuotes734();
    setStatusLabel('⚠️ NH 현재가 미연결 · 저장 평가 유지','warn');return false;
  }
  const btn = $el('quickPriceBtn');
  const fullBtn = $el('quickFetchBtn');
  const dateInput = $el('quickDateInput');
  if (!btn) return false;
  if (_manualPriceRefreshInFlight) return _manualPriceRefreshInFlight;
  if (!GSHEET_API_URL) {
    setStatusLabel('현재가 조회 불가 · GAS 연결 설정이 필요합니다', 'warn');
    return false;
  }
  // The full update's button and status have a different owner. Never
  // poll, revalue local positions or unlock that button during a restore.
  const parallel = (typeof _fullPortfolioUpdateInProgress !== 'undefined' && _fullPortfolioUpdateInProgress) || fullBtn?.disabled === true;
  if (parallel && !$el('parallel-price-status')) return false; // stale cached HTML
  if (!parallel) _resetParallelPriceStatus();
  const serverOnly = parallel || _needsServerOnlyPriceLookup();
  const selectedDate = dateInput?.value || getDateStr(0);
  // Never show a today's quote as if it belonged to a selected past date.
  if (!serverOnly && selectedDate !== getDateStr(0)) {
    setStatusLabel('현재가 갱신은 오늘 날짜에서만 가능합니다 · 날짜를 오늘로 변경해주세요', 'warn');
    return false;
  }
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  const label = btn.querySelector('span');
  if (label) label.textContent = '조회 중';
  const ownsFullButton = !!fullBtn && !parallel;
  if (ownsFullButton) fullBtn.disabled = true;
  if (!serverOnly) setStatusLabel('NH 현재가 확인 중 · 거래·보유·Snapshot 동기화 없음', 'loading');
  const pending = (async () => {
    try {
      if (serverOnly) return await _showServerStoredPriceLookup(dateInput, selectedDate, {parallel});
      const ok = await pollCurrentPrices();
      if (!ok) setStatusLabel('현재가 미확보 · 마지막 정상 평가가격 유지', 'warn');
      return ok;
    } catch (_) {
      if (!parallel) setStatusLabel('현재가 조회 실패 · 마지막 정상 평가가격 유지', 'warn');
      else _clearStaleParallelPriceStatus();
      return false;
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (label) label.textContent = '현재가만 조회';
      if (ownsFullButton) fullBtn.disabled = false;
    }
  })();
  _manualPriceRefreshInFlight = pending;
  try {
    return await pending;
  } finally {
    if (_manualPriceRefreshInFlight === pending) _manualPriceRefreshInFlight = null;
  }
}

function startPricePolling() {
  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true) return;
  if (_pricePollingTimer || typeof document === 'undefined') return;
  if (!_pricePollingVisibilityBound) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) pollCurrentPrices();
    });
    _pricePollingVisibilityBound = true;
  }
  _pricePollingTimer = setInterval(pollCurrentPrices, 60 * 1000);
}

// ── applyPrices 날짜 뱃지 연동 (특정일 지정 시)

// INIT — localStorage 불러오기가 이미 완료된 상태에서 렌더링
// quickDateInput 오늘 날짜로 초기화 (★ KST 기준)
(function() {
  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true) return;
  const qi = $el('quickDateInput');
  if (qi) {
    qi.value = _kstTodayStr();
    qi.addEventListener?.('input', _resetParallelPriceStatus);
    qi.addEventListener?.('change', _resetParallelPriceStatus);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener?.('visibilitychange', _clearStaleParallelPriceStatus);
    if ($el('portfolio-maintenance-status')) {
      document.addEventListener?.('visibilitychange', () => {
        if (!document.hidden) void _readPortfolioMaintenanceStatus();
      });
      setTimeout(() => { if (!document.hidden) void _readPortfolioMaintenanceStatus(); }, 0);
    }
  }
})();
// EDITABLE_PRICES 기본값 (하드코딩) — syncEditables에서 localStorage로 덮어씌워짐

// _showNavPanelIfNeeded 제거됨 (현재가 편집창으로 통합)

// GS URL이 이미 저장돼 있으면 앱 시작 시 1회 자동 복원
// ★ 기존 펀드·TDF 가상코드 마이그레이션 (코드 없는 종목 → F001~)
setTimeout(() => { if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true) return; if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim()))return; if (typeof migrateFundCodes === 'function') migrateFundCodes(); }, 0);
setTimeout(async () => {
  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true) return;
  // GAS 설정·기초정보·수동가격을 먼저 복원한 뒤 현재가를 조회합니다.
  // 두 작업을 동시에 시작하면 늦게 끝난 설정 복원이 방금 조회한 현재가를 과거 캐시로 덮어쓸 수 있습니다.
  // A confirmed read-only projection is complete for display; legacy settings
  // are not a prerequisite and can be stale. Do not initiate a restore/write.
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim())){
   if(!(typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734()))setStatusLabel('⚠️ 저장 평가 조회 불가 · 기존 금융 경로를 실행하지 않습니다.','warn');
   startPricePolling();return;
  }
  if(typeof _refreshOperatingDisplay734==='function'&&await _refreshOperatingDisplay734()){
   startPricePolling();return;
  }
  const restoreStartedAt = Date.now();
  try {
    if (typeof bootstrapGsheetSettings === 'function') await bootstrapGsheetSettings();
  } finally {
    if (typeof _recordLookupPerf === 'function')
      _recordLookupPerf('load.initial-restore', Date.now() - restoreStartedAt);
  }
  const priceStartedAt = Date.now();
  let initialPriceResult = 'FAILED';
  try {
    if (typeof autoLoadPrices === 'function') initialPriceResult = await autoLoadPrices();
  } finally {
    if (typeof _recordLookupPerf === 'function' && initialPriceResult !== 'SKIPPED') {
      const verified = initialPriceResult === 'CURRENT' || initialPriceResult === 'HISTORY';
      _recordLookupPerf('load.initial-prices', Date.now() - priceStartedAt, verified ? 'ok' : 'error');
    }
  }
  startPricePolling();
}, 100);
