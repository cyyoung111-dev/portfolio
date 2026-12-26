// ── 거래이력 HTML 빌더 (data.js에서 이동)
let _tradeNameFilterTimer = null;
let _tradeNameComposing = false;

function _tradeNameInputIsComposing(evt) {
  return !!(_tradeNameComposing || evt?.isComposing || evt?.inputType === 'insertCompositionText');
}

function _scheduleTradeNameFilterRender(el) {
  clearTimeout(_tradeNameFilterTimer);
  const caretStart = Number.isFinite(el?.selectionStart) ? el.selectionStart : null;
  const caretEnd = Number.isFinite(el?.selectionEnd) ? el.selectionEnd : caretStart;
  _tradeNameFilterTimer = setTimeout(() => {
    if (_tradeNameComposing) return;
    renderView(true);
    const inp = document.getElementById('tradeNameFilter');
    if (inp) {
      const v = inp.value;
      const start = caretStart === null ? v.length : Math.min(caretStart, v.length);
      const end = caretEnd === null ? start : Math.min(caretEnd, v.length);
      inp.focus();
      inp.setSelectionRange(start, end);
    }
  }, 260);
}

function tradeFilterNameInput(el, evt) {
  _tradeFilter.name = el?.value || '';
  clearTimeout(_tradeNameFilterTimer);
  if (_tradeNameInputIsComposing(evt)) return;
  _scheduleTradeNameFilterRender(el);
}

function tradeFilterNameCompStart() {
  _tradeNameComposing = true;
  clearTimeout(_tradeNameFilterTimer);
}
function tradeFilterNameCompEnd(el) {
  _tradeNameComposing = false;
  // 일부 한글 IME는 compositionend 직후 input 이벤트에서 최종 문자열을 확정한다.
  // 다음 tick에 값을 다시 읽어 렌더링하면 조합 중 DOM 교체로 "증권"이 "중구ㅓ니"처럼
  // 깨지는 현상을 피할 수 있다.
  setTimeout(() => {
    _tradeFilter.name = el?.value || '';
    _scheduleTradeNameFilterRender(el);
  }, 0);
}

function _buildTradesSummaryHTML() {
  const { totalPnl: realizedPnl, totalCost: realizedCost, pct: realizedPct, issues=[] } = calcRealizedPnl();
  const holdingCount = rawTrades.filter(t => t.tradeType === 'buy').length;
  const sellCount    = rawTrades.filter(t => t.tradeType === 'sell').length;
  const pC = realizedPnl >= 0 ? 'var(--green)' : 'var(--red)';
  const pS = realizedPnl >= 0 ? '+' : '';
  return `${issues.length?'<p role="status" style="color:var(--amber)">원장 정합성 미확인 '+issues.length+'건 · 확인된 거래만 집계 (전체 확정 아님)</p>':''}
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:12px;min-width:0;overflow-x:auto">
      <div class="trade-stat-card">
        <div class="trade-stat-label">전체 거래</div>
        <div class="trade-stat-value">${rawTrades.length}<span class="txt-70-400">건</span></div>
      </div>
      <div class="trade-stat-card">
        <div class="trade-stat-label">매수 건수</div>
        <div class="trade-stat-value">${holdingCount}<span class="txt-70-400">건</span></div>
      </div>
      <div class="trade-stat-card">
        <div class="trade-stat-label">매도 건수</div>
        <div class="trade-stat-value">${sellCount}<span class="txt-70-400">건</span></div>
      </div>
      <div class="trade-stat-card">
        <div class="trade-stat-label">실현손익</div>
        <div class="trade-stat-value" style="color:${pC}">${pS}${Math.round(realizedPnl).toLocaleString()}</div>
      </div>
      <div class="trade-stat-card">
        <div class="trade-stat-label">수익률</div>
        <div class="trade-stat-value" style="color:${pC}">${pS}${realizedPct.toFixed(1)}<span class="txt-70-400">%</span></div>
      </div>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px">
      <div class="txt-muted-68">(단위:원)</div>
      <div></div>
    </div>`;
}

// Historical imports may contain a nonempty but impossible calendar day.
 // Repair it using the existing ledger date normalizer, without changing
 // otherwise valid legacy dotted/slashed dates or writing any record.
function _tradeRepairDateIsValid(value) {
  const day = _portfolioTradeDateKey(value);
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [year, month, date] = day.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === date;
}

function _getTradesMissingDate() {
  return rawTrades.filter(t => t && !_tradeRepairDateIsValid(_portfolioTradeDateKey(t.date)));
}

function _buildTradeDateRepairHTML() {
  const missing = _getTradesMissingDate();
  if (missing.length === 0) return '';
  const defaultDate = (typeof _kstTodayStr === 'function') ? _kstTodayStr() : '';
  return `
    <div id="tradeDateRepair" style="background:var(--c-red-08);border:1px solid var(--c-red-30);border-radius:10px;padding:10px 12px;margin-bottom:10px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div>
          <div style="font-size:var(--type-body);font-weight:650;color:var(--red-lt)">⚠️ 날짜 누락·오류 거래 ${missing.length}건</div>
          <div style="font-size:.66rem;color:var(--muted);margin-top:2px">실현손익·스냅샷 원가 계산이 날짜순 정렬에 의존하므로 날짜를 보정해주세요.</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <input type="date" id="tradeMissingDateInput" value="${_escapeHtml(defaultDate)}"
            style="background:var(--s2);border:1px solid var(--border);border-radius:var(--ui-command-radius,var(--radius-control));padding:5px 8px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))">
          <button data-trade-action="select-missing-dates" class="btn-outline-sm">날짜 누락·오류 선택</button>
          <button data-trade-action="fill-missing-dates" class="btn-danger">날짜 일괄 지정</button>
        </div>
      </div>
    </div>`;
}

// 거래표 정렬/필터와 무관하게 전체 원장을 날짜순으로 계산합니다.
// 화면이 최신순이면 매도행이 매수행보다 먼저 렌더링되어 원가 0으로 계산되던 문제를 방지합니다.
function _tradeIsUsdUs(t, code) {
  const byCode = code && typeof getEPByCode === 'function' ? getEPByCode(code) : null;
  const ep = byCode || (typeof getEP === 'function' ? getEP(t.name) : null);
  return String(ep?.currency || '').trim().toUpperCase() === 'USD'
    && ['US','USA','NYSE','NASDAQ','AMEX','OTC'].includes(String(ep?.market || '').trim().toUpperCase());
}
function _tradeExecutionFxVerified(t) {
  const usd = Number(t.priceRaw), fx = Number(t.fxRateAtBuy), krw = Number(t.price);
  return [usd,fx,krw].every(v=>Number.isFinite(v) && v>0) && Math.abs(Math.round(usd*fx)-krw)<0.000001;
}
function _buildTradeRealizedContext(trades) {
  const positions = Object.create(null);
  const usdByTrade = new Set();
  const keyByTrade = new Map();
  const codesByName = typeof _portfolioTradeCodesByName === 'function' ? _portfolioTradeCodesByName(trades || []) : null;
  const realizedByTrade = new Map();
  // Match the portfolio holdings/realized reducer: historical trade imports
  // may contain YYYY.M.D or YYYY/M/D and cannot be sorted as raw strings.
  const shared=typeof _portfolioReduceLedger==='function'?_portfolioReduceLedger(trades):null;
  const sorted=shared?shared.trades.filter(t=>!shared.blocked.has(shared.key(t))):[...(trades||[])].sort((a,b)=>_portfolioTradeDateKey(a.date).localeCompare(_portfolioTradeDateKey(b.date)));
  sorted.forEach(t => {
    const code = codesByName && typeof _portfolioTradeCode === 'function' ? _portfolioTradeCode(t,codesByName) : String(t.code || '');
    const isUsd = typeof _tradeIsUsdUs === 'function' && _tradeIsUsdUs(t,code);
    const key = code ? JSON.stringify([isUsd?'USD':'KRW',t.acct||'',code]) : String(t.acct||'')+'||'+String(t.name||'');
    keyByTrade.set(t,key);
    if (isUsd) usdByTrade.add(t);
    if (!positions[key]) positions[key] = { qty: 0, totalCost: 0, usdCost: 0, usdVerified:true, krwVerified:true, fxVerified:true };
    const position = positions[key];
    if (t.tradeType === 'buy') {
      const qty = Number(t.qty) || 0;
      const price = Number(t.price) || 0;
      position.qty += qty;
      position.totalCost += qty * price;
      if (isUsd && qty > 0) {
        const raw = Number(t.priceRaw);
        if (Number.isFinite(raw) && raw > 0) position.usdCost += qty*raw;
        else position.usdVerified = false;
        if (!Number.isFinite(price) || !(price > 0)) position.krwVerified = false;
        if (!_tradeExecutionFxVerified(t) || !_tradeRepairDateIsValid(_portfolioTradeDateKey(t.date))) position.fxVerified = false;
        if (!_tradeRepairDateIsValid(_portfolioTradeDateKey(t.date))) position.usdVerified = position.krwVerified = false;
      }
      return;
    }
    // Splits change the per-share acquisition basis but not total cost.
    // Keep the trade-table reducer consistent with calcRealizedPnl() and
    // syncHoldingsFromTrades() when a historical split is edited.
    if (t.tradeType === 'split' || t.tradeType === 'reverse_split') {
      const ratio = Number(t.ratio);
      if (!(ratio > 0) || position.qty <= 0) return;
      position.qty = t.tradeType === 'split'
        ? position.qty * ratio : position.qty / ratio;
      return;
    }
    if (t.tradeType !== 'sell') return;
    const avgCost = position.qty > 0 ? position.totalCost / position.qty : 0;
    const sellQty = Math.min(Number(t.qty) || 0, position.qty);
    const pnl = ((Number(t.price) || 0) - avgCost) * sellQty;
    const pct = avgCost > 0 ? (((Number(t.price) || 0) - avgCost) / avgCost * 100) : null;
    const realized = { pnl, pct, avgCost, sellQty };
    if (isUsd) {
      const requested = Number(t.qty);
      const hasBasisQty = sellQty > 0 && Number.isFinite(requested) && Math.abs(requested-sellQty)<0.0000001 && _tradeRepairDateIsValid(_portfolioTradeDateKey(t.date));
      const factor = hasBasisQty ? sellQty/position.qty : 0;
      const saleUsd = Number(t.priceRaw), saleKrw = Number(t.price);
      const usdAcquisition = hasBasisQty && position.usdVerified && position.usdCost > 0 ? position.usdCost*factor : null;
      const usdProceeds = Number.isFinite(saleUsd) && saleUsd>0 && Number.isFinite(requested) && requested>0 ? saleUsd*requested : null;
      const krwAcquisition = hasBasisQty && position.krwVerified && avgCost>0 ? avgCost*sellQty : null;
      const krwProceeds = Number.isFinite(saleKrw) && saleKrw>0 && Number.isFinite(requested) && requested>0 ? saleKrw*requested : null;
      const usdPnl = usdAcquisition !== null && usdProceeds !== null ? usdProceeds-usdAcquisition : null;
      const krwPnl = krwAcquisition !== null && krwProceeds !== null ? krwProceeds-krwAcquisition : null;
      const executionFx = _tradeExecutionFxVerified(t) ? Number(t.fxRateAtBuy) : null;
      const buyFx = position.fxVerified && usdAcquisition!==null && krwAcquisition!==null ? krwAcquisition/usdAcquisition : null;
      const stock = buyFx!==null && executionFx!==null && usdPnl!==null && krwPnl!==null ? Math.round(usdPnl*buyFx) : null;
      realized.usdSale = {
        usd:{acquisition:usdAcquisition,proceeds:usdProceeds,pnl:usdPnl,pct:usdPnl!==null?usdPnl/usdAcquisition*100:null},
        krw:{acquisition:krwAcquisition,proceeds:krwProceeds,pnl:krwPnl,pct:krwPnl!==null?krwPnl/krwAcquisition*100:null},
        attribution:{stock,fx:stock!==null?Math.round(krwPnl)-stock:null,buyFx,executionFx},
      };
      if (position.qty > 0 && sellQty > 0) position.usdCost *= Math.max(0,1-sellQty/position.qty);
    }
    realizedByTrade.set(t, realized);
    position.qty -= sellQty;
    position.totalCost -= sellQty * avgCost;
    if (position.qty < 0.0001) {
      position.qty = 0;
      position.totalCost = 0;
      position.usdCost = 0;
      position.usdVerified = position.krwVerified = position.fxVerified = true;
    }
  });
  if(shared)for(const t of trades||[]){
    if(t.tradeType!=='sell'||realizedByTrade.has(t)||!shared.blocked.has(shared.key(t)))continue;
    const code=codesByName&&typeof _portfolioTradeCode==='function'?_portfolioTradeCode(t,codesByName):String(t.code||'');
    if(!_tradeIsUsdUs(t,code))continue;
    const n=Number(t.qty),krw=Number(t.price),usd=Number(t.priceRaw);
    const proceeds=v=>Number.isFinite(v)&&v>=0&&n>0?v*n:null;
    const empty=v=>({acquisition:null,proceeds:proceeds(v),pnl:null,pct:null});
    realizedByTrade.set(t,{pnl:null,pct:null,avgCost:null,sellQty:null,usdSale:{usd:empty(usd),krw:empty(krw),attribution:{stock:null,fx:null,buyFx:null,executionFx:null}}});
  }
  const currentAvgByKey = {};
  Object.entries(positions).forEach(([key, position]) => {
    currentAvgByKey[key] = position.qty > 0 ? position.totalCost / position.qty : 0;
  });
  return { realizedByTrade, currentAvgByKey, keyByTrade, usdByTrade };
}

function _renderUsdTradeSale(sale) {
  if (!sale) return '';
  const n=(v,c,signed=false)=>{
    if (!Number.isFinite(v)) return '미확인';
    const sign = v<0?'−':signed && v>0?'+':'';
    return c==='USD' ? sign+'$'+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
      : sign+Math.round(Math.abs(v)).toLocaleString('ko-KR')+'원';
  };
  const pct=v=>Number.isFinite(v)?` (${v>0?'+':''}${v.toFixed(1)}%)`:'';
  const row=(label,k,signed=false)=>`<div class="usd-sale-row"><span>${label}</span>
    <strong>${n(sale.krw[k],'KRW',signed)}${signed?pct(sale.krw.pct):''}</strong>
    <strong>${n(sale.usd[k],'USD',signed)}${signed?pct(sale.usd.pct):''}</strong></div>`;
  const fx=sale.attribution;
  const rate=value=>Number.isFinite(value)?value.toLocaleString('ko-KR',{maximumFractionDigits:6})+'원/USD':'미확인';
  return `<details class="usd-trade-sale" data-trade-no-edit="1" data-tg-no-toggle="1"><summary>매도 실현손익 상세</summary>
    <div class="usd-sale-row usd-sale-head"><span></span><span>원화 · KRW</span><span>달러 · USD</span></div>
    ${row('매도분 원가','acquisition')}${row('매도금액','proceeds')}${row('실현손익','pnl',true)}
    <div class="usd-sale-effects"><span>주가 효과 <strong>${n(fx.stock,'KRW',true)}</strong></span>
    <span>환율 효과 <strong>${n(fx.fx,'KRW',true)}</strong></span></div>
    <small>매입 기준환율 ${rate(fx.buyFx)} · 기록된 매도 환율 ${rate(fx.executionFx)}${fx.stock===null?' · 분해에 필요한 거래 근거 미확인':''}</small>
    <small>미실현 보유손익 및 현금과 별도</small>
    </details>`;
}

// ── 거래이력: 테이블 HTML 생성 (행별 평균단가 계산 포함)

function _buildTradesTableHTML(list) {
  const headerCols = [
    {k:'acct',  label:'계좌',   align:'left',  cls:''},
    {k:'name',  label:'종목명', align:'left',  cls:''},
    {k:null,    label:'구분',   align:'center',cls:''},
    {k:'qty',   label:'수량',   align:'right', cls:''},
    {k:'date',  label:'날짜',   align:'left',  cls:'col-hide-mobile'},
    {k:'price', label:'단가',   align:'right', cls:''},
    {k:null,    label:'손익',   align:'right', cls:''},
    {k:null,    label:'손익분기', align:'right', cls:'col-hide-mobile'},
  ];
  const headerHTML = headerCols.map(col => {
    const clsAttr = col.cls ? ` class="${col.cls}"` : '';
    if (!col.k) return `<th style="padding:9px 10px;text-align:center;font-size:var(--type-caption);font-weight:600;color:var(--muted)"${clsAttr} >${col.label}</th>`;
    const active = _tradeSort.key === col.k;
    const arrow  = active ? (_tradeSort.dir === 1 ? ' ▲' : ' ▼') : ' ⇅';
    const color  = active ? 'color:var(--purple-lt)' : 'color:var(--muted)';
    return `<th${clsAttr}
      data-trade-sort="${col.k}"
      style="padding:9px 10px;text-align:center;font-size:var(--type-caption);font-weight:600;white-space:nowrap;cursor:pointer;user-select:none;${color}">${col.label}<span style="font-size:.60rem;opacity:.7">${arrow}</span></th>`;
  }).join('');

  const tradePnlContext = _buildTradeRealizedContext(rawTrades);
  const rowsHTML = list.map((t) => {
    const tradeId = String(t.id ?? '');
    const tradeIdEsc = _escapeHtml(tradeId);
    const acct = String(t.acct || '');
    const name = String(t.name || '');
    const code = String(t.code || '');
    const memo = String(t.memo || '');
    const mapKey = tradePnlContext.keyByTrade?.get(t) || acct + '||' + name;
    const isUsdTrade = tradePnlContext.usdByTrade?.has(t) === true;
    const isBuy  = t.tradeType === 'buy';
    const isSell = t.tradeType === 'sell';
    const price  = t.price ?? 0;
    const date   = t.date  || '';
    const realized = isSell ? tradePnlContext.realizedByTrade.get(t) : null;
    const pnl = realized?.usdSale ? realized.usdSale.krw.pnl : realized ? realized.pnl : null;
    const pct = realized?.usdSale ? realized.usdSale.krw.pct : realized ? realized.pct : null;
    // ★ 손익분기 단가: 현재 포지션의 평균 매수단가
    const currentAvg = tradePnlContext.currentAvgByKey[mapKey] || 0;
    // 현재가 대비 손익분기까지 남은 %
    const currentPrice = (savedPrices[getCode(name)] || savedPrices[name] || 0);
    const beGap = !isUsdTrade && currentAvg > 0 && currentPrice > 0
      ? ((currentAvg - currentPrice) / currentPrice * 100)
      : null;
    const pC = pnl === null ? '' : pnl >= 0 ? 'var(--green)' : 'var(--red)';
    const pS = pnl === null ? '' : pnl >= 0 ? '+' : '';
    const noDate = !_tradeRepairDateIsValid(date);
    const acctColor = ACCT_COLORS[acct] || 'var(--muted)';
    return `
      <tr data-trade-id="${tradeIdEsc}"${noDate ? ' data-trade-no-date="1"' : ''} style="border-bottom:1px solid var(--border);background:${noDate?'var(--c-red-04)':'transparent'};cursor:pointer">
        <td style="padding:8px 10px;text-align:center;width:36px" data-trade-no-edit="1">
          <input type="checkbox" class="trade-cb trade-check" data-id="${tradeIdEsc}" title="선택"/>
        </td>
        <td style="padding:8px 10px;text-align:left">
          <span class="adot" style="background:${acctColor}" title="${_escapeHtml(acct)}"></span>
          <span style="font-size:.72rem;color:var(--muted)">${_escapeHtml(acct || '-')}</span>
        </td>
        <td style="padding:8px 10px;text-align:left">
          <div style="font-weight:600;font-size:var(--type-body)">${_escapeHtml(name || '-')}</div>
          ${code ? `<span style="display:block;font-size:.65rem;color:var(--muted);margin-top:1px;font-variant-numeric:tabular-nums">${_escapeHtml(code)}</span>` : ''}
          ${memo ? `<div style="font-size:.60rem;color:var(--muted);margin-top:1px">📝 ${_escapeHtml(memo)}</div>` : ''}
        </td>
        <td style="text-align:center">
          <span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:.65rem;font-weight:700;
            background:${isBuy?'var(--c-green2-15)':'var(--c-red-12)'};
            color:${isBuy?'var(--green-lt)':'var(--red-lt)'}">
            ${isBuy?'매수':'매도'}
          </span>
        </td>
        <td style="padding:8px 10px;text-align:right;font-size:var(--type-body);font-variant-numeric:tabular-nums">${(t.qty||0).toLocaleString()}</td>
        <td class="col-hide-mobile" style="padding:8px 10px;text-align:center;font-size:var(--type-body);color:var(--muted);white-space:nowrap">
          ${!noDate ? _escapeHtml(date) : '<span style="color:var(--red-lt);font-size:.60rem">' + (date ? '날짜오류: ' + _escapeHtml(date) : '날짜없음') + '</span>'}
        </td>
        <td style="padding:8px 10px;text-align:right;font-size:var(--type-body);font-variant-numeric:tabular-nums">
          ${price.toLocaleString()}
        </td>
        <td style="padding:8px 10px;text-align:right">
          ${pnl !== null ? `
            <div style="color:${pC};font-weight:600;font-size:var(--type-body);font-variant-numeric:tabular-nums">${pS}${Math.round(pnl).toLocaleString()}</div>
            <div style="font-size:.65rem;color:${pC}">${pS}${pct!==null?pct.toFixed(1):'0.0'}%</div>
          ` : `<span style="color:var(--muted)">${realized?.usdSale ? '미확인' : '-'}</span>`}
          ${realized?.usdSale ? _renderUsdTradeSale(realized.usdSale) : ''}
        </td>
        <td class="col-hide-mobile" style="padding:8px 10px;text-align:right">
          ${isBuy && currentAvg > 0 ? `
            <div style="font-size:.75rem;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums">${Math.round(currentAvg).toLocaleString()}</div>
            ${beGap !== null ? `<div style="font-size:.65rem;color:${beGap > 0 ? 'var(--red-lt)' : 'var(--green)'}">
              ${beGap > 0 ? `+${beGap.toFixed(1)}% 필요` : `${Math.abs(beGap).toFixed(1)}% 여유`}
            </div>` : ''}
          ` : `<span style="color:var(--muted);font-size:.72rem">-</span>`}
        </td>
      </tr>`;
  }).join('');

  return `
    <div style="overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--border);border-radius:10px">
      <table class="tbl-inner-sm">
        <thead>
          <tr style="background:var(--s2);color:var(--muted);border-bottom:1px solid var(--border)">
            <th style="padding:9px 10px;text-align:center;width:36px">
              <input type="checkbox" class="trade-cb" id="tradeCheckAll" title="전체선택"/>
            </th>
            ${headerHTML}
          </tr>
        </thead>
        <tbody>${rowsHTML}</tbody>
      </table>
    </div>
    ${list.length === 0 ? `<div class="empty-msg">필터 결과가 없어요</div>` : ''}`;
}

// ── 거래이력 뷰 (조합자)

// ── views_trades.js
// 거래이력 메인 뷰 (renderTradesView)
// 체크박스 선택·삭제·정렬 헬퍼
// ─────────────────────────────────────────────────────────────

function renderTradesView(area) {
  if(typeof _renderOperatingTrades734_==='function'&&_renderOperatingTrades734_(area,false))return;
  const list     = _getFilteredTrades();
  const acctList = getAcctList();

  area.innerHTML = `
  <div class="p-0-4">
    ${renderTabSyncPanel('trades')}

    <!-- 헤더 -->
    <div style="margin-bottom:14px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <h3 class="h3-section" style="margin:0">📋 거래 관리</h3>
        <div id="tradesHeaderBtns" style="display:flex;gap:6px;flex-wrap:wrap">
          <button data-trade-action="bulk" class="btn-sm btn-gold">📊 일괄 입력</button>
          <button data-trade-action="add-buy" class="btn-sm-purple">📈 매수</button>
          <button data-trade-action="add-sell" class="btn-sm btn-sell">📉 매도</button>
        </div>
      </div>
      <p class="mt-3-muted-72">매수·매도 전체 기록 · 행 클릭으로 수정 · 체크박스로 선택 삭제</p>
    </div>

    <!-- 요약 카드 -->
    ${_buildTradesSummaryHTML()}
    ${_buildTradeDateRepairHTML()}

    <!-- 필터 바 -->
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
      <input id="tradeNameFilter" type="text" placeholder="종목 검색..." value="${_escapeHtml(_tradeFilter.name||'')}"
        data-trade-filter="name"
        style="flex:1;min-width:80px;background:var(--s2);border:1px solid var(--border);border-radius:var(--ui-command-radius,var(--radius-control));padding:5px 9px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))">
      <select data-trade-filter="acct"
        style="background:var(--s2);border:1px solid var(--border);border-radius:var(--ui-command-radius,var(--radius-control));padding:5px 8px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))">
        <option value="">전체 계좌</option>
        ${acctList.filter(a=>a!=='합계').map(a=>`<option value="${_escapeHtml(a)}"${_tradeFilter.acct===a?' selected':''}>${_escapeHtml(a)}</option>`).join('')}
      </select>
      <div style="display:flex;gap:4px">
        ${['all','buy','sell'].map(t=>`
          <button data-trade-type="${t}"
            class="btn-sort-toggle${_tradeFilter.type===t?' active':''}">${t==='all'?'전체':t==='buy'?'매수':'매도'}</button>
        `).join('')}
      </div>
    </div>

    <!-- 선택 액션바 -->
    <div id="tradeSelBar" style="display:none;align-items:center;justify-content:space-between;padding:6px 10px;background:var(--c-amber-08);border:1px solid var(--c-amber-30);border-radius:8px;margin-bottom:8px">
      <span id="tradeSelCount" style="font-size:var(--type-body);font-weight:600;color:var(--gold)">0건 선택됨</span>
      <div class="flex-gap6" style="flex-wrap:wrap">
        <button data-trade-action="select-all" class="btn-outline-sm">전체선택</button>
        <button data-trade-action="select-none" class="btn-outline-sm">선택해제</button>
        <!-- ★ [계좌별 taxType] 일괄 계좌 변경 -->
        <select id="tradeBulkAcctSelect" style="background:var(--s2);border:1px solid var(--border);border-radius:var(--ui-command-radius,var(--radius-control));padding:4px 8px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))">
          <option value="">계좌 변경...</option>
          ${getAcctList().filter(a=>a!=='전체').map(a=>`<option value="${_escapeHtml(a)}">${_escapeHtml(a)}</option>`).join('')}
        </select>
        <button data-trade-action="change-acct" class="btn-purple-sm">계좌 변경</button>
        <button data-trade-action="delete-selected" class="btn-danger">🗑 선택 삭제</button>
      </div>
    </div>

    <!-- 거래 테이블 -->
    ${_buildTradesTableHTML(list)}
  </div>`;

  _bindTradesViewEvents(area);
  // 액션바 초기 상태 반영
  _updateTradeSelBar();
}


function _bindTradesViewEvents(area) {
  if (!area || area._tradesDelegatedBound) return;
  area._tradesDelegatedBound = true;

  area.addEventListener('click', function(e) {
    const sort = e.target.closest('[data-trade-sort]');
    if (sort && area.contains(sort)) {
      tradeSetSort(sort.dataset.tradeSort);
      return;
    }

    const typeBtn = e.target.closest('[data-trade-type]');
    if (typeBtn && area.contains(typeBtn)) {
      _tradeFilter.type = typeBtn.dataset.tradeType || 'all';
      renderView();
      return;
    }

    const actionBtn = e.target.closest('[data-trade-action]');
    if (actionBtn && area.contains(actionBtn)) {
      const action = actionBtn.dataset.tradeAction;
      if (action === 'bulk' && typeof openBulkImport === 'function') openBulkImport();
      else if (action === 'add-buy' && typeof openAddTrade === 'function') openAddTrade(null, 'buy');
      else if (action === 'add-sell' && typeof openAddTrade === 'function') openAddTrade(null, 'sell');
      else if (action === 'select-all') tradeToggleAll(true);
      else if (action === 'select-none') tradeToggleAll(false);
      else if (action === 'delete-selected') deleteSelectedTrades();
      // ★ [계좌별 taxType] 일괄 계좌 변경
      else if (action === 'change-acct')   changeSelectedTradesAcct();
      else if (action === 'select-missing-dates') tradeSelectMissingDateRows();
      else if (action === 'fill-missing-dates') tradeFillMissingDates();
      return;
    }

    if (e.target.closest('[data-trade-no-edit]')) return;
    const row = e.target.closest('tr[data-trade-id]');
    if (row && area.contains(row) && row.dataset.tradeId) editTrade(row.dataset.tradeId);
  });

  area.addEventListener('change', function(e) {
    if (e.target.id === 'tradeCheckAll') {
      tradeToggleAll(e.target.checked);
      return;
    }
    if (e.target.classList?.contains('trade-check')) {
      tradeCheckChange();
      return;
    }
    if (e.target.dataset?.tradeFilter === 'acct') {
      _tradeFilter.acct = e.target.value;
      renderView();
    }
  });

  area.addEventListener('input', function(e) {
    if (e.target.dataset?.tradeFilter === 'name') tradeFilterNameInput(e.target, e);
  });

  area.addEventListener('compositionstart', function(e) {
    if (e.target.dataset?.tradeFilter === 'name') tradeFilterNameCompStart();
  });

  area.addEventListener('compositionend', function(e) {
    if (e.target.dataset?.tradeFilter === 'name') tradeFilterNameCompEnd(e.target);
  });
}

// ── 체크박스·정렬·삭제 ──────────────────────────────────────────

function tradeSetSort(key) {
  if (_tradeSort.key === key) {
    _tradeSort.dir *= -1;
  } else {
    _tradeSort.key = key;
    _tradeSort.dir = key === 'date' ? -1 : 1;
  }
  renderView();
}

function tradeCheckChange() {
  _updateTradeSelBar();
  const all     = document.querySelectorAll('.trade-check');
  const checked = document.querySelectorAll('.trade-check:checked');
  const allCb   = $el('tradeCheckAll');
  if (allCb) allCb.checked = all.length > 0 && all.length === checked.length;
  all.forEach(cb => {
    const row = cb.closest('tr');
    if (row) row.classList.toggle('selected', cb.checked);
  });
}

function tradeToggleAll(checked) {
  document.querySelectorAll('.trade-check').forEach(cb => {
    cb.checked = checked;
    const row = cb.closest('tr');
    if (row) row.classList.toggle('selected', checked);
  });
  _updateTradeSelBar();
}

function tradeSelectMissingDateRows() {
  document.querySelectorAll('.trade-check').forEach(cb => {
    const row = cb.closest('tr');
    const checked = !!row?.dataset?.tradeNoDate;
    cb.checked = checked;
    if (row) row.classList.toggle('selected', checked);
  });
  _updateTradeSelBar();
}

function tradeFillMissingDates() {
  const date = String($el('tradeMissingDateInput')?.value || '').trim();
  if (!_tradeRepairDateIsValid(date)) {
    showToast('실제 존재하는 날짜를 선택해주세요', 'warn');
    return;
  }
  const checkedIds = [...document.querySelectorAll('.trade-check:checked')]
    .map(cb => String(cb.dataset.id || ''))
    .filter(Boolean);
  const checkedSet = new Set(checkedIds);
  const missing = _getTradesMissingDate();
  const targets = checkedSet.size > 0
    ? missing.filter(t => checkedSet.has(String(t.id ?? '')))
    : missing;
  if (targets.length === 0) {
    showToast('날짜를 지정할 거래가 없습니다', 'warn');
    return;
  }
  if (targets.length > 1) {
    const scope = checkedSet.size > 0 ? '선택한 날짜 누락·오류 거래' : '모든 날짜 누락·오류 거래';
    if (!confirm(`${scope} ${targets.length}건의 날짜를 ${date}로 일괄 지정할까요?`)) return;
  }
  const selected=new Set(targets);
  const proposed=rawTrades.map(t=>selected.has(t)?{...t,date}:t);
  if(typeof _portfolioPreflightTradeProposal734_==='function'&&!_portfolioPreflightTradeProposal734_(proposed).ok){
    showToast('날짜 변경 후 원장이 정합하지 않아 원본을 유지합니다.', 'warn');return;
  }
  targets.forEach(t => { t.date = date; });
  if(_commitTrades()===false)return;
  showToast(`날짜 누락·오류 거래 ${targets.length}건에 ${date}를 지정했습니다`, 'ok');
}

function _updateTradeSelBar() {
  const checked = document.querySelectorAll('.trade-check:checked');
  const bar = $el('tradeSelBar');
  const cnt = $el('tradeSelCount');
  if (!bar) return;
  if (checked.length > 0) {
    bar.style.display = 'flex';
    if (cnt) cnt.textContent = checked.length + '건 선택됨';
  } else {
    bar.style.display = 'none';
  }
}

function deleteSelectedTrades() {
  const checked = document.querySelectorAll('.trade-check:checked');
  if (checked.length === 0) { showToast('삭제할 항목을 선택해주세요', 'warn'); return; }
  const ids = [...checked].map(cb => String(cb.dataset.id)).filter(id => id && id !== 'undefined');
  if (ids.length === 0) { showToast('선택 항목의 ID를 읽을 수 없어요. 페이지를 새로고침 후 다시 시도해보세요.', 'error'); return; }
  if (!confirm(`선택한 ${ids.length}건을 삭제할까요?`)) return;
  const idSet  = new Set(ids);
  const before = rawTrades.length;
  // The v2 ledger rejects undeclared deletion. Carry the *actual* removed
  // server row IDs through the local-save journal; do not infer deletions
  // from a partially loaded browser ledger.
  const removedTrades = rawTrades.filter(t => t?.id != null && idSet.has(String(t.id)));
  const deletedFrom = removedTrades
    .map(t => _portfolioTradeDateKey(t.date))
    .filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort()[0] || '';
  const remaining=rawTrades.filter(t=>!idSet.has(String(t?.id??'')));
  if(typeof _portfolioPreflightTradeProposal734_==='function'&&!_portfolioPreflightTradeProposal734_(remaining).ok){
    showToast('삭제 후 원장이 정합하지 않아 기존 거래를 유지합니다.', 'warn');return;
  }
  for (let i = rawTrades.length - 1; i >= 0; i--) {
    const rid = rawTrades[i].id != null ? String(rawTrades[i].id) : null;
    if (rid && idSet.has(rid)) rawTrades.splice(i, 1);
  }
  const deleted = before - rawTrades.length;
  if (deleted === 0) {
    showToast('삭제된 항목이 없어요. 페이지를 새로고침 후 다시 시도해보세요.', 'warn');
    return;
  }
  _commitTrades({
    deletedTradeIds: removedTrades.map(t => String(t.id)),
    allowEmptyTradeSync: before > 0 && rawTrades.length === 0,
    emptyTradeSyncFrom: before > 0 && rawTrades.length === 0 ? deletedFrom : ''
  });
}

// A multi-row account transfer changes both source and destination holdings.
// Validate the complete resulting timeline BEFORE mutating the live ledger;
// checking one row at a time can reject valid paired transfers or overlook a
// later sale in the account the buy was moved FROM.
function _validateTradeBulkAccountTransfer(trades, ids, targetAcct) {
  if (!Array.isArray(trades) || !(ids instanceof Set) || ids.size === 0 || !targetAcct)
    return {ok:false,reason:'INVALID_SELECTION'};
  const matched=new Set(), affected=new Set();
  const proposed=trades.map(t => {
    const id=t?.id!=null?String(t.id):'';
    if(!ids.has(id))return t;
    if(matched.has(id))return t; // duplicated server IDs fail below
    matched.add(id);
    affected.add(String(t.acct||'')+'||'+String(t.name||''));
    affected.add(String(targetAcct)+'||'+String(t.name||''));
    return {...t,acct:targetAcct};
  });
  if(matched.size!==ids.size ||
      trades.filter(t=>ids.has(String(t?.id||''))).length!==ids.size)
    return {ok:false,reason:'SELECTED_IDS_STALE_OR_DUPLICATE'};
  for(const key of affected){
    let balance=0;
    const ordered=proposed.map((t,index)=>({t,index}))
      .filter(({t})=>String(t.acct||'')+'||'+String(t.name||'')===key)
      .sort((a,b)=>String(_portfolioTradeDateKey(a.t.date)||'')
        .localeCompare(String(_portfolioTradeDateKey(b.t.date)||''))||a.index-b.index);
    for(const {t} of ordered){
      const day=String(_portfolioTradeDateKey(t.date)||'');
      const amount=Number(t.qty), ratio=Number(t.ratio);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day))
        return {ok:false,reason:'INVALID_DATE',day};
      if(t.tradeType==='buy'){
        if(!Number.isFinite(amount)||amount<=0)
          return {ok:false,reason:'INVALID_BUY',day};
        balance+=amount;
      }else if(t.tradeType==='sell'){
        if(!Number.isFinite(amount)||amount<=0||amount>balance+1e-8)
          return {ok:false,reason:'OVERSOLD_AFTER_ACCOUNT_TRANSFER',day};
        balance-=amount;
      }else if(t.tradeType==='split'||t.tradeType==='reverse_split'){
        if(!Number.isFinite(ratio)||ratio<=0||balance<=0)
          return {ok:false,reason:'INVALID_CORPORATE_ACTION',day};
        balance=t.tradeType==='split'?balance*ratio:balance/ratio;
      }else return {ok:false,reason:'UNKNOWN_TRADE_TYPE',day};
      if(!Number.isFinite(balance)||balance< -1e-8)
        return {ok:false,reason:'INVALID_BALANCE',day};
    }
  }
  const changed=proposed.filter((t,index)=>t!==trades[index] &&
    t.acct!==trades[index].acct).length;
  return {ok:true,changed,proposed};
}

// ★ [계좌별 taxType] 선택된 거래이력 계좌 일괄 변경
function changeSelectedTradesAcct() {
  const newAcct = $el('tradeBulkAcctSelect')?.value || '';
  if (!newAcct) { showToast('변경할 계좌를 선택해주세요', 'warn'); return; }
  const checked = document.querySelectorAll('.trade-check:checked');
  if (checked.length === 0) { showToast('계좌를 변경할 거래를 선택해주세요', 'warn'); return; }
  const ids = [...checked].map(cb => String(cb.dataset.id))
    .filter(id => id && id !== 'undefined');
  if (ids.length!==checked.length || new Set(ids).size!==ids.length) {
    showToast('선택한 거래 ID가 유효하지 않습니다. 새로고침 후 다시 선택해주세요.', 'error');
    return;
  }
  const proposal=_validateTradeBulkAccountTransfer(rawTrades,new Set(ids),newAcct);
  if(!proposal.ok){
    showToast('계좌 변경을 중단했습니다: '+(proposal.day||proposal.reason)
      +' 거래 이후 보유수량 또는 원본 ID를 확인해주세요.', 'error');
    return;
  }
  if(proposal.changed===0){showToast('변경할 거래가 없습니다', 'warn');return;}
  if (!confirm(`선택한 ${proposal.changed}건의 계좌를 "${newAcct}"(으)로 변경할까요?`)) return;
  // Assign only after full validation and confirmation. A successful
  // remote ledger commit still requires the normal v2 CAS + receipt readback.
  if(typeof _portfolioPreflightTradeProposal734_==='function'&&!_portfolioPreflightTradeProposal734_(proposal.proposed).ok){
    showToast('계좌 변경 후 원장이 정합하지 않아 기존 거래를 유지합니다.', 'warn');return;
  }
  rawTrades.splice(0,rawTrades.length,...proposal.proposed.map((t,index)=>
    t!==rawTrades[index] && t.acct!==rawTrades[index].acct &&
    typeof getAccountId==='function'
      ?{...t,accountId:getAccountId(newAcct)}:t));
  if(_commitTrades()===false)return;
  showToast(`${proposal.changed}건 화면 반영 · 서버 저장 확인 중`, 'info');
}
