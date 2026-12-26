// ════════════════════════════════════════════════════════════════
//  domain/portfolio/portfolio_service.js
//  data.js에서 분리한 포트폴리오 도메인 계산/조회 서비스
// ════════════════════════════════════════════════════════════════

// Reconcile previously imported YYYY.MM.DD and canonical ISO days without
// changing historical source rows. New bulk imports are stored as ISO.
function _portfolioTradeDateKey(value) {
  const m = String(value || '').trim().match(/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/);
  if (!m) return String(value || '');
  return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
}

function _portfolioTradeCodesByName(trades) {
  const codes = new Map();
  for (const trade of trades) {
    if(!trade||typeof trade!=='object')continue;
    const code = normalizeStockCode(trade.code);
    if (!trade.name || !code) continue;
    if (!codes.has(trade.name)) codes.set(trade.name, code);
    else if (codes.get(trade.name) !== code) codes.set(trade.name, '');
  }
  return codes;
}

function _portfolioTradeCode(trade, codesByName) {
  return normalizeStockCode(trade.code) ||
    (codesByName.has(trade.name) ? codesByName.get(trade.name) : getCode(trade.name));
}

function _portfolioTradePositionKey(trade, codesByName) {
  const code = _portfolioTradeCode(trade, codesByName);
  const ep=(code&&typeof getEPByCode==='function'?getEPByCode(code):null)||(typeof getEP==='function'?getEP(trade.name):null);
  return JSON.stringify([trade.acct||'',code?'code':'name',code||trade.name||'',String(trade.currency||ep?.currency||'UNKNOWN').toUpperCase()]);
}

// Explicit ledger preparation is shared by holdings, realized P/L and trade summaries.
// No row is modified or given a fabricated execution order. An ambiguous same-day
// mixed transaction group is excluded and its account/instrument is held.
function _portfolioTradeDayValid(value) {
  const day=_portfolioTradeDateKey(value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const d=new Date(day+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===day;
}
function _portfolioTradeSequence(t){
  const raw=t.seq??t.tradeSeq??t.executionTime??t.executedAt;
  if(raw===null||raw===undefined||raw==='')return null;
  if(/^\d+$/.test(String(raw)))return Number.isSafeInteger(Number(raw))?['seq',Number(raw)]:null;
  if(/^\d{2}:\d{2}(?::\d{2})?$/.test(String(raw))){
    const p=String(raw).split(':').map(Number);
    return p[0]<24&&p[1]<60&&(p[2]??0)<60?['time',p[0]*3600+p[1]*60+(p[2]??0)]:null;
  }
  if(/^\d{4}-\d{2}-\d{2}T/.test(String(raw))&&Number.isFinite(Date.parse(raw)))return ['timestamp',Date.parse(raw)];
  return null;
}
function _portfolioPrepareTrades(trades){
  const rows=Array.isArray(trades)?trades:[], names=_portfolioTradeCodesByName(rows);
  const key=t=>_portfolioTradePositionKey(t,names), issues=[], blocked=new Set(), ids=new Map(), badIds=new Set(), accepted=[];
  const issue=(t,reason,block=true)=>{const k=key(t);issues.push({key:k,date:_portfolioTradeDateKey(t.date),reason});if(block)blocked.add(k);};
  const fingerprint=t=>JSON.stringify([key(t),_portfolioTradeDateKey(t.date),t.tradeType,Number(t.qty),Number(t.price),Number(t.ratio),t.priceRaw??null,t.fxRateAtBuy??null,_portfolioTradeSequence(t),t.fractionalCash??null]);
  for(const t of rows){
    if(!t||typeof t!=='object')continue;
    const id=String(t.id??'').trim();if(!id)continue;
    if(!ids.has(id))ids.set(id,t);
    else if(fingerprint(ids.get(id))!==fingerprint(t)){badIds.add(id);issue(t,'TRADE_ID_CONFLICT');issue(ids.get(id),'TRADE_ID_CONFLICT');}
  }
  const seen=new Set(), groups=new Map();
  for(const t of rows){
    if(!t||typeof t!=='object')continue;
    const id=String(t.id??'').trim();if(id&&badIds.has(id))continue;
    if(id&&seen.has(id)){issue(t,'DUPLICATE_TRADE_ID',false);continue;}if(id)seen.add(id);
    if(!t.name||!t.acct||!_portfolioTradeDayValid(t.date)){issue(t,'INVALID_TRADE_DATE_OR_IDENTITY');continue;}
    if(['buy','sell'].includes(t.tradeType)){
      if(t.qty===null||t.qty===''||t.price===null||t.price===''||!Number.isFinite(Number(t.qty))||Number(t.qty)<=0||!Number.isFinite(Number(t.price))||Number(t.price)<0){issue(t,'INVALID_TRADE_QUANTITY_OR_PRICE');continue;}
    }else if(['split','reverse_split'].includes(t.tradeType)){
      if(!Number.isFinite(Number(t.ratio))||Number(t.ratio)<=0){issue(t,'INVALID_SPLIT');continue;}
      // Cash-in-lieu changes both share count and cost basis; without the actual
      // settlement quantity and basis it cannot be treated as a pure split.
      if(t.fractionalCash!=null&&t.fractionalCash!==''&&Number(t.fractionalCash)!==0){issue(t,'FRACTIONAL_CASH_REFERENCE_ONLY',false);}
    }else{issue(t,'UNSUPPORTED_TRADE');continue;}
    const group=JSON.stringify([key(t),_portfolioTradeDateKey(t.date)]);
    if(!groups.has(group))groups.set(group,[]);groups.get(group).push(t);
  }
  for(const items of groups.values()){
    const seq=items.map(_portfolioTradeSequence),ordered=seq.every(x=>x&&x[0]===seq[0][0])&&new Set(seq.map(x=>x?.[1])).size===items.length;
    // Multiple purchases or sales commute for remaining quantity/cost.
    // Mixed operations and split groups do not commute; their order is evidence, not a guess.
    if(items.length>1&&!ordered&&(new Set(items.map(t=>t.tradeType)).size>1||items.some(t=>['split','reverse_split'].includes(t.tradeType)))){
      for(const t of items)issue(t,'SAME_DAY_SEQUENCE_UNVERIFIED');continue;
    }
    accepted.push(...(ordered?items.slice().sort((a,b)=>_portfolioTradeSequence(a)[1]-_portfolioTradeSequence(b)[1]):items));
  }
  accepted.sort((a,b)=>_portfolioTradeDateKey(a.date).localeCompare(_portfolioTradeDateKey(b.date)));
  return {trades:accepted,key,issues,blocked};
}
function _portfolioReduceLedger(trades){
  const p=_portfolioPrepareTrades(trades),positions=new Map(),realizedByTrade=new Map();
  for(const t of p.trades){
    const key=p.key(t);if(p.blocked.has(key))continue;
    let m=positions.get(key);
    if(!m){m={trade:t,qty:0,totalCost:0,realizedPnl:0,realizedCost:0,buyCount:0,sellCount:0,usdCost:0,usdBasisComplete:true,usdFxBasisComplete:true};positions.set(key,m);}
    m.trade=t;
    if(t.tradeType==='buy'){
      const qty=Number(t.qty),price=Number(t.price),raw=Number(t.priceRaw),fx=Number(t.fxRateAtBuy);
      m.qty+=qty;m.totalCost+=qty*price;m.buyCount++;
      if(Number.isFinite(raw)&&raw>0)m.usdCost+=qty*raw;else m.usdBasisComplete=false;
      if(!(raw>0&&fx>0&&price>0&&Math.abs(Math.round(raw*fx)-price)<0.000001))m.usdFxBasisComplete=false;
    }else if(t.tradeType==='sell'){
      const qty=Number(t.qty);
      const tolerance=Number.EPSILON*Math.max(qty,m.qty)*8;
      if(qty>m.qty+tolerance){
        p.issues.push({key,date:_portfolioTradeDateKey(t.date),reason:'OVERSELL_UNVERIFIED'});p.blocked.add(key);continue;
      }
      const sold=Math.min(qty,m.qty),avg=m.qty>0?m.totalCost/m.qty:0,cost=avg*sold,pnl=(Number(t.price)-avg)*sold;
      realizedByTrade.set(t,{pnl,pct:avg>0?pnl/cost*100:null,avgCost:avg,sellQty:sold});
      m.realizedPnl+=pnl;m.realizedCost+=cost;m.sellCount++;
      if(m.qty>0)m.usdCost*=Math.max(0,1-sold/m.qty);
      m.qty-=sold;m.totalCost-=cost;
      if(m.qty<=tolerance){m.qty=0;m.totalCost=0;m.usdCost=0;m.usdBasisComplete=true;m.usdFxBasisComplete=true;}
    }else if(m.qty>0){m.qty=t.tradeType==='split'?m.qty*Number(t.ratio):m.qty/Number(t.ratio);}
    else {p.issues.push({key,date:_portfolioTradeDateKey(t.date),reason:'SPLIT_WITHOUT_HOLDING'});p.blocked.add(key);}
  }
  for(const key of p.blocked)positions.delete(key);
  for(const t of realizedByTrade.keys())if(p.blocked.has(p.key(t)))realizedByTrade.delete(t);
  return {...p,positions,realizedByTrade};
}
// Validate the proposed whole ledger before changing editor-visible data,
// local storage or launching remote sync. A rejected edit remains a draft.
function _portfolioPreflightTradeProposal734_(proposed){
  const r=_portfolioReduceLedger(proposed);
  return {ok:r.issues.length===0,issues:r.issues};
}
let _portfolioLedgerIssues=[];
function calcRealizedPnl(){
  const result=_portfolioReduceLedger(rawTrades);
  const totalPnl=[...result.positions.values()].reduce((a,m)=>a+m.realizedPnl,0);
  const totalCost=[...result.positions.values()].reduce((a,m)=>a+m.realizedCost,0);
  return {totalPnl,totalCost,pct:totalCost>0?totalPnl/totalCost*100:0,issues:result.issues,verified:result.blocked.size===0&&!result.issues.some(x=>x.reason==='FRACTIONAL_CASH_REFERENCE_ONLY')};
}

// ── 거래이력: 필터·정렬 적용 리스트 반환
function _getFilteredTrades() {
  const { acct: filterAcct, name: filterName, type: filterType } = _tradeFilter;
  const query = _normalizeSearchText(filterName || '');
  const hasFilter = !!(filterAcct || query || filterType === 'buy' || filterType === 'sell');
  let list = hasFilter
    ? rawTrades.filter(t => {
      if (filterAcct && t.acct !== filterAcct) return false;
      if (query) {
        const ep = getEP(t.name);
        const targets = [t.name, t.code, ep?.code, ep?.sector, getEPType(ep, t.assetType || t.type || ''), t.memo];
        if (!targets.some(value => _searchIncludes(value, query))) return false;
      }
      if (filterType === 'buy' && t.tradeType !== 'buy') return false;
      if (filterType === 'sell' && t.tradeType !== 'sell') return false;
      return true;
    })
    : [...rawTrades];
  const { key, dir } = _tradeSort;
  list.sort((a, b) => {
    let va, vb;
    if (key === 'date')  { va = _portfolioTradeDateKey(a.date || a.buyDate || ''); vb = _portfolioTradeDateKey(b.date || b.buyDate || ''); return dir * va.localeCompare(vb); }
    if (key === 'name')  { va = a.name || ''; vb = b.name || ''; return dir * va.localeCompare(vb, 'ko'); }
    if (key === 'acct')  { va = a.acct || ''; vb = b.acct || ''; return dir * va.localeCompare(vb, 'ko'); }
    if (key === 'qty')   { return dir * ((a.qty || 0) - (b.qty || 0)); }
    if (key === 'price') { return dir * ((a.price || 0) - (b.price || 0)); }
    return 0;
  });
  return list;
}

function syncHoldingsFromTrades(options) {
  if (rawTrades.length === 0) {
    // 거래 편집으로 마지막 거래까지 삭제한 경우에는 기존 보유현황을 즉시 비웁니다.
    // 초기 레거시 보유현황 복원 경로는 옵션 없이 호출하므로 기존 마이그레이션 동작을 유지합니다.
    if (options?.clearWhenEmpty) rawHoldings.length = 0;
    _portfolioLedgerIssues=[];return true;
  }

  // 레거시 데이터 자동 마이그레이션
  migrateLegacyTrades();

  const reduced=_portfolioReduceLedger(rawTrades);
  _portfolioLedgerIssues=reduced.issues;
  // A hard validation failure preserves the previous holding projection and
  // prevents callers from publishing it as the newly calculated ledger.
  if(reduced.blocked.size)return false;
  const codesByName=_portfolioTradeCodesByName(rawTrades),map={};
  for(const [key,m] of reduced.positions){
    const t=m.trade,code=_portfolioTradeCode(t,codesByName);
    const master=code&&typeof getEPByCode==='function'?getEPByCode(code):null;
    const ep=master||getEP(t.name);
    // A prior display alias must not supersede verified code-master metadata.
    // This is a derived holding label only, not a historical ledger rewrite.
    map[key]={...m,accountId:t.accountId||(typeof getAccountId==='function'?getAccountId(t.acct):null),acct:t.acct,name:master?.name||t.name,code,type:getEPType(ep,t.assetType),taxType:typeof getAcctTaxType==='function'?getAcctTaxType(t.acct):'',fund:!!t.fund};
    // Earlier buy rows may carry the fund marker even when the last trade does not.
    map[key].fund=map[key].fund||reduced.trades.some(x=>reduced.key(x)===key&&x.fund);
  }

  // ── Step 2: rawHoldings 재생성
  const newH = Object.values(map).filter(m => m.qty > 0).map(m => {
    const holding = {
      acct: m.acct, type: m.type, name: m.name, qty: m.qty,
      ...(m.code ? {code:m.code} : {}),
      cost: m.qty > 0 ? Math.round(m.totalCost / m.qty) : 0,
      // 표시용 평균단가를 정수로 반올림해도 실제 매입금액 합계는 별도로 보존합니다.
      costAmt: Math.round(m.totalCost),
      ...(m.fund ? {fund: true} : {})
    };
    // Read-only derived basis must not ride local exports or remote writes.
    if (m.usdBasisComplete && m.usdCost > 0) Object.defineProperties(holding, {
      usdCost: {value:m.usdCost},
      usdFxBasisComplete: {value:m.usdFxBasisComplete},
    });
    return holding;
  });
  // 모든 종목을 전량 매도한 경우 newH가 빈 배열이어도 과거 보유현황을 남기지 않습니다.
  rawHoldings.length = 0;
  newH.forEach(h => rawHoldings.push(h));

  // ── Step 3: 거래이력 종목을 EDITABLE_PRICES에 자동 등록
  // 우선순위: EDITABLE_PRICES에 없는 종목만 추가, 있으면 절대 덮어쓰지 않음
  if (typeof EDITABLE_PRICES !== 'undefined') {
    rawTrades.forEach(t => {
      if (!t.name || getEP(t.name)) return;
      const code = _portfolioTradeCode(t,codesByName)||'';
      // Auto-register only an unknown instrument, never an alias of an
      // already registered code. Otherwise the last duplicate can erase the
      // real master's currency and its display identity in the code index.
      if(code&&((typeof getEPByCode==='function'&&getEPByCode(code))||EDITABLE_PRICES.some(e=>normalizeStockCode(e.code)===code)))return;
      // sector는 '기타'로 — 사용자가 기초정보 관리탭에서 직접 설정해야 함
      epPush(t.name, code, t.assetType);
      if (code) STOCK_CODE[t.name] = code;
    });
  }

  // ── Step 4: fund 항목을 fundDirect에 초기 등록 (미등록 시 computeRows에서 null 처리됨)
  if (typeof fundDirect !== 'undefined') {
    newH.forEach(h => {
      if (!h.fund || !h.name || fundDirect[h.name]) return;
      fundDirect[h.name] = { eval: null, cost: h.costAmt??h.cost, type: h.type || 'TDF' };
    });
  }
  return true;
}

// Display-only decomposition. Use the remaining position's implied weighted
// acquisition FX. The two whole-won amounts add to the displayed KRW P/L.
function _portfolioUsdEffects({quote, fxRate, qty, usdCost, costAmt, evalAmt}) {
  if (![quote, fxRate, qty, usdCost, costAmt, evalAmt].every(v => Number.isFinite(v) && v > 0)) return null;
  const buyFx = costAmt / usdCost;
  const price = Math.round(quote * qty * buyFx - costAmt);
  return { price, fx:Math.round(evalAmt - costAmt) - price, buyFx, valuationFx:fxRate };
}

function computeRows(holdings) {
  return holdings.map(h => {
    const nn = normName(h.name);
    const positionCode = normalizeStockCode(h.code);
    const ep = (positionCode && typeof getEPByCode === 'function' ? getEPByCode(positionCode) : null) || getEP(nn);
    const code = positionCode || normalizeStockCode(ep?.code || STOCK_CODE[nn] || STOCK_CODE[h.name] || '');
    const sector = (ep && ep.sector && ep.sector !== 'mixed') ? ep.sector : '기타';
    // ★ [환율 연동] 통화 정보 (기본 KRW)
    const currency = String(ep?.currency||h.currency||'UNKNOWN').toUpperCase();


    if (h.fund) {
      const fd=fundDirect[h.name]||{};
      const costAmt=Number.isFinite(Number(h.costAmt))&&h.costAmt!=null?Number(h.costAmt):Number(fd.cost??(h.cost*h.qty));
      const rate=[code&&savedPrices[code],savedPrices[nn],savedPrices[h.name],fd.eval].map(Number).find(n=>Number.isFinite(n)&&n>0);
      const navDate=typeof savedPriceDates!=='undefined'?(savedPriceDates[code]||savedPriceDates[nn]||null):null;
      const verified=Number.isFinite(rate)&&_portfolioTradeDayValid(navDate)&&((code&&Number(savedPrices[code])>0)||rate!==Number(fd.cost));
      const evalAmt=verified?rate:costAmt;
      const fundTaxType=typeof getAcctTaxType==='function'?getAcctTaxType(h.acct):'';
      // Fund direct balances are not per-unit NAV/quantity. No invented one-unit price.
      return {...h,directFund:true,qty:null,cost:null,evalAmt,costAmt,pnl:verified?evalAmt-costAmt:0,price:null,pct:verified&&costAmt>0?(evalAmt-costAmt)/costAmt*100:0,priceUnverified:!verified,referenceCost:costAmt,navDate,sector,code:code||'',currency:'KRW',fxRate:1,taxType:fundTaxType};
    }
    // ★ 가격 우선순위: ① 코드 키 ② 이름 키(하위호환)
    // 가격이 없으면 반올림된 취득단가를 시장가격처럼 사용하지 않습니다.
    const quote = [code && savedPrices[code], savedPrices[nn], savedPrices[h.name]]
      .map(Number).find(price => Number.isFinite(price) && price > 0);
    const isUsd = currency === 'USD';
    const usdValuation = isUsd && typeof _portfolioUsdValuationFor === 'function'
      ? _portfolioUsdValuationFor(code, quote) : null;
    // The legacy generic rates map has no date/source/connection binding.
    // Non-USD foreign holdings remain unverified until a verified dated
    // provider supplies the same evidence contract as USD. Never assume KRW.
    const foreignValuation=!isUsd&&currency!=='KRW'&&currency!=='UNKNOWN'&&typeof _portfolioVerifiedForeignValuationFor==='function'
      ?_portfolioVerifiedForeignValuationFor(code,currency,quote):null;
    const foreignVerified=foreignValuation&&foreignValuation.currency===currency&&
      foreignValuation.market===String(ep?.market||'').trim().toUpperCase()&&!!foreignValuation.market&&
      _portfolioTradeDayValid(foreignValuation.date)&&_portfolioTradeDayValid(foreignValuation.quoteDate)&&foreignValuation.date<=foreignValuation.quoteDate&&
      foreignValuation.quote===quote&&foreignValuation.currentConnection===true;
    const fxRate=isUsd?(usdValuation?.rate||0):currency==='KRW'?1:foreignVerified?Number(foreignValuation.rate):0;
    const hasFx = currency !== 'KRW' && Number.isFinite(fxRate) && fxRate > 0;
    const usdMarket = String(ep?.market || '').trim().toUpperCase();
    const usdMarketValid = ['US','USA','NYSE','NASDAQ','AMEX','OTC'].includes(usdMarket);
    const usdQuoteVerified = isUsd && usdMarketValid && !!usdValuation;
    const usdValuationMissing = isUsd && (!usdQuoteVerified || !hasFx);
    const hasVerifiedQuote = quote !== undefined && !usdValuationMissing && (currency==='KRW'||(currency!=='UNKNOWN'&&hasFx&&!!String(ep?.market||'').trim()));
    const pRaw = hasVerifiedQuote ? quote : h.cost;
    // 거래 합계가 있으면 반올림된 평균단가×수량 대신 실제 거래원가를 사용합니다.
    const hasStoredCostAmt = h.costAmt !== undefined && h.costAmt !== null && h.costAmt !== '';
    const storedCostAmt = hasStoredCostAmt ? Number(h.costAmt) : Number.NaN;
    const costAmt = Number.isFinite(storedCostAmt)
      ? storedCostAmt
      : h.cost * h.qty;
    // 시세 미조회 시 실제 정확한 원가 자체를 임시 평가 기준으로 보존.
    // h.cost*qty 사용은 매수단가 반올림 손익(운영 PC +538원)을 발생시킵니다.
    // 외화 취득단가는 이미 KRW이므로 이중 환산하지 않습니다.
    const priceKrw = hasVerifiedQuote && hasFx ? Math.round(quote * fxRate) : pRaw;
    const evalAmt  = hasVerifiedQuote ? priceKrw * h.qty : costAmt;
    const type = getEPType(ep, h.type);
    // ★ [계좌별 taxType] 계좌 기준으로 taxType 결정
    const taxType = (typeof getAcctTaxType === 'function') ? getAcctTaxType(h.acct) : '';
    return {
      ...h, name:nn, type, taxType, sector, code,
      price:    priceKrw,
      priceRaw: pRaw,
      priceUnverified: !hasVerifiedQuote,
      evalAmt, costAmt,
      pnl:  evalAmt - costAmt,
      pct:  costAmt > 0 ? (evalAmt - costAmt) / costAmt * 100 : 0,
      currency, fxRate,
      ...(isUsd ? {
        usdMarketVerified:usdMarketValid,
        usdAmounts:{
          acquisition:Number.isFinite(h.usdCost) && h.usdCost > 0 ? h.usdCost : null,
          evaluation:usdQuoteVerified && Number.isFinite(quote * h.qty) && h.qty > 0 ? quote * h.qty : null,
          krwAcquisition:Number.isFinite(costAmt) && costAmt > 0 ? costAmt : null,
          krwEvaluation:hasVerifiedQuote && Number.isFinite(evalAmt) ? evalAmt : null,
        },
        usdEffects:hasVerifiedQuote && h.usdFxBasisComplete === true
        ? _portfolioUsdEffects({quote,fxRate,qty:h.qty,usdCost:h.usdCost,costAmt,evalAmt}) : null,
        usdFxDate:usdValuation?.date || '', usdQuoteDate:usdValuation?.quoteDate || '',
        usdEffectsReason:!usdMarketValid ? '시장 분류 확인 필요' : !usdQuoteVerified ? '시세 확인 필요'
          : !hasFx ? '평가 환율 확인 필요' : '매입 외화단가·환율 확인 필요'} : {}),
    };
  }).filter(Boolean);
}

function recomputeRows() {
  rows.length = 0;
  const operating=typeof _operatingDisplayRows734==='function'?_operatingDisplayRows734():null;
  const legacy=operating===null||operating===undefined;
  const blocked=legacy&&typeof _portfolioLedgerIssues!=='undefined'&&_portfolioLedgerIssues.some(x=>x.reason!=='DUPLICATE_TRADE_ID');
  (operating||(typeof _operatingManaged734_==='function'&&_operatingManaged734_()?[]:computeRows(rawHoldings))).forEach(r=>rows.push(blocked?{...r,priceUnverified:true,ledgerUnverified:true}:r));
}
