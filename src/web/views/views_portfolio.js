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
  const names = [...new Set(ACCT_ORDER.filter(name => typeof name === 'string' && name && name !== '전체'))];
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
      r.currency, r.usdEffects, r.usdEffectsReason, r.usdFxDate, r.usdQuoteDate
    ]),
    EDITABLE_PRICES.map(ep => [ep.name, ep.code, ep.assetType, ep.type]),
  ]);
}

// Shared category contract for the account table and its donut chart.
function _portfolioAssetType(row) {
  const ep = getEP(row.name);
  // getEPType(null,null) defaults to '주식', hiding ETF/FUND/TDF fallback.
  if (ep && (ep.assetType || ep.type)) return getEPType(ep, null);
  if (row.type === 'ETF' || row.type === '펀드' || row.type === 'TDF') return row.type;
  if (!row.fund && isEtfByName(row.name)) return 'ETF';
  return '주식';
}

function renderAcctView(area) {
  const accts = _orderedAcctFilters();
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

// ── 섹터별 뷰
function renderSectorView(area) {
  const sectors = {};
  rows.forEach(r => {
    const s = r.sector || '기타';
    if (!sectors[s]) sectors[s] = { rows:[], eval:0, cost:0, names:new Set() };
    sectors[s].rows.push(r); sectors[s].eval += r.evalAmt; sectors[s].cost += r.costAmt;
    sectors[s].names.add(r.name);
  });

  let html = `<div class="sector-grid">`;
  Object.entries(sectors).sort((a,b) => b[1].eval - a[1].eval).forEach(([sec, d]) => {
    const pnl = d.eval - d.cost, pct = d.cost > 0 ? pnl/d.cost*100 : 0;
    const pC = pColor(pnl), pS = pSign(pnl);
    const color = SECTOR_COLORS[sec] || 'var(--muted)';
    const uniqueNames = new Set(d.rows.map(r => r.name));
    html += `<div class="sector-card">
      <div class="sector-hdr" style="border-left:3px solid ${color};flex-wrap:wrap;gap:6px">
        <h4 style="color:${color}">${sec} <span style="color:var(--muted);font-size:.72rem;font-weight:400">${d.names.size}종목</span></h4>
        <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
          <div class="td-right"><div class="lbl-62-muted">평가금액</div><div class="sval">${fmt(d.eval)}</div></div>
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

    const secMerged = {};
    d.rows.forEach(r => {
      if (!secMerged[r.name]) {
        const ep = getEP(r.name);
        secMerged[r.name] = {
          name:r.name, code:r.code||'', evalAmt:0, costAmt:0, pnl:0,
          acctSet:new Set(), totalQty:0, totalCostAmt:0, curPrice:null,
          epType:getEPType(ep, null)
        };
      }
      const m = secMerged[r.name];
      m.evalAmt    += r.evalAmt; m.costAmt += r.costAmt; m.pnl += r.pnl;
      m.totalQty   += (r.qty||0);
      m.totalCostAmt += (r.costAmt||0);
      if (r.acct) m.acctSet.add(r.acct);
      if (m.curPrice == null && r.price != null) m.curPrice = r.price;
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
            ${accts.map(a=>`<div style="display:flex;flex-direction:column;align-items:center;gap:2px"><span class="adot" style="background:${ACCT_COLORS[a]}" title="${a}"></span><span style="font-size:.62rem;color:var(--muted)">${a}</span></div>`).join('')}
          </div>
        </td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;font-variant-numeric:tabular-nums">${m.totalQty > 0 ? m.totalQty.toLocaleString() : '-'}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;font-variant-numeric:tabular-nums">${avgCost != null ? avgCost.toLocaleString() : '-'}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right">${fmtW(m.costAmt)}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;font-variant-numeric:tabular-nums">${curPrice != null ? curPrice.toLocaleString() : '-'}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right">${fmtW(m.evalAmt)}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;color:${rC}">${rS}${fmt(m.pnl)}</td>
        <td style="padding:7px 8px;font-size:var(--type-body);text-align:right;color:${rC};font-weight:700">${rS}${mPct.toFixed(1)}%</td>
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
    const tx = r.taxType || (typeof getAcctTaxType === 'function' ? getAcctTaxType(r.acct) : '');
    if (tx==='ISA'||tx==='IRP'||tx==='연금') return '절세계좌';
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

  const donutCacheKey = `${currentView}|${acctFilter}|${typeFilter}|${_portfolioDataKey()}`;
  let model = _donutModelCache.key === donutCacheKey ? _donutModelCache.model : null;
  if (!model) {
    let totals = {}, getColor, title;
    if (currentView === 'acct') {
      const filteredRows = rows.filter(r =>
        (!acctFilter || acctFilter === '전체' || r.acct === acctFilter)
        && (typeFilter === '전체' || _portfolioAssetType(r) === typeFilter));
      if ((acctFilter && acctFilter !== '전체') || typeFilter !== '전체') {
        // Both filters must affect the chart as well as the account table.
        title = [acctFilter !== '전체' ? acctFilter : '', typeFilter !== '전체' ? typeFilter : '', '종목별 비중'].filter(Boolean).join(' · ');
        filteredRows.forEach(r => { totals[r.name] = (totals[r.name]||0) + r.evalAmt; });
        totals = collapseToTop(totals, 8);
        const acctKeys = Object.keys(totals);
        getColor = k => k === '기타' ? 'var(--muted)' : ACCT_PALETTE_FALLBACK[acctKeys.indexOf(k) % ACCT_PALETTE_FALLBACK.length];
      } else {
        // 전체 계좌 / 모든 자산유형: 종류별 비중
        title = '종류별 자산 비중';
        filteredRows.forEach(r => { const k = TYPE_CLASSIFY(r); totals[k] = (totals[k]||0) + r.evalAmt; });
        getColor = k => TYPE_COLORS[k] || 'var(--muted)';
      }
    } else if (currentView === 'sector') {
      title = '섹터별 자산 비중';
      rows.forEach(r => { const k = r.sector||'기타'; totals[k] = (totals[k]||0) + r.evalAmt; });
      getColor = k => SECTOR_COLORS[k] || 'var(--muted)';
    } else if (currentView === 'merge') {
      title = '종목별 자산 비중';
      rows.forEach(r => { const k = r.name; totals[k] = (totals[k]||0) + r.evalAmt; });
      totals = collapseToTop(totals, 8);
      const mergeKeys = Object.keys(totals);
      getColor = k => k === '기타' ? 'var(--muted)' : ACCT_PALETTE_FALLBACK[mergeKeys.indexOf(k) % ACCT_PALETTE_FALLBACK.length];
    } else {
      title = '섹터별 자산 비중';
      rows.forEach(r => { const k = r.sector||'기타'; totals[k] = (totals[k]||0) + r.evalAmt; });
      getColor = k => SECTOR_COLORS[k] || 'var(--muted)';
    }
    model = {
      title,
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
    const merged = {};
    rows.forEach(r => {
      const key = r.currency === 'USD' && r.code ? 'USD:' + r.code : r.name;
      if (!merged[key]) {
        merged[key] = { name:r.name, type:r.type, sector:r.sector, code:r.code||'', evalAmt:0, costAmt:0, pnl:0, acctSet:new Set(), totalQty:0, breakdown:[] };
      }
      const m = merged[key];
      m.evalAmt += r.evalAmt; m.costAmt += r.costAmt; m.pnl += r.pnl;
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

  const sortOpts = [{k:'eval',l:'평가금액순'},{k:'pct',l:'수익률순'},{k:'pnl',l:'손익순'},{k:'name',l:'이름순'}];
  const sortLabel = sortOpts.find(o => o.k === mergeSortKey)?.l || '평가금액순';
  const sorted = [...list].sort((a,b) => {
    if (mergeSortKey==='eval') return b.evalAmt - a.evalAmt;
    if (mergeSortKey==='pct')  return b.pct - a.pct;
    if (mergeSortKey==='pnl')  return b.pnl - a.pnl;
    if (mergeSortKey==='name') return a.name.localeCompare(b.name, 'ko');
    return 0;
  });

  const grandEval = sorted.reduce((s,r) => s+r.evalAmt, 0);
  const grandCost = sorted.reduce((s,r) => s+r.costAmt, 0);
  const grandPnl  = grandEval - grandCost;
  const grandPct  = grandCost > 0 ? grandPnl/grandCost*100 : 0;
  const gC = pColor(grandPnl), gS = pSign(grandPnl);

  const thSort = (key, label, isNum=false) => {
    const active = mergeSortKey === key;
    const icon = active ? (key==='name' ? ' ▲' : ' ▼') : '';
    return `<th class="${isNum?'num':''}" style="cursor:pointer;user-select:none;${active?'color:var(--amber)':''}"
      data-portfolio-action="merge-sort" data-key="${_escapeHtml(key)}">${_escapeHtml(label)}${icon}</th>`;
  };

  let html = `<div class="tbl-wrap">
    <div class="tbl-head">
      <h3>🔀 종목별 합산 <span style="color:var(--muted);font-size:.75rem;font-weight:400">(${sorted.length}개 종목)</span>
        <span style="font-size:.70rem;color:var(--amber);margin-left:8px;font-weight:400">▸ ${sortLabel}</span>
      </h3>
      <div class="tsum">평가 <b>${fmt(grandEval)}</b> &nbsp; 손익 <span style="color:${gC}">${gS}${fmt(grandPnl)} (${gS}${grandPct.toFixed(1)}%)</span></div>
    </div>
    <div class="overflow-x-auto"><table><thead><tr>
      ${thSort('name','종목명')}
      <th>구분</th><th>보유 계좌</th>
      <th class="num">주식수</th>
      <th class="num">매입단가</th>
      ${thSort('eval','매입금액',true)}
      <th class="num">현재단가</th>
      ${thSort('eval','평가금액',true)}
      ${thSort('pnl','손익',true)}
      ${thSort('pct','수익률',true)}
      <th class="num">비중</th>
    </tr></thead><tbody>`;

  sorted.forEach((m, idx) => {
    const pC = pColor(m.pnl), pS = pSign(m.pnl);
    const weight = grandEval > 0 ? (m.evalAmt/grandEval*100).toFixed(1) : '0.0';
    const acctNames = m.accts.join(' · ');
    const detailId = 'merge-detail-'+idx;
    const isMulti = m.breakdown.length > 1;
    const hasUsd = m.breakdown.some(r => r.currency === 'USD');
    const canExpand = isMulti || hasUsd;
    const needsUsdMark = m.breakdown.some(r => r.currency === 'USD' && r.priceUnverified);
    const acctDots = m.accts.map(a=>`<span class="adot" style="background:${ACCT_COLORS[a]}" title="${a}"></span>`).join('');
    const avgCostMerge = m.totalQty > 0 ? Math.round(m.costAmt / m.totalQty) : null;
    const curPriceMerge = needsUsdMark ? null : m.breakdown[0]?.price ?? null;

    html += `<tr style="cursor:${isMulti?'pointer':'default'}" ${isMulti?`data-portfolio-action="merge-detail" data-detail-id="${_escapeHtml(detailId)}"`:''} title="${canExpand?'손익 상세 보기':''}">
      <td class="fw6"><span data-portfolio-action="trade-group" data-gname="${_escapeHtml(m.name)}" class="dotted-link" title="종목별 거래 보기">${_escapeHtml(m.name)}</span>${hasUsd ? ` <button type="button" class="btn-ghost-muted" data-portfolio-action="merge-detail" data-detail-id="${_escapeHtml(detailId)}" aria-controls="${detailId}" aria-expanded="false">손익 상세</button>` : isMulti ? ` <span style="font-size:.65rem;color:var(--pink);margin-left:4px">▸ ${m.breakdown.length}계좌</span>` : ''}${m.code?`<span class="lbl-62-mt2">${_escapeHtml(m.code)}</span>`:''}</td>
      <td><span class="tag">${_escapeHtml(m.type)}</span></td>
      <td>${acctDots} <span class="txt-muted-72">${_escapeHtml(acctNames)}</span></td>
      <td class="num">${m.totalQty > 0 ? m.totalQty.toLocaleString() : '-'}</td>
      <td class="num">${avgCostMerge != null ? avgCostMerge.toLocaleString() : '-'}</td>
      <td class="num">${fmtW(m.costAmt)}</td>
      <td class="num">${curPriceMerge != null ? curPriceMerge.toLocaleString() : '-'}</td>
      <td class="num">${fmtW(m.evalAmt)}</td>
      <td class="num" style="color:${pC}">${needsUsdMark ? '평가 확인 대기' : hasUsd ? (m.pnl > 0 ? '+' : '')+fmtW(m.pnl)+'원' : pS+fmt(m.pnl)}</td>
      <td class="num" style="color:${pC}">${needsUsdMark ? '–' : pS+m.pct.toFixed(1)+'%'}</td>
      <td>
        <div class="flex-center-gap8">
          <span class="mono" style="font-size:var(--type-body);font-weight:600;color:var(--pink);min-width:42px">${weight}%</span>
          <div style="width:50px;height:4px;background:var(--s2);border-radius:3px;flex-shrink:0">
            <div style="width:${Math.min(parseFloat(weight),100)}%;height:100%;background:var(--pink);border-radius:3px"></div>
          </div>
        </div>
      </td>
    </tr>`;

    if (canExpand) {
      html += `<tr id="${detailId}" style="display:none;"><td colspan="11" style="padding:0">`;
      if (hasUsd) {
        const won = v => (v > 0 ? '+' : '') + fmtW(v) + '원';
        html += `<div class="p-8-14" style="max-width:min(78vw,460px);line-height:1.55;white-space:normal">
          <div class="lbl-62-muted">미실현 원화 손익 · 거래 평균 매입환율 기준</div>
          ${m.breakdown.filter(r => r.currency === 'USD').map(r => {
            const d = r.usdEffects;
            return `<div><strong>${_escapeHtml(r.acct || '계좌')}</strong>${d
              ? ` <strong style="color:${pColor(r.pnl)}">${won(r.pnl)}</strong>
                <div>주가 효과 ${won(d.price)} / 환율 효과 ${won(d.fx)}</div>
                <div class="lbl-62-muted">매입환율 ${fmtW(d.buyFx)}원 · 평가환율 ${fmtW(d.valuationFx)}원</div>
                <div class="lbl-62-muted">주가일 ${_escapeHtml(r.usdQuoteDate)} · 환율일 ${_escapeHtml(r.usdFxDate)}</div>`
              : ' · ' + _escapeHtml(r.usdEffectsReason || '근거 미확인') + ' · 분해하지 않음'}</div>`;
          }).join('')}</div>`;
      }
      if (isMulti) html += `<table style="width:100%;background:var(--s2)"><thead><tr>
          <th class="p-8-14">계좌</th><th class="num">수량</th><th class="num">매수단가</th><th class="num">현재가</th><th class="num">평가금액</th><th class="num">손익</th><th class="num">수익률</th>
        </tr></thead><tbody>`;
      if (isMulti) m.breakdown.forEach(r => {
        const rC = pColor(r.pnl), rS = pSign(r.pnl);
        const priceCell = r.currency === 'USD' && r.priceUnverified ? '–' : r.fund ? `<span class="c-cyan">${r.price.toLocaleString()}</span>` : r.price ? r.price.toLocaleString() : '-';
        html += `<tr style="border-top:1px solid var(--border)">
          <td class="p-8-14"><span class="adot" style="background:${ACCT_COLORS[r.acct]}"></span>${_escapeHtml(r.acct || '-')}</td>
          <td class="mono">${r.qty!=null?r.qty.toLocaleString():'-'}</td>
          <td class="mono">${r.cost!=null?r.cost.toLocaleString():'-'}</td>
          <td class="mono">${priceCell}</td>
          <td class="mono">${fmtW(r.evalAmt)}</td>
          <td class="mono" style="color:${rC}">${r.currency === 'USD' && r.priceUnverified ? '평가 확인 대기' : rS+fmt(r.pnl)}</td>
          <td class="mono" style="color:${rC}">${r.currency === 'USD' && r.priceUnverified ? '–' : rS+r.pct.toFixed(1)+'%'}</td>
        </tr>`;
      });
      if (isMulti) html += `</tbody></table>`;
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
