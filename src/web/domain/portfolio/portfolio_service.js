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
  return JSON.stringify([trade.acct || '', code ? 'code' : 'name', code || trade.name || '']);
}

// ── 계좌+종목별 평균매수단가 계산 (FIFO 누적 방식)
function calcRealizedPnl() {
  const sorted = [...rawTrades].sort((a,b) => _portfolioTradeDateKey(a.date).localeCompare(_portfolioTradeDateKey(b.date)));
  const codesByName = _portfolioTradeCodesByName(rawTrades);
  const costMap = {}; // acct||name → { qty, totalCost }
  let totalPnl = 0, totalCost = 0;

  sorted.forEach(t => {
    if (!t.name || !t.acct || !t.tradeType) return;
    const key = _portfolioTradePositionKey(t, codesByName);
    if (!costMap[key]) costMap[key] = { qty: 0, totalCost: 0 };
    if (t.tradeType === 'buy') {
      const qty = Number(t.qty) || 0;
      costMap[key].qty += qty;
      costMap[key].totalCost += qty * (t.price || 0);
    } else if (t.tradeType === 'sell') {
      const avgCost = costMap[key].qty > 0 ? costMap[key].totalCost / costMap[key].qty : 0;
      const sellQty = Math.min(t.qty || 0, costMap[key].qty);
      const pnl = (t.price - avgCost) * sellQty;
      totalPnl  += pnl;
      totalCost += avgCost * sellQty;
      costMap[key].qty       -= sellQty;
      costMap[key].totalCost -= sellQty * avgCost;
      if (costMap[key].qty <= 0) { costMap[key].qty = 0; costMap[key].totalCost = 0; }
    } else if (t.tradeType === 'split' || t.tradeType === 'reverse_split') {
      const ratio = Number(t.ratio);
      if (!(ratio > 0)) return;
      costMap[key].qty = t.tradeType === 'split'
        ? costMap[key].qty * ratio
        : costMap[key].qty / ratio;
    }
  });
  const pct = totalCost > 0 ? (totalPnl / totalCost * 100) : 0;
  return { totalPnl, totalCost, pct };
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
    return;
  }

  // 레거시 데이터 자동 마이그레이션
  migrateLegacyTrades();

  // ── Step 1: 매수/매도 분리하여 보유 수량·평균단가 계산
  const map = {};
  const sorted = [...rawTrades].sort((a,b) => _portfolioTradeDateKey(a.date).localeCompare(_portfolioTradeDateKey(b.date)));
  const codesByName = _portfolioTradeCodesByName(rawTrades);

  sorted.forEach(t => {
    if (!t.name || !t.acct) return;
    const key = _portfolioTradePositionKey(t, codesByName);
    if (!map[key]) {
      const _ep = getEP(t.name);
      const epType = getEPType(_ep, t.assetType);
      // ★ [계좌별 taxType] 계좌 기준으로 taxType 결정 (종목 단위 아님)
      const acctTax = (typeof getAcctTaxType === 'function') ? getAcctTaxType(t.acct) : '';
      map[key] = { accountId:t.accountId || (typeof getAccountId === 'function' ? getAccountId(t.acct) : null), acct: t.acct, name: t.name, code: _portfolioTradeCode(t, codesByName), type: epType, taxType: acctTax, qty: 0, totalCost: 0, usdCost: 0, usdBasisComplete: true, usdFxBasisComplete: true, fund: !!t.fund };
    }
    map[key].name = t.name;
    if (t.tradeType === 'buy') {
      const qty = Number(t.qty) || 0;
      map[key].qty += qty;
      map[key].totalCost += qty * (t.price || 0);
      if (qty > 0) {
        const raw = Number(t.priceRaw), fx = Number(t.fxRateAtBuy);
        const krw = Number(t.price);
        // USD acquisition and its KRW reconciliation are independent:
        // a recorded dollar amount need not disappear when FX is missing.
        if (Number.isFinite(raw) && raw > 0) map[key].usdCost += qty * raw;
        else map[key].usdBasisComplete = false;
        if (!(Number.isFinite(raw) && raw > 0 && Number.isFinite(fx) && fx > 0
            && Number.isFinite(krw) && krw > 0 && Math.abs(Math.round(raw * fx) - krw) < 0.000001)) {
          map[key].usdFxBasisComplete = false;
        }
      }
    } else if (t.tradeType === 'sell') {
      const avgCost = map[key].qty > 0 ? map[key].totalCost / map[key].qty : 0;
      const sellQty = Math.min(t.qty || 0, map[key].qty);
      if (map[key].qty > 0) map[key].usdCost *= 1 - sellQty / map[key].qty;
      map[key].qty       -= sellQty;
      map[key].totalCost -= sellQty * avgCost;
      if (map[key].qty < 0.0001) {
        map[key].qty = 0; map[key].totalCost = 0;
        map[key].usdCost = 0; map[key].usdBasisComplete = true; map[key].usdFxBasisComplete = true;
      }
    } else if (t.tradeType === 'split' || t.tradeType === 'reverse_split') {
      const ratio = Number(t.ratio);
      if (!(ratio > 0) || map[key].qty <= 0) return;
      map[key].qty = t.tradeType === 'split' ? map[key].qty * ratio : map[key].qty / ratio;
    }
  });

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
      const code = t.code || STOCK_CODE[t.name] || '';
      // sector는 '기타'로 — 사용자가 기초정보 관리탭에서 직접 설정해야 함
      epPush(t.name, code, t.assetType);
      if (code) STOCK_CODE[t.name] = code;
    });
  }

  // ── Step 4: fund 항목을 fundDirect에 초기 등록 (미등록 시 computeRows에서 null 처리됨)
  if (typeof fundDirect !== 'undefined') {
    newH.forEach(h => {
      if (!h.fund || !h.name || fundDirect[h.name]) return;
      fundDirect[h.name] = { eval: h.cost, cost: h.cost, type: h.type || 'TDF' };
    });
  }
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
    const currency = (ep?.currency || 'KRW').toUpperCase();


    if (h.fund) {
      const fd = fundDirect[h.name];
      if (!fd) return null;
      const codePrice = code && savedPrices[code];
      const namePrice = savedPrices[nn] || savedPrices[h.name];
      const evalPrice = (codePrice > 0)
        ? codePrice
        : (namePrice > 0 && namePrice !== fd.cost)
          ? namePrice
        : (fd.eval > 0 ? fd.eval : fd.cost);
      const evalAmt = evalPrice;
      // ★ [계좌별 taxType] 펀드/TDF도 계좌 기준으로 taxType 결정 (이전에 누락됐던 버그 수정)
      const fundTaxType = (typeof getAcctTaxType === 'function') ? getAcctTaxType(h.acct) : '';
      return {...h, qty:1, cost:fd.cost, evalAmt, costAmt:fd.cost, pnl:evalAmt-fd.cost, price:evalPrice, pct:fd.cost>0?(evalAmt-fd.cost)/fd.cost*100:0, sector, code:code || '', currency:'KRW', fxRate:1, taxType: fundTaxType};
    }
    // ★ 가격 우선순위: ① 코드 키 ② 이름 키(하위호환)
    // 가격이 없으면 반올림된 취득단가를 시장가격처럼 사용하지 않습니다.
    const quote = [code && savedPrices[code], savedPrices[nn], savedPrices[h.name]]
      .map(Number).find(price => Number.isFinite(price) && price > 0);
    const isUsd = currency === 'USD';
    const usdValuation = isUsd && typeof _portfolioUsdValuationFor === 'function'
      ? _portfolioUsdValuationFor(code, quote) : null;
    const fxRate = isUsd ? (usdValuation?.rate || 0) : currency !== 'KRW' ? (exchangeRates[currency] || 0) : 1;
    const hasFx = currency !== 'KRW' && Number.isFinite(fxRate) && fxRate > 0;
    const usdMarket = String(ep?.market || '').trim().toUpperCase();
    const usdMarketValid = ['US','USA','NYSE','NASDAQ','AMEX','OTC'].includes(usdMarket);
    const usdQuoteVerified = isUsd && usdMarketValid && !!usdValuation;
    const usdValuationMissing = isUsd && (!usdQuoteVerified || !hasFx);
    const hasVerifiedQuote = quote !== undefined && !usdValuationMissing;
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
  (operating||(typeof _operatingManaged734_==='function'&&_operatingManaged734_()?[]:computeRows(rawHoldings))).forEach(r => rows.push(r));
}
