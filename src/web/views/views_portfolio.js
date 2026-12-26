// ════════════════════════════════════════════════════════════════
//  views_portfolio.js — 포트폴리오 뷰 (계좌별·섹터별·종목별 합산·도넛)
//  의존: data.js, views_table.js
// ════════════════════════════════════════════════════════════════

// _fBtnClass → core_ui.js에서 제공

// ── ETF 이름 패턴 판별 공통 함수 (renderAcctView · renderDonut 공용)
const ETF_PREFIXES = ['KODEX','TIGER','ACE','TIME','SOL','KBSTAR','HANARO','ARIRANG','PLUS','RISE'];
function isEtfByName(name) {
  return ETF_PREFIXES.some(p => name.startsWith(p));
}

// ── 계좌별 + 종류별 뷰
let acctFilter = '전체';
let typeFilter = '전체';
let _donutModelCache = { key: '', model: null };
let _acctEnrichedCache = { key: '', data: [] };
let _mergeListCache = { key: '', list: [] };

// Filter layout preference is deliberately distinct from the financial
// ACCT_ORDER master; GAS restore and trading/valuation are unaffected.
const ACCT_FILTER_DISPLAY_ORDER_KEY = 'pf_ui_acct_filter_order_v1';
const _acctSavedUiOrder = typeof lsGet === 'function' ? lsGet(ACCT_FILTER_DISPLAY_ORDER_KEY, []) : [];
let _acctUiOrder = Array.isArray(_acctSavedUiOrder)
  ? _acctSavedUiOrder.filter(item => typeof item === 'string' && item !== '전체')
  : [];
let _acctOrderEditorOpen = false;

function _orderedAcctFilters() {
  const op=typeof _operatingReadContext734_==='function'?_operatingReadContext734_():null;
  const accountSource=op?op.state==='verified'?op.accountRows.map(r=>r.account):[]:ACCT_ORDER;
  const names = [...new Set(accountSource.filter(name => typeof name === 'string' && name && name !== '전체'))];
  const prioritized = [...new Set(_acctUiOrder)].filter(name => names.includes(name));
  return [...prioritized, ...names.filter(name => !prioritized.includes(name))];
}

function _acctRerenderFilters() {
  const priorScroll = typeof document !== 'undefined' ? (document.querySelector?.('.acct-filter-track')?.scrollLeft || 0) : 0;
  // A layout-only preference is not part of the financial data hash.
  renderView(true);
  const track = typeof document !== 'undefined' ? document.querySelector?.('.acct-filter-track') : null;
  if (track) track.scrollLeft = priorScroll;
}

function toggleAcctFilterOrderEditor() {
  _acctOrderEditorOpen = !_acctOrderEditorOpen;
  _acctRerenderFilters();
}

function moveAcctFilterOrder(name, direction) {
  if (direction !== -1 && direction !== 1) return;
  const names = _orderedAcctFilters();
  const idx = names.indexOf(name);
  const next = idx + direction;
  if (idx < 0 || next < 0 || next >= names.length) return;
  [names[idx], names[next]] = [names[next], names[idx]];
  _acctUiOrder = names;
  lsSave(ACCT_FILTER_DISPLAY_ORDER_KEY, names);
  _acctRerenderFilters();
}

function resetAcctFilterOrder() {
  _acctUiOrder = [];
  lsRemove(ACCT_FILTER_DISPLAY_ORDER_KEY);
  _acctRerenderFilters();
}

function _portfolioDataKey() {
  // Row counts and lastUpdated alone are not a revision: editing an old trade,
  // changing a price, or reclassifying an asset can preserve all five values.
  // Cache only remains valid while the actual displayed inputs are unchanged.
  return JSON.stringify([
    lastUpdated || '',
    rows.map(r => [
      r.acct, r.name, r.code, r.type, r.sector, r.fund,
      r.taxType, (typeof getAcctTaxType === 'function' ? getAcctTaxType(r.acct) : ''),
      r.qty, r.price, r.cost, r.costAmt, r.evalAmt, r.pnl, r.pct,
      r.currency, r.priceUnverified, r.usdMarketVerified, r.usdAmounts, r.usdEffects, r.usdEffectsReason, r.usdFxDate, r.usdQuoteDate
    ]),
    EDITABLE_PRICES.map(ep => [ep.name, ep.code, ep.assetType, ep.type]),
  ]);
}

// Shared category contract for the account table and its donut chart.
function _portfolioAssetType(row) {
  if(row.storedKrw&&['주식','ETF','펀드','TDF'].includes(row.type))return row.type;
  const ep = getEP(row.name);
  // getEPType(null,null) defaults to '주식', hiding ETF/FUND/TDF fallback.
  if (ep && (ep.assetType || ep.type)) return getEPType(ep, null);
  if (row.type === 'ETF' || row.type === '펀드' || row.type === 'TDF') return row.type;
  if (!row.fund && isEtfByName(row.name)) return 'ETF';
  return '주식';
}

function renderAcctView(area) {
  const accts = _orderedAcctFilters();
  if(acctFilter!=='전체'&&!accts.includes(acctFilter))acctFilter='전체';
  const acctOpts = ['전체', ...accts].map(a => {
    // Broker is displayed as two short lines; subtype (IRP/ISA) gets a third.
    // The unmodified account key is used for all filtering and calculations.
    const parts = /^(.+?)\s*\((연금|IRP|ISA)\)$/.exec(a);
    const broker = parts ? parts[1] : a;
    const brokerLabel = broker === '미래에셋'
      ? '<span class="acct-filter-name">미래</span><span class="acct-filter-name">에셋</span>'
      : `<span class="acct-filter-name">${_escapeHtml(broker)}</span>`;
    const label = a === '전체'
      ? '<span class="acct-filter-name">전체</span>'
      : brokerLabel + (parts ? `<span class="acct-filter-type">(${_escapeHtml(parts[2])})</span>` : '');
    return `<button type="button" data-portfolio-action="acct-filter" data-value="${_escapeHtml(a)}" aria-label="${_escapeHtml(a)}" aria-pressed="${acctFilter===a}" class="${_fBtnClass(acctFilter===a)} acct-filter-btn${parts || broker==='미래에셋' ? ' is-multiline' : ''}">${label}</button>`;
  }).join('');
  const orderItems = _acctOrderEditorOpen ? `<div class="acct-order-editor" role="group" aria-label="계좌 표시 순서 편집">
    <div class="acct-order-editor-head"><span>표시 순서</span>
      <button type="button" data-portfolio-action="acct-order-reset" class="acct-order-reset">기본 순서</button>
    </div>
    <div class="acct-order-list">${accts.map((a,i) => `<div class="acct-order-item">
      <span class="acct-order-name">${_escapeHtml(a)}</span>
      <button type="button" data-portfolio-action="acct-order-up" data-value="${_escapeHtml(a)}" aria-label="${_escapeHtml(a)} 위로 이동" ${i===0?'disabled':''}>↑</button>
      <button type="button" data-portfolio-action="acct-order-down" data-value="${_escapeHtml(a)}" aria-label="${_escapeHtml(a)} 아래로 이동" ${i===accts.length-1?'disabled':''}>↓</button>
    </div>`).join('')}</div>
    <div class="acct-order-help">이 기기에서 표시 순서만 변경되며 보유 데이터는 변경되지 않습니다.</div>
  </div>` : '';

  // ★ [계좌별 taxType] 종류 필터 = 자산 종류만 (ISA/IRP/연금은 계좌 구분으로 이동)
  const typeList = ['전체','주식','ETF','펀드','TDF'];
  const typeOpts = typeList.map(t =>
    `<button data-portfolio-action="type-filter" data-value="${_escapeHtml(t)}" class="${_fBtnClass(typeFilter===t)}">${_escapeHtml(t)}</button>`).join('');

  let html = `<div data-view-section="acct"><div class="acct-filter-controls">
    <section class="acct-filter-group" aria-label="계좌 필터">
      <div class="acct-filter-heading">
        <span class="txt-muted-72">🏦 계좌</span>
        <button type="button" class="acct-order-trigger" data-portfolio-action="acct-order-toggle" aria-expanded="${_acctOrderEditorOpen}">${_acctOrderEditorOpen ? '순서 편집 닫기' : '순서 편집'}</button>
      </div>
      <div class="acct-filter-track" role="group" aria-label="계좌 선택" style="--acct-filter-count:${accts.length+1}">${acctOpts}</div>
    </section>
    ${orderItems}
    <section class="acct-type-filter-group" aria-label="자산 종류 필터">
      <div class="acct-type-filter-heading"><span class="txt-muted-72">📂 종류</span></div>
      <div class="acct-type-filter-options flex-wrap-gap4" role="group" aria-label="자산 종류 선택">${typeOpts}</div>
    </section>
  </div>`;

  const acctDataKey = _portfolioDataKey();
  if (_acctEnrichedCache.key !== acctDataKey) {
    _acctEnrichedCache = {
      key: acctDataKey,
      data: rows.map(r => ({...r, classType: _portfolioAssetType(r)}))
    };
  }
  const enriched = _acctEnrichedCache.data;
  let data = acctFilter === '전체' ? enriched : enriched.filter(r => r.acct === acctFilter);
  data = typeFilter === '전체' ? data : data.filter(r => r.classType === typeFilter);

  const tableId = 'tbl_acct';
  window._tableData.set(tableId, data);
  window._tableExtra.set(tableId, null);
  html += `<div id="tc_${tableId}">${buildTableInner(data, tableId, null)}</div></div>`;
  area.innerHTML = html;
}
function setAcctFilter(f) {
  const priorScroll = typeof document !== 'undefined' ? (document.querySelector?.('.acct-filter-track')?.scrollLeft || 0) : 0;
  acctFilter = f;
  renderView();
  const track = typeof document !== 'undefined' ? document.querySelector?.('.acct-filter-track') : null;
  if (track) track.scrollLeft = priorScroll;
  renderDonut();
}
function setTypeFilter(f) { typeFilter = f; renderView(); renderDonut(); }

function _portfolioInstrumentKey734_(r){return JSON.stringify([r.code||r.name,r.currency||'UNKNOWN']);}
function _portfolioRowVerified734_(r){return r.priceUnverified!==true;}
function _portfolioVerifiedLabel734_(r){return r.name+(r.code?' · '+r.code:'')+(r.currency&&r.currency!=='KRW'?' '+r.currency:'');}
// ── 섹터별 뷰
function renderSectorView(area) {
  const sectors = {};
  rows.forEach(r => {
    const s = r.sector || '기타';
    if (!sectors[s]) sectors[s] = { rows:[], eval:0, cost:0, names:new Set() };
    sectors[s].rows.push(r); if(_portfolioRowVerified734_(r)){sectors[s].eval+=r.evalAmt;sectors[s].cost+=r.costAmt;}
    sectors[s].names.add(r.name);
  });

  let html = `<div class="sector-grid">`;
  Object.entries(sectors).sort((a,b) => b[1].eval - a[1].eval).forEach(([sec, d]) => {
    const pnl = d.eval - d.cost, pct = d.cost > 0 ? pnl/d.cost*100 : 0;
    const unknown=d.rows.filter(r=>!_portfolioRowVerified734_(r));
    const pC = pColor(pnl), pS = pSign(pnl);
    const color = SECTOR_COLORS[sec] || 'var(--muted)';
    const uniqueNames = new Set(d.rows.map(r => r.name));
    html += `<div class="sector-card">
      <div class="sector-hdr" style="border-left:3px solid ${color};flex-wrap:wrap;gap:6px">
        <h4 style="color:${color}">${sec} <span style="color:var(--muted);font-size:.72rem;font-weight:400">${d.names.size}종목</span></h4>
        <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
          <div class="td-right"><div class="lbl-62-muted">확인 평가금액</div><div class="sval">${fmt(d.eval)}</div>${unknown.length?'<small>미확인 '+unknown.length+'행 · 참고 원가 '+fmt(unknown.reduce((n,r)=>n+r.costAmt,0))+'</small>':''}</div>
          <div class="td-right"><div class="lbl-62-muted">손익</div><div class="sval" style="color:${pC}">${pS}${fmt(pnl)}</div></div>
          <div class="td-right"><div class="lbl-62-muted">수익률</div><div class="sval" style="color:${pC};font-weight:700">${pS}${pct.toFixed(1)}%</div></div>
        </div>
      </div>`;

    html += `<div class="overflow-x-auto">
      <table style="width:100%;border-collapse:collapse;margin-top:6px">
        <thead><tr style="background:var(--s2);border-bottom:1px solid var(--border)">
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:left">종목명</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:left">구분</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:left">보유 계좌</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">주식수</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">매입단가</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">매입금액</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">현재단가</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">평가금액</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">손익</th>
          <th style="padding:8px 10px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">수익률</th>
        </tr></thead><tbody>`;

    const secMerged = Object.create(null);
    d.rows.forEach(r => {
      const key=_portfolioInstrumentKey734_(r);
      if (!secMerged[key]) {
        const ep = getEP(r.name);
        secMerged[key] = {
          name:r.name, code:r.code||'', evalAmt:0, costAmt:0, pnl:0,
          acctSet:new Set(), totalQty:0, totalCostAmt:0, curPrice:null,
          epType:r.storedKrw?r.type:getEPType(ep, null),directFund:!!r.directFund,unverified:false
        };
      }
      const m = secMerged[key];
      m.unverified||=!_portfolioRowVerified734_(r);
      if(_portfolioRowVerified734_(r)){m.evalAmt+=r.evalAmt;m.costAmt+=r.costAmt;m.pnl+=r.pnl;}
      m.totalQty   += (r.qty||0);
      m.totalCostAmt += (r.costAmt||0);
      if (r.acct) m.acctSet.add(r.acct);
      if(_portfolioRowVerified734_(r)&&r.price!=null){if(m.curPrice==null)m.curPrice=r.price;else if(m.curPrice!==r.price)m.unverified=true;}
    });
    Object.values(secMerged).sort((a,b) => b.evalAmt - a.evalAmt).forEach(m => {
      const accts = [...m.acctSet];
      const mPct = m.costAmt > 0 ? m.pnl/m.costAmt*100 : 0;
      const rC = pColor(m.pnl), rS = pSign(m.pnl);
      // 평균 매입단가: totalCostAmt / totalQty
      const avgCost = m.totalQty > 0 ? Math.round(m.totalCostAmt / m.totalQty) : null;
      const curPrice = m.curPrice;
      html += `<tr style="border-bottom:1px solid var(--border)">
        <td style="padding:7px 8px;font-size:var(--type-body);font-weight:600;text-align:left">
          ${m.name}${m.code?`<span style="display:block;font-size:.65rem;color:var(--muted);font-variant-numeric:tabular-nums;margin-top:1px">${m.code}</span>`:''}
        </td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:center">
          <span class="tag tg-${m.epType}">${m.epType}</span>
        </td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:center">
          <div class="flex-wrap-gap6">
            ${accts.map(a=>`<div style="display:flex;flex-direction:column;align-items:center;gap:2px"><span class="adot" style="background:${ACCT_COLORS[a]||'var(--muted)'}" title="${a}"></span><span style="font-size:.62rem;color:var(--muted)">${a}</span></div>`).join('')}
          </div>
        </td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;font-variant-numeric:tabular-nums">${m.directFund?'미확인':m.totalQty > 0 ? m.totalQty.toLocaleString() : '-'}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;font-variant-numeric:tabular-nums">${m.directFund?'미확인':avgCost != null ? avgCost.toLocaleString() : '-'}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right">${m.unverified?fmtW(m.totalCostAmt??(m.costAmt+(m.unknownCost||0)))+' · 참고':fmtW(m.costAmt)}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;font-variant-numeric:tabular-nums">${m.directFund?'미확인':curPrice != null ? curPrice.toLocaleString() : '-'}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right">${m.unverified?'미확인':fmtW(m.evalAmt)}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;color:${rC}">${m.unverified?'—':rS+fmt(m.pnl)}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;color:${rC};font-weight:700">${m.unverified?'—':rS+mPct.toFixed(1)+'%'}</td>
      </tr>`;
    });
    html += `</tbody></table></div></div>`;
  });
  html += `</div>`;
  area.innerHTML = html;
}

// ── 도넛 차트 (섹터/종류/종목별)
function renderDonut() {
  const perfRun = window.__pfPerfRun;
  if (window.__pfPerfMode && typeof perfRun === 'function') {
    return perfRun(`renderDonut:${currentView}`, renderDonutCore);
  }
  return renderDonutCore();
}

function renderDonutCore() {
  const canvas = $el('donut-canvas');
  if (!canvas) return;

  const TYPE_CLASSIFY = r => {
    if (r.type==='펀드'||r.type==='TDF') return '펀드/TDF';
    // ★ [계좌별 taxType] 절세계좌 판별은 taxType(계좌 기준) 사용
    const tx = r.storedKrw?(r.taxType||''):(r.taxType || (typeof getAcctTaxType === 'function' ? getAcctTaxType(r.acct) : ''));
    if (tx==='ISA'||tx==='IRP'||tx==='연금'||tx==='연금저축') return '절세계좌';
    if (_portfolioAssetType(r) === 'ETF') return 'ETF';
    return '개별주식';
  };
  const TYPE_COLORS = {'개별주식':'var(--green)','ETF':'var(--blue)','펀드/TDF':'var(--purple)','절세계좌':'var(--amber)'};
  const ACCT_PALETTE_FALLBACK = ['var(--green)','var(--blue)','var(--purple)','var(--amber)','var(--red)','var(--pink)','var(--cyan)','var(--gold2)'];

  const collapseToTop = (raw, n=8) => {
    const sorted = Object.entries(raw).sort((a,b) => b[1] - a[1]);
    if (sorted.length <= n) return raw;
    const top = sorted.slice(0, n);
    const etcVal = sorted.slice(n).reduce((s,[,v]) => s+v, 0);
    const result = Object.fromEntries(top);
    if (etcVal > 0) result['기타'] = etcVal;
    return result;
  };

  const columns=currentView==='acct'&&typeof getTableState==='function'?getTableState('tbl_acct').filters:{};
  const colKey=JSON.stringify(Object.entries(columns||{}).map(([k,v])=>[k,[...v]]));
  const donutCacheKey = `${currentView}|${acctFilter}|${typeFilter}|${colKey}|${_portfolioDataKey()}`;
  let model = _donutModelCache.key === donutCacheKey ? _donutModelCache.model : null;
  if (!model) {
    let totals = {}, getColor, title;
    if (currentView === 'acct') {
      let filteredRows = rows.filter(r =>
        (!acctFilter || acctFilter === '전체' || r.acct === acctFilter)
        && (typeFilter === '전체' || _portfolioAssetType(r) === typeFilter));
      const colActive=Object.keys(columns||{}).length>0;
      if(colActive)filteredRows=filteredRows.filter(r=>Object.entries(columns).every(([k,v])=>v.has(getFilterValue(r,k))));
      if ((acctFilter && acctFilter !== '전체') || typeFilter !== '전체'||colActive) {
        // Both filters must affect the chart as well as the account table.
        title = [acctFilter !== '전체' ? acctFilter : '', typeFilter !== '전체' ? typeFilter : '', colActive?'표 필터':'', '종목별 비중'].filter(Boolean).join(' · ');
        filteredRows.filter(_portfolioRowVerified734_).forEach(r=>{const k=_portfolioVerifiedLabel734_(r);totals[k]=(totals[k]||0)+r.evalAmt;});
        totals = collapseToTop(totals, 8);
        const acctKeys = Object.keys(totals);
        getColor = k => k === '기타' ? 'var(--muted)' : ACCT_PALETTE_FALLBACK[acctKeys.indexOf(k) % ACCT_PALETTE_FALLBACK.length];
      } else {
        // 전체 계좌 / 모든 자산유형: 종류별 비중
        title = '종류별 자산 비중';
        filteredRows.filter(_portfolioRowVerified734_).forEach(r => { const k = TYPE_CLASSIFY(r); totals[k] = (totals[k]||0) + r.evalAmt; });
        getColor = k => TYPE_COLORS[k] || 'var(--muted)';
      }
    } else if (currentView === 'sector') {
      title = '섹터별 자산 비중';
      rows.filter(_portfolioRowVerified734_).forEach(r => { const k = r.sector||'기타'; totals[k] = (totals[k]||0) + r.evalAmt; });
      getColor = k => SECTOR_COLORS[k] || 'var(--muted)';
    } else if (currentView === 'merge') {
      title = '종목별 자산 비중';
      rows.filter(_portfolioRowVerified734_).forEach(r => { const k = _portfolioVerifiedLabel734_(r); totals[k] = (totals[k]||0) + r.evalAmt; });
      totals = collapseToTop(totals, 8);
      const mergeKeys = Object.keys(totals);
      getColor = k => k === '기타' ? 'var(--muted)' : ACCT_PALETTE_FALLBACK[mergeKeys.indexOf(k) % ACCT_PALETTE_FALLBACK.length];
    } else {
      title = '섹터별 자산 비중';
      rows.filter(_portfolioRowVerified734_).forEach(r => { const k = r.sector||'기타'; totals[k] = (totals[k]||0) + r.evalAmt; });
      getColor = k => SECTOR_COLORS[k] || 'var(--muted)';
    }
    model = {
      title:(rows.some(r=>!_portfolioRowVerified734_(r))?title+' · 미확인 평가 제외':title),
      getColor,
      entries: Object.entries(totals).sort((a,b) => b[1] - a[1]),
    };
    model.total = model.entries.reduce((s,[,v]) => s+v, 0);
    _donutModelCache = { key: donutCacheKey, model };
  }
  const { title, getColor, entries, total } = model;

  const titleEl = $el('donut-title');
  if (titleEl) titleEl.textContent = title;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 120, 120);

  const leg = $el('donut-legend');

  if (!entries.length || total <= 0) {
    ctx.beginPath(); ctx.arc(60,60,52,0,2*Math.PI);
    ctx.fillStyle = resolveColor('var(--s2)'); ctx.fill();
    ctx.beginPath(); ctx.arc(60,60,28,0,2*Math.PI);
    ctx.fillStyle = resolveColor('var(--s1)'); ctx.fill();
    if (leg) leg.innerHTML = '<div class="legend-label" style="padding:8px">데이터 없음</div>';
    return;
  }

  let start = -Math.PI/2;
  entries.forEach(([k, val]) => {
    const resolvedColor = resolveColor(getColor(k));
    const slice = val/total*2*Math.PI;
    ctx.beginPath(); ctx.moveTo(60,60); ctx.arc(60,60,52,start,start+slice); ctx.closePath();
    ctx.fillStyle = resolvedColor; ctx.fill(); start += slice;
  });
  ctx.beginPath(); ctx.arc(60,60,28,0,2*Math.PI);
  ctx.fillStyle = resolveColor('var(--s1)'); ctx.fill();

  if (!leg) return;
  const legendRows = entries.map(([k, val]) => {
    const rc = resolveColor(getColor(k));
    const pct = (val/total*100).toFixed(1);
    return `<div class="legend-item"><div class="legend-dot" style="background:${rc}"></div><div class="legend-label">${k}</div><div class="legend-val" style="color:${rc}">${pct}% · ${fmt(val)}</div></div>`;
  });
  leg.innerHTML = legendRows.join('');
}

// ── 종목별 합산 뷰
let mergeSortKey = 'eval';
function setMergeSortKey(k) { mergeSortKey = k; renderView(); }

function renderMergeView(area) {
  const mergeDataKey = _portfolioDataKey();

  if (_mergeListCache.key !== mergeDataKey) {
    const merged = Object.create(null);
    rows.forEach(r => {
      const key=_portfolioInstrumentKey734_(r);
      if (!merged[key]) {
        merged[key] = { name:r.name, type:r.type, sector:r.sector, code:r.code||'', evalAmt:0, costAmt:0, pnl:0, acctSet:new Set(), totalQty:0, directFund:!!r.directFund, unverified:false, unknownCost:0, breakdown:[] };
      }
      const m = merged[key];
      m.unverified||=!_portfolioRowVerified734_(r);
      if(_portfolioRowVerified734_(r)){m.evalAmt+=r.evalAmt;m.costAmt+=r.costAmt;m.pnl+=r.pnl;}else{m.unknownCost+=Number(r.costAmt)||0;}
      m.totalQty += (r.qty || 0);
      if (r.acct) m.acctSet.add(r.acct);
      m.breakdown.push(r);
    });

    _mergeListCache = {
      key: mergeDataKey,
      list: Object.values(merged).map(m => {
        const { acctSet, ...rest } = m;
        return {
          ...rest,
          accts: [...acctSet],
          pct: m.costAmt > 0 ? m.pnl/m.costAmt*100 : 0
        };
      })
    };
  }
  const list = _mergeListCache.list;

  const sortOpts = [{k:'eval',l:'평가금액순'},{k:'cost',l:'매입금액순'},{k:'pct',l:'수익률순'},{k:'pnl',l:'손익순'},{k:'name',l:'이름순'}];
  const sortLabel = sortOpts.find(o => o.k === mergeSortKey)?.l || '평가금액순';
  const sorted = [...list].sort((a,b) => {
    if (mergeSortKey==='eval') return b.evalAmt - a.evalAmt;
    if (mergeSortKey==='cost') return b.costAmt - a.costAmt;
    if (mergeSortKey==='pct')  return b.pct - a.pct;
    if (mergeSortKey==='pnl')  return b.pnl - a.pnl;
    if (mergeSortKey==='name') return a.name.localeCompare(b.name, 'ko');
    return 0;
  });

  const managed=typeof _operatingManaged734_==='function'&&_operatingManaged734_();
  const usdRows = sorted.filter(m => m.breakdown.some(r => r.currency === 'USD'&&!r.storedKrw));
  const confirmedUS = usdRows.filter(m => m.breakdown.every(r => r.usdMarketVerified));
  const other = sorted.filter(m => !m.breakdown.some(r => r.currency === 'USD'&&!r.storedKrw));
  const shown = usdRows.length ? other : sorted;
  const unknownGroupCount=shown.filter(m=>m.unverified).length;
  const grandEval = shown.reduce((s,r) => s+r.evalAmt, 0);
  const grandCost = shown.reduce((s,r) => s+r.costAmt, 0);
  const totalWeightBase=sorted.flatMap(m=>m.breakdown).filter(_portfolioRowVerified734_).reduce((n,r)=>n+r.evalAmt,0);
  const grandPnl  = grandEval - grandCost;
  const grandPct  = grandCost > 0 ? grandPnl/grandCost*100 : 0;
  const gC = pColor(grandPnl), gS = pSign(grandPnl);

  const thSort = (key, label, isNum=false) => {
    const active = mergeSortKey === key;
    const icon = active ? (key==='name' ? ' ▲' : ' ▼') : '';
    return `<th class="${isNum?'num':''}" style="cursor:pointer;user-select:none;${active?'color:var(--amber)':''}"
      data-portfolio-action="merge-sort" data-key="${_escapeHtml(key)}">${_escapeHtml(label)}${icon}</th>`;
  };

  const previousEffectToggle = usdRows.length ? area.querySelector?.('.currency-compare-head input') : null;
  let html = usdRows.length ? _renderPortfolioUsdPanel(
    sorted,confirmedUS,usdRows.length-confirmedUS.length,previousEffectToggle?.checked !== false
  ) : '';
  if(managed){const unknown=sorted.filter(m=>m.breakdown.some(r=>r.currency==='UNKNOWN')).length;const foreign=sorted.filter(m=>m.breakdown.some(r=>r.currency==='USD')).length;
    html+='<p class="txt-muted-68">저장 원화 평가 기준 · 미국 원화/달러 분리 손익 '+(foreign?'자료 미확인 ('+foreign+'종목)':'별도 보유 원천 미확인')+(unknown?' · 통화 미분류 '+unknown+'종목':'')+' · 펀드 좌수·단가 미확인 시 합계만 표시</p>';}
  if (!shown.length) {
    area.innerHTML = html;
    return;
  }
  html += `<div class="tbl-wrap">
    <div class="tbl-head">
      <h3>${usdRows.length?'기타 보유 종목':'🔀 종목별 합산'} <span style="color:var(--muted);font-size:.75rem;font-weight:400">(${shown.length}개 종목)</span>
        <span style="font-size:.70rem;color:var(--amber);margin-left:8px;font-weight:400">▸ ${sortLabel}</span>
      </h3>
      <div class="tsum">${unknownGroupCount?'미확인 '+unknownGroupCount+'종목 제외 · 참고 원가 '+fmt(shown.reduce((n,r)=>n+r.unknownCost,0))+'<br>':''}확인 평가 <b>${fmt(grandEval)}</b> <small>(현금 제외)</small> &nbsp; 손익 <span style="color:${gC}">${gS}${fmt(grandPnl)} (${gS}${grandPct.toFixed(1)}%)</span></div>
    </div>
    <div class="overflow-x-auto"><table><thead><tr>
      ${thSort('name','종목명')}
      <th>구분</th><th>보유 계좌</th>
      <th class="num">주식수</th>
      <th class="num">매입단가</th>
      ${thSort('cost','매입금액',true)}
      <th class="num">현재단가</th>
      ${thSort('eval','평가금액',true)}
      ${thSort('pnl','손익',true)}
      ${thSort('pct','수익률',true)}
      <th class="num">비중</th>
    </tr></thead><tbody>`;

  shown.forEach((m, idx) => {
    const pC = pColor(m.pnl), pS = pSign(m.pnl);
    const weight = !m.unverified&&totalWeightBase>0 ? (m.evalAmt/totalWeightBase*100).toFixed(1) : null;
    const acctNames = m.accts.join(' · ');
    const detailId = 'merge-detail-'+idx;
    const isMulti = m.breakdown.length > 1;
    const acctDots = m.accts.map(a=>`<span class="adot" style="background:${ACCT_COLORS[a]||'var(--muted)'}" title="${a}"></span>`).join('');
    const avgCostMerge = !m.unverified&&m.totalQty > 0 ? Math.round(m.costAmt / m.totalQty) : null;
    const prices=new Set(m.breakdown.map(r=>r.price));
    const curPriceMerge=!m.unverified&&prices.size===1?[...prices][0]:null;

    html += `<tr style="cursor:${isMulti?'pointer':'default'}" ${isMulti?`data-portfolio-action="merge-detail" data-detail-id="${_escapeHtml(detailId)}"`:''} title="${isMulti?'클릭하면 계좌별 상세 보기':''}">
      <td class="fw6"><span data-portfolio-action="trade-group" data-gname="${_escapeHtml(m.name)}" data-gcode="${_escapeHtml(m.code||'')}" class="dotted-link" title="종목별 거래 보기">${_escapeHtml(m.name)}</span>${isMulti ? ` <span style="font-size:.65rem;color:var(--pink);margin-left:4px">▸ ${m.breakdown.length}계좌</span>` : ''}${m.code?`<span class="lbl-62-mt2">${_escapeHtml(m.code)}</span>`:''}</td>
      <td><span class="tag">${_escapeHtml(m.type)}</span></td>
      <td>${acctDots} <span class="txt-muted-72">${_escapeHtml(acctNames)}</span></td>
      <td class="num">${m.directFund?'미확인':m.totalQty > 0 ? m.totalQty.toLocaleString() : '-'}</td>
      <td class="num">${m.directFund?'미확인':avgCostMerge != null ? avgCostMerge.toLocaleString() : '-'}</td>
      <td class="num">${m.unverified?fmtW(m.totalCostAmt??(m.costAmt+(m.unknownCost||0)))+' · 참고':fmtW(m.costAmt)}</td>
      <td class="num">${m.directFund?'미확인':curPriceMerge != null ? curPriceMerge.toLocaleString() : '-'}</td>
      <td class="num">${m.unverified?'미확인':fmtW(m.evalAmt)}</td>
      <td class="num" style="color:${pC}">${m.unverified?'—':pS+fmt(m.pnl)}</td>
      <td class="num" style="color:${pC}">${m.unverified?'—':pS+m.pct.toFixed(1)+'%'}</td>
      <td>${weight === null ? '미확인' : `<div class="flex-center-gap8">
          <span class="mono" style="font-size:var(--type-body);font-weight:600;color:var(--pink);min-width:42px">${weight}%</span>
          <div style="width:50px;height:4px;background:var(--s2);border-radius:3px;flex-shrink:0">
            <div style="width:${Math.min(parseFloat(weight),100)}%;height:100%;background:var(--pink);border-radius:3px"></div>
          </div>
        </div>`}
      </td>
    </tr>`;

    if (isMulti) {
      html += `<tr id="${detailId}" style="display:none;"><td colspan="11" style="padding:0">`;
      html += `<table style="width:100%;background:var(--s2)"><thead><tr>
          <th class="p-8-14">계좌</th><th class="num">수량</th><th class="num">매수단가</th><th class="num">현재가</th><th class="num">평가금액</th><th class="num">손익</th><th class="num">수익률</th>
        </tr></thead><tbody>`;
      m.breakdown.forEach(r => {
        const rC = pColor(r.pnl), rS = pSign(r.pnl);
        const priceCell = r.directFund?'미확인':r.fund ? `<span class="c-cyan">${r.price.toLocaleString()}</span>` : r.price ? r.price.toLocaleString() : '-';
        html += `<tr style="border-top:1px solid var(--border)">
          <td class="p-8-14"><span class="adot" style="background:${ACCT_COLORS[r.acct]||'var(--muted)'}"></span>${_escapeHtml(r.acct || '-')}</td>
          <td class="mono">${r.directFund?'미확인':r.qty!=null?r.qty.toLocaleString():'-'}</td>
          <td class="mono">${r.directFund?'미확인':r.cost!=null?r.cost.toLocaleString():'-'}</td>
          <td class="mono">${priceCell}</td>
          <td class="mono">${r.priceUnverified?'미확인':fmtW(r.evalAmt)}</td>
          <td class="mono" style="color:${rC}">${r.priceUnverified?'—':rS+fmt(r.pnl)}</td>
          <td class="mono" style="color:${rC}">${r.priceUnverified?'—':rS+r.pct.toFixed(1)+'%'}</td>
        </tr>`;
      });
      html += `</tbody></table>`;
      html += `</td></tr>`;
    }
  });

  html += `</tbody></table></div></div>`;
  area.innerHTML = html;
}

function toggleMergeDetail(id) {
  const el = $el(id);
  if (!el) return;
  const expanded = el.style.display === 'none';
  el.style.display = expanded ? 'table-row' : 'none';
  el.parentElement?.querySelector('[aria-controls="'+id+'"]')?.setAttribute('aria-expanded', String(expanded));
}


// ★ click 핸들러는 event_delegation.js에서 통합 처리

// Keep USD and KRW display measures independent, and make aggregate totals
// unavailable if any relevant holdings are missing data. A true zero is valid.
function _portfolioCompleteTotal(items, select) {
  if (!items.length) return null;
  const values = items.map(select);
  if (!values.every(Number.isFinite)) return null;
  const total = values.reduce((a,b) => a+b,0);
  return Number.isFinite(total) ? total : null;
}
function _portfolioCurrencyMetrics(rows, currency) {
  const usd = currency === 'USD';
  const acquisition = _portfolioCompleteTotal(rows, r => usd ? r.usdAmounts?.acquisition
    : r.currency === 'USD' ? r.usdAmounts?.krwAcquisition : r.costAmt);
  const evaluation = _portfolioCompleteTotal(rows, r => usd ? r.usdAmounts?.evaluation
    : r.currency === 'USD' ? r.usdAmounts?.krwEvaluation : r.priceUnverified===true?null:r.evalAmt);
  const pnl = acquisition === null || evaluation === null ? null : evaluation - acquisition;
  return {acquisition,evaluation,pnl,pct:pnl !== null && acquisition > 0 ? pnl/acquisition*100 : null};
}
function _portfolioCurrencyEffects(rows, krw) {
  const price = _portfolioCompleteTotal(rows, r => r.usdEffects?.price);
  const fx = _portfolioCompleteTotal(rows, r => r.usdEffects?.fx);
  return price !== null && fx !== null && krw.pnl !== null
    ? {price, fx:Math.round(krw.pnl)-price} : {price:null,fx:null};
}
function _portfolioCurrencyNumber(value, currency, signed=false) {
  if (!Number.isFinite(value)) return '미확인';
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
  return currency === 'USD'
    ? sign+'$'+Math.abs(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
    : sign+Math.round(Math.abs(value)).toLocaleString('ko-KR')+'원';
}
function _portfolioCurrencyPnl(value,currency,pct) {
  const cls = !Number.isFinite(value) || value === 0 ? '' : value > 0 ? ' currency-up' : ' currency-down';
  const percent = Number.isFinite(pct) ? ` <small>${pct>0?'+':''}${pct.toFixed(1)}%</small>` : '';
  return `<strong class="currency-amount${cls}">${_portfolioCurrencyNumber(value,currency,true)}</strong>${percent}`;
}
function _renderPortfolioCurrencyMetrics(stats, currency, label) {
  return `<div class="currency-metric currency-metric-${currency.toLowerCase()}">
    <span>${label}</span><strong>${_portfolioCurrencyNumber(stats.evaluation,currency)}</strong>
    <div class="currency-metric-bottom"><span>매입 ${_portfolioCurrencyNumber(stats.acquisition,currency)}</span>
    <span>손익 ${_portfolioCurrencyPnl(stats.pnl,currency,stats.pct)}</span></div></div>`;
}
function _renderPortfolioUsdPanel(all, us, unclassified, showEffects) {
  const allPositions = all.flatMap(m=>m.breakdown);
  const usPositions = us.flatMap(m=>m.breakdown);
  const krw = _portfolioCurrencyMetrics(usPositions,'KRW');
  const usd = _portfolioCurrencyMetrics(usPositions,'USD');
  const integrated = _portfolioCurrencyMetrics(allPositions,'KRW');
  const nonUsd = allPositions.filter(r => r.currency !== 'USD');
  const otherPnl = _portfolioCurrencyMetrics(nonUsd,'KRW').pnl;
  const otherLabel = nonUsd.every(r=>!r.currency || r.currency === 'KRW') ? '국내·원화 항목 손익' : '그 외 보유 손익';
  const effects = _portfolioCurrencyEffects(usPositions,krw);
  const effectsLabel = (e, label='주가 효과') => `<div class="currency-effects"><span>${label} ${_portfolioCurrencyPnl(e.price,'KRW')}</span><span>환율 평가손익 ${_portfolioCurrencyPnl(e.fx,'KRW')}</span></div>`;
  const metrics = (m) => {
    const k=_portfolioCurrencyMetrics(m.breakdown,'KRW');
    return {krw:k,usd:_portfolioCurrencyMetrics(m.breakdown,'USD'),effects:_portfolioCurrencyEffects(m.breakdown,k)};
  };
  const compareCells = (v, currency) => `<td class="currency-group-start">${_portfolioCurrencyNumber(v.acquisition,currency)}</td>
    <td>${_portfolioCurrencyNumber(v.evaluation,currency)}</td><td>${_portfolioCurrencyPnl(v.pnl,currency,v.pct)}</td>`;
  const effectCells=e=>`<td class="currency-effect-col currency-group-start">${_portfolioCurrencyPnl(e.price,'KRW')}</td>
    <td class="currency-effect-col">${_portfolioCurrencyPnl(e.fx,'KRW')}</td>`;
  const positionEvidence = (positions, showAmounts) => positions.map(r=>{
    const k = _portfolioCurrencyMetrics([r],'KRW'), u = _portfolioCurrencyMetrics([r],'USD');
    return `<div class="currency-account-evidence"><small>${_escapeHtml(r.acct||'계좌')} · 미국 거래일 ${_escapeHtml(r.usdQuoteDate||'미확인')} · 환율 기준일 ${_escapeHtml(r.usdFxDate||'미확인')}${r.usdEffects ? '' : ' · '+_escapeHtml(r.usdEffectsReason||'근거 미확인')}</small>
      ${showAmounts ? `<div>원화 ${_portfolioCurrencyPnl(k.pnl,'KRW',k.pct)} · USD ${_portfolioCurrencyPnl(u.pnl,'USD',u.pct)}</div>` : ''}</div>`;
  }).join('');
  const needsEvidence=usPositions.some(r => !r.usdEffects);
  return `<section class="portfolio-currency" aria-label="통합 및 미국 보유 손익">
    <div class="currency-integrated">
      ${_renderPortfolioCurrencyMetrics(integrated,'KRW','전체 통합 · 원화 (현금 제외)')}
      <details class="currency-integrated-detail"><summary>통합 손익 상세</summary>
        <small>현재 보유 종목만 합산합니다. 매도 실현손익과 현금은 포함하지 않으며, 미국 주가·환율 효과는 전체 원화 평가손익에 이미 포함됩니다.</small>
        ${nonUsd.length ? `<div class="currency-effects"><span>${otherLabel} ${_portfolioCurrencyPnl(otherPnl,'KRW')}</span></div>` : ''}
        ${effectsLabel(unclassified ? {price:null,fx:null} : effects, '미국 주가 효과')}
      </details>
    </div>
    ${unclassified ? `<p class="currency-note">거래시장을 확인하지 못한 USD 종목 ${unclassified}개는 미국 비교에서 제외했습니다.</p>` : ''}
    ${us.length ? `<h3>미국 보유 합계</h3>
    <div class="currency-two-metrics">${_renderPortfolioCurrencyMetrics(krw,'KRW','원화 기준 · KRW')}${_renderPortfolioCurrencyMetrics(usd,'USD','달러 기준 · USD')}</div>
    <div class="currency-desktop"><div class="currency-compare-head"><h3>종목별 비교 <small>${us.length}개</small></h3>
      <label><input type="checkbox"${showEffects ? ' checked' : ''}> 주가·환율 열 표시</label></div>
      <div class="overflow-x-auto"><table class="currency-compare">
        <caption>미국 종목별 원화와 달러 평가 비교</caption>
        <thead><tr><th scope="col">종목</th><th scope="colgroup" colspan="3" class="currency-group-start">원화 · KRW</th><th scope="colgroup" colspan="3" class="currency-group-start">달러 · USD</th><th scope="colgroup" colspan="2" class="currency-effect-col currency-group-start">원화 손익 분해</th></tr>
          <tr><th scope="col">종목코드</th><th scope="col" class="currency-group-start">매입금액</th><th scope="col">평가금액</th><th scope="col">평가손익</th>
          <th scope="col" class="currency-group-start">매입금액</th><th scope="col">평가금액</th><th scope="col">평가손익</th>
          <th scope="col" class="currency-effect-col currency-group-start">주가 효과</th><th scope="col" class="currency-effect-col">환율 평가손익</th></tr></thead>
        <tbody>${us.map(m=>{const d=metrics(m);return `<tr><th scope="row"><span data-portfolio-action="trade-group" data-gname="${_escapeHtml(m.name)}" class="dotted-link">${_escapeHtml(m.code||m.name)}</span><small>${_escapeHtml(m.name)}</small></th>
            ${compareCells(d.krw,'KRW')}${compareCells(d.usd,'USD')}${effectCells(d.effects)}</tr>`;}).join('')}</tbody>
        <tfoot><tr><th scope="row">미국 보유 합계</th>${compareCells(krw,'KRW')}${compareCells(usd,'USD')}${effectCells(effects)}</tr></tfoot>
      </table></div>
      <details class="currency-integrated-detail"><summary>미국 종목 기준일·계좌 상세</summary>
      ${us.map(m=>`<section class="currency-account-evidence"><strong>${_escapeHtml(m.code||m.name)}</strong>${positionEvidence(m.breakdown,true)}</section>`).join('')}
      </details></div>
    <div class="currency-mobile"><h3>보유 종목 <small>${us.length}개</small></h3>
      ${us.map(m=>{const d=metrics(m);return `<details class="currency-position"><summary><span><strong>${_escapeHtml(m.code||m.name)}</strong><small>${_escapeHtml(m.name)}</small></span>
        <span class="currency-position-pnl">${_portfolioCurrencyPnl(d.krw.pnl,'KRW',d.krw.pct)}<span>USD ${_portfolioCurrencyPnl(d.usd.pnl,'USD',d.usd.pct)}</span></span></summary>
        <div class="currency-position-detail"><small>손익 상세</small><table><thead><tr><th scope="col">항목</th><th scope="col">원화 · KRW</th><th scope="col">달러 · USD</th></tr></thead>
        <tbody><tr><th scope="row">매입금액</th><td>${_portfolioCurrencyNumber(d.krw.acquisition,'KRW')}</td><td>${_portfolioCurrencyNumber(d.usd.acquisition,'USD')}</td></tr>
        <tr><th scope="row">평가금액</th><td>${_portfolioCurrencyNumber(d.krw.evaluation,'KRW')}</td><td>${_portfolioCurrencyNumber(d.usd.evaluation,'USD')}</td></tr>
        <tr><th scope="row">평가손익</th><td>${_portfolioCurrencyPnl(d.krw.pnl,'KRW')}</td><td>${_portfolioCurrencyPnl(d.usd.pnl,'USD')}</td></tr></tbody></table>
        ${effectsLabel(d.effects)}
        ${positionEvidence(m.breakdown,m.breakdown.length > 1)}
        </div></details>`;}).join('')}
    </div>
    <p class="currency-note">미실현 평가손익 · 환율 효과는 원화 손익에 포함${needsEvidence?' · 일부 근거 미확인: 해당 금액과 합계는 대기':''}</p>` : ''}
  </section>`;
}
