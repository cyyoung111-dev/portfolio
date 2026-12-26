// ════════════════════════════════════════════════════════════════
//  views_system.js — 탭바·라우터·요약·내보내기·가져오기·초기화
//  의존: data.js, settings.js
// ════════════════════════════════════════════════════════════════
// ── 상단 요약 카드
// A failed GAS bootstrap does not prove any live quote or market valuation.
// The local ledger remains visible for inspection, but average acquisition
// costs must never be presented as verified current prices or net worth.
// A verified read-only projection is authoritative for valuation only. It
// never clears the legacy restore flag or authorizes any write.
function _verifiedOperatingPricingRows734_() {
  if (typeof _operatingDisplayRows734 !== 'function' || typeof rows === 'undefined' || !Array.isArray(rows)) return false;
  const trusted = _operatingDisplayRows734();
  if (!Array.isArray(trusted) || !trusted.length || trusted.length !== rows.length) return false;
  const key = r => JSON.stringify([r.acct,r.code]);
  const map = new Map(trusted.map(r=>[key(r),r]));
  if(map.size!==trusted.length)return false;
  const seen=new Set(), fields=['qty','costAmt','evalAmt','pnl'];
  return rows.every(r=>{const k=key(r), t=map.get(k);if(!t||seen.has(k))return false;seen.add(k);
    return fields.every(f=>Number.isFinite(r[f])&&Number.isFinite(t[f])&&Math.abs(r[f]-t[f])<0.001);});
}
function _portfolioPricingUnavailable() {
  if (_verifiedOperatingPricingRows734_()) return false;
  if(typeof _operatingManaged734_==='function'&&_operatingManaged734_())return true;
  const connected = typeof GSHEET_API_URL !== 'undefined' && !!GSHEET_API_URL;
  if(typeof _portfolioLedgerIssues!=='undefined'&&_portfolioLedgerIssues.some(x=>x.reason!=='DUPLICATE_TRADE_ID'))return true;
  if (!connected) return false;
  const failed = typeof getGsheetSettingsLoadFailure === 'function'
    && !!getGsheetSettingsLoadFailure();
  const restoring = typeof _gsPortfolioRestoreRequired !== 'undefined'
    && _gsPortfolioRestoreRequired === true;
  return !!(failed || restoring);
}

function renderSummary() {
  const provisional = _verifiedOperatingPricingRows734_() && typeof _operatingProvisionalSummary734_==='function' ? _operatingProvisionalSummary734_() : null;
  const verifiedRows=rows.filter(r=>r.priceUnverified!==true);
  const unknownRows=rows.filter(r=>r.priceUnverified===true);
  const total = provisional ? provisional.value : verifiedRows.reduce((s,r) => s+r.evalAmt, 0);
  const cost  = provisional ? provisional.cost : verifiedRows.reduce((s,r) => s+r.costAmt, 0);
  const pnl = total - cost, pct = cost > 0 ? pnl/cost*100 : 0;
  if ($el('s-total'))     $el('s-total').textContent = fmt(total);
  if ($el('s-total-sub')) $el('s-total-sub').textContent = fmtW(Math.round(total))+(provisional?' · 잠정 평가':'');
  if ($el('s-cost'))      $el('s-cost').textContent = fmt(cost);
  if ($el('s-pnl'))       $el('s-pnl').innerHTML = `<span style="color:${pColor(pnl)}">${pSign(pnl)}${fmt(pnl)}</span>`;
  if ($el('s-pnl-pct'))   $el('s-pnl-pct').innerHTML = `<span style="color:${pColor(pnl)}">${pSign(pnl)}${pct.toFixed(1)}%</span>`;

  const loanBal  = LOAN.balance;
  const reVal    = REAL_ESTATE.currentValue || 0;
  const netAsset = total + reVal - loanBal;
  if ($el('s-net')) {
    $el('s-net').textContent = fmt(netAsset);
    $el('s-net').className   = netAsset >= 0 ? 'val c-cyan' : 'val c-red';
  }
  const netSub = reVal > 0
    ? `투자 ${fmt(total)} + 부동산 ${fmt(reVal)} - 대출 ${fmt(loanBal)}`
    : `투자 ${fmt(total)} - 대출 ${fmt(loanBal)}`;
  if ($el('s-net-sub')) $el('s-net-sub').textContent = netSub+(provisional?' · 잠정':'');
  if($el('sum-row-1'))$el('sum-row-1').classList.toggle('provisional-summary734',!!provisional);
  const operatingRead=typeof _operatingReadContext734_==='function'?_operatingReadContext734_():null;
  if(operatingRead&&typeof _setOperatingDisplayLabels734==='function')_setOperatingDisplayLabels734();
  if(operatingRead===null&&$el('quickDateInput')?.dataset?.operatingHeld734){const date=$el('quickDateInput');date.disabled=false;delete date.dataset.operatingHeld734;date.removeAttribute('title');}
  if (operatingRead===null)for(const id of ['btn-trigger-import','btn-open-reset-dialog']){const b=$el(id);if(b?.dataset?.operatingHeld734){b.disabled=false;delete b.dataset.operatingHeld734;b.removeAttribute('title');}}

  const reCard = $el('s-realestate');
  const reSub  = $el('s-realestate-sub');
  if (reCard) {
    reCard.textContent = reVal > 0 ? fmt(reVal) : '미입력';
    reCard.style.color = reVal > 0 ? 'var(--amber)' : 'var(--muted)';
  }
  if (reSub) {
    const rePnl = reVal > 0 && REAL_ESTATE.purchasePrice > 0 ? reVal - REAL_ESTATE.purchasePrice : null;
    reSub.textContent = rePnl !== null
      ? `${REAL_ESTATE.name} · ${pSign(rePnl)}${fmt(rePnl)}`
      : REAL_ESTATE.name || '부동산 실거래가 입력 필요';
  }

  const loanBalEl = $el('loan-summary-bal');
  const loanSub   = $el('loan-summary-sub');
  if (loanBalEl) {
    if (LOAN.balance > 0) {
      loanBalEl.textContent = fmt(LOAN.balance);
      loanBalEl.style.color = 'var(--red)';
    } else {
      loanBalEl.textContent = '미입력';
      loanBalEl.style.color = 'var(--muted)';
    }
  }
  if (loanSub) {
    loanSub.textContent = LOAN.balance > 0
      ? `고정 ${LOAN.annualRate}% · ${LOAN.remainingMonths}개월 남음`
      : '부동산 탭에서 입력';
  }
  // Keep original raw cost, loan and real-estate records unchanged. Only mask
  // market-dependent values until the pending financial restore is verified.
  if(unknownRows.length&&!operatingRead){
    if($el('s-total'))$el('s-total').textContent=verifiedRows.length?fmt(total):'미확인';
    if($el('s-total-sub'))$el('s-total-sub').textContent='확인 평가만 · 미확인 '+unknownRows.length+'개, 참고 원가 '+fmt(unknownRows.reduce((n,r)=>n+(Number(r.costAmt)||0),0));
    if($el('s-net'))$el('s-net').textContent='통합 확인 필요';
    if($el('s-net-sub'))$el('s-net-sub').textContent='일부 종목 평가 미확인';
  }
  if (!rows.length && !operatingRead && !(typeof GSHEET_API_URL!=='undefined'&&GSHEET_API_URL)) {
    for(const id of ['s-total','s-cost','s-pnl','s-pnl-pct','s-net'])if($el(id))$el(id).textContent='—';
    for(const id of ['s-total-sub','s-net-sub'])if($el(id))$el(id).textContent='미조회 · 0원 아님';
  }
  if (_portfolioPricingUnavailable()) {
    if ($el('s-total')) $el('s-total').textContent = '평가 확인 필요';
    if ($el('s-total-sub')) $el('s-total-sub').textContent = operatingRead?'인증된 운영 조회 자료 확인 필요':'GAS 복원 미완료 · 현재가 미검증';
    if(operatingRead){if($el('s-cost'))$el('s-cost').textContent='미확인';if(reCard)reCard.textContent='미확인';if(reSub)reSub.textContent='저장 설정 확인 필요';if(loanBalEl)loanBalEl.textContent='미확인';if(loanSub)loanSub.textContent='저장 설정 확인 필요';}
    if ($el('s-pnl')) $el('s-pnl').textContent = '—';
    if ($el('s-pnl-pct')) $el('s-pnl-pct').textContent = '—';
    if ($el('s-net')) {
      $el('s-net').textContent = '평가 확인 필요';
      $el('s-net').className = 'val';
    }
    if ($el('s-net-sub')) $el('s-net-sub').textContent =
      '현재가 확인 전 · 금융자산 포함 순자산 계산 보류';
  } else if (operatingRead) {
    const aux=operatingRead.aux,prop=aux?.property,loan=aux?.loan;
    if($el('s-net')){$el('s-net').textContent=prop&&loan?fmt(total+prop.value-loan.balance):'통합 확인 필요';$el('s-net').className='val';}
    if($el('s-net-sub'))$el('s-net-sub').textContent=prop&&loan?'금융 '+(provisional?'잠정':'확정')+' · 부동산/대출 저장 설정 참고'+(aux.stale?' · 이전 설정':''):'금융 평가 확인 · 부동산·대출 설정 미확인';
    if(reCard){reCard.textContent=prop?fmt(prop.value):'미확인';reCard.style.color='var(--muted)';}
    if(reSub)reSub.textContent=prop?'기존 저장 설정 · 실제 시세 별도 확인':'서버 설정 미확인';
    if(loanBalEl){loanBalEl.textContent=loan?fmt(loan.balance):'미확인';loanBalEl.style.color='var(--muted)';}
    if(loanSub)loanSub.textContent=loan?'기존 저장 설정 · 실잔액 별도 확인':'서버 설정 미확인';
  } else if (_verifiedOperatingPricingRows734_() &&
      ((typeof _gsPortfolioRestoreRequired !== 'undefined' && _gsPortfolioRestoreRequired===true) ||
       (typeof getGsheetSettingsLoadFailure==='function' && getGsheetSettingsLoadFailure()))) {
    // Stored market valuation is valid; loan and real-estate settings are
    // not necessarily restored from the old path. Do not invent net asset.
    if ($el('s-net')) {$el('s-net').textContent='통합 확인 필요';$el('s-net').className='val';}
    if ($el('s-net-sub')) $el('s-net-sub').textContent='금융 평가 확인 · 부동산·대출 설정 복원 미완료';
  }
}

// ════════════════════════════════════════════════════════════════
//  탭 정의 — stocks/gsheet 제외 (오른쪽 고정 버튼으로만 존재)
// ════════════════════════════════════════════════════════════════
const TAB_DEFAULTS = [
  {id:'acct',       label:'계좌별',     icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-4 0v2M12 12v3M8 12v3"/></svg>'},
  {id:'sector',     label:'섹터별',     icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 118 2.83"/><path d="M22 12A10 10 0 0012 2v10z"/></svg>'},
  {id:'merge',      label:'종목별',     icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>'},
  {id:'trades',     label:'거래 관리',  icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>'},
  {id:'tradegroup', label:'종목별 거래', icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>'},
  {id:'history',    label:'손익 그래프', icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>'},
  {id:'div',        label:'배당',       icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>'},
  {id:'asset',      label:'부동산',     icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>'},
  {id:'plan',       label:'투자 계획',  icon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-6"/></svg>'},
];

// TAB_ORDER: localStorage 복원 (새 탭이 추가돼도 안전하게 병합)
let TAB_ORDER = (function() {
  const saved = lsGet(TAB_ORDER_KEY, null);
  if (saved) {
    // 구버전(id 배열) 또는 신버전({id,hidden} 배열) 모두 지원
    const items = Array.isArray(saved) ? saved.map(v => typeof v === 'string' ? { id: v, hidden: false } : v) : [];
    const filtered = items.filter(item => item.id !== 'stocks' && item.id !== 'gsheet');
    const ordered = filtered.map(item => {
      const def = TAB_DEFAULTS.find(t => t.id === item.id);
      return def ? { ...def, hidden: item.hidden || false } : null;
    }).filter(Boolean);
    TAB_DEFAULTS.forEach(t => { if (!ordered.find(o => o.id === t.id)) ordered.push({ ...t, hidden: false }); });
    return ordered;
  }
  return TAB_DEFAULTS.map(t => ({ ...t, hidden: false }));
})();

function saveTabOrder() {
  // id와 hidden 상태 함께 저장
  lsSave(TAB_ORDER_KEY, TAB_ORDER.map(t => ({ id: t.id, hidden: t.hidden || false })));
}

// ── 탭바 렌더링
function buildTabBar() {
  const vs = $el('viewSwitcher');
  if (!vs) return;
  vs.innerHTML = '';

  // 오른쪽 고정 버튼(stocks/gsheet) active 처리
  ['stocks', 'gsheet'].forEach(function(key) {
    const btn = $el('fixed-btn-' + key);
    if (btn) btn.classList.toggle('active', currentView === key);
  });

  TAB_ORDER.forEach(tab => {
    if (tab.hidden) return; // 숨김 탭 제외
    const isActive = currentView === tab.id;
    const btn = document.createElement('button');
    btn.className = 'vs-btn v-' + tab.id + (isActive ? ' active' : '');
    btn.dataset.tabId = tab.id;
    btn.setAttribute('draggable', true);
    btn.innerHTML = `<span class="vs-btn-icon">${tab.icon || ''}</span><span class="vs-btn-label">${tab.label}</span>`;
    btn.addEventListener('click', () => switchView(tab.id));
    btn.addEventListener('dragstart', e => { e.dataTransfer.setData('tabId', tab.id); btn.classList.add('dragging'); });
    btn.addEventListener('dragend', () => btn.classList.remove('dragging'));
    btn.addEventListener('dragover', e => { e.preventDefault(); btn.classList.add('drag-over'); });
    btn.addEventListener('dragleave', () => btn.classList.remove('drag-over'));
    btn.addEventListener('drop', e => {
      e.preventDefault(); btn.classList.remove('drag-over');
      const fromId = e.dataTransfer.getData('tabId');
      if (fromId === tab.id) return;
      const fi = TAB_ORDER.findIndex(t => t.id === fromId);
      const ti = TAB_ORDER.findIndex(t => t.id === tab.id);
      if (fi === -1 || ti === -1) return;
      const [moved] = TAB_ORDER.splice(fi, 1);
      TAB_ORDER.splice(ti, 0, moved);
      saveTabOrder(); buildTabBar();
    });
    vs.appendChild(btn);
  });
  buildCompactMobileTabs();
}

// 모바일은 자주 쓰는 네 화면을 먼저 노출하고, 기존 보기 순서·숨김 설정을 존중합니다.
function buildCompactMobileTabs() {
  const nav = $el('mobileNavInner');
  if (!nav) return;
  const container = $el('mobileNav');
  if (!container) return;
  const priorOpen = container.dataset.expanded === 'true';
  const primaryIds = ['acct','trades','history','div'];
  const labels = {acct:'보유',trades:'거래',history:'손익',div:'배당'};
  const shown = TAB_ORDER.filter(t => !t.hidden);
  const main = primaryIds.map(id => shown.find(t => t.id === id)).filter(Boolean);
  const rest = shown.filter(t => !primaryIds.includes(t.id));
  const row = document.createElement('div');
  row.className = 'mobile-view-primary';
  function makeButton(tab, compact) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.mobileView = tab.id;
    button.className = 'mobile-view-button' + (currentView === tab.id ? ' active' : '');
    button.setAttribute('aria-pressed', String(currentView === tab.id));
    button.textContent = compact ? labels[tab.id] : tab.label;
    button.addEventListener('click', event => {
      if (compact) {
        container.dataset.expanded = 'false';
      }
      switchView(tab.id);
      if (event.detail === 0) nav.querySelector('[data-mobile-view="' + tab.id + '"]')?.focus({preventScroll:true});
    });
    return button;
  }
  main.forEach(t => row.appendChild(makeButton(t,true)));
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'mobile-view-button mobile-view-more';
  more.textContent = '더보기';
  more.setAttribute('aria-controls', 'mobile-view-extras toolbar-utilities');
  const otherActive = rest.find(t => t.id === currentView);
  if (otherActive) more.setAttribute('aria-label', '더보기 · 현재 '+otherActive.label);
  const extra = document.createElement('div');
  extra.id = 'mobile-view-extras';
  extra.className = 'mobile-view-extra';
  rest.forEach(t => extra.appendChild(makeButton(t,false)));
  function setExpanded(expanded) {
    container.dataset.expanded = String(expanded);
    more.setAttribute('aria-expanded', String(expanded));
    extra.hidden = !expanded || rest.length === 0;
  }
  more.addEventListener('click', () => setExpanded(container.dataset.expanded !== 'true'));
  setExpanded(priorOpen || Boolean(otherActive));
  row.appendChild(more);
  nav.replaceChildren(row,extra);
}

// ── 탭 순서 설정 패널
// 탭 설정 함수들은 views_system_tabsettings.js 로 분리

// ════════════════════════════════════════════════════════════════
//  뷰 라우터
// ════════════════════════════════════════════════════════════════
let currentView = 'acct';

const TABS_NO_CHARTS = new Set(['trades','tradegroup','history','div','asset','stocks','gsheet']);
function shouldRenderCharts(viewId) {
  const v = viewId || currentView;
  return !TABS_NO_CHARTS.has(v)&&!(v==='plan'&&typeof _operatingManaged734_==='function'&&_operatingManaged734_());
}
const PERF_MODE = (function() {
  try {
    const qsOn = /(?:\?|&)perf=1(?:&|$)/.test(location.search || '');
    const savedOn = localStorage.getItem('pf_perf_mode') === '1';
    return qsOn || savedOn;
  } catch (_) {
    return false;
  }
})();
const PERF_STATS = {};

function _perfRun(label, fn) {
  if (!PERF_MODE || typeof performance === 'undefined' || typeof fn !== 'function') return fn();
  const t0 = performance.now();
  const result = fn();
  const ms = performance.now() - t0;
  const row = PERF_STATS[label] || (PERF_STATS[label] = { count: 0, totalMs: 0, maxMs: 0 });
  row.count += 1;
  row.totalMs += ms;
  if (ms > row.maxMs) row.maxMs = ms;

  if (row.count % 10 === 0) {
    const avg = row.totalMs / row.count;
    const rounded = {
      count: row.count,
      avgMs: +avg.toFixed(2),
      maxMs: +row.maxMs.toFixed(2),
      lastMs: +ms.toFixed(2),
    };
    logInfo('PERF', `${label}`, rounded);
  }
  window.__PF_PERF_STATS = PERF_STATS;
  return result;
}
window.__pfPerfRun = _perfRun;
window.__pfPerfMode = PERF_MODE;
window.__pfPerfSnapshot = function() {
  return JSON.parse(JSON.stringify(PERF_STATS));
};
window.__pfPerfReset = function() {
  Object.keys(PERF_STATS).forEach(k => delete PERF_STATS[k]);
  window.__PF_PERF_STATS = PERF_STATS;
};

function switchView(v) {
  currentView = v;
  // 탭 전환 시 해당 탭 캐시만 무효화 → 항상 새로 그림
  invalidateViewCache(v);
  try {
    _perfRun(`switchView:${v}`, () => {
      buildTabBar();
      renderView();
      if (shouldRenderCharts(v)) renderDonut();
    });
  } catch(e) { console.warn('뷰 전환 실패:', e); buildTabBar(); }
  const charts = $el('chartsRow');
  if (charts) charts.style.display = shouldRenderCharts(v) ? '' : 'none';
}

// ── 뷰 캐시: 동일 탭·동일 데이터 상태면 재렌더 생략
const _viewCache = {};

function _getDataHash() {
  // ★ [최적화] 거래 전체를 sort()하던 O(n log n) 방식 → O(n) 수치 체크섬으로 교체
  // 변경 감지 목적: 거래 추가/삭제/수정 모두 감지 가능
  // id XOR + qty·price 누적합 조합 → 같은 건수라도 내용이 바뀌면 달라짐
  let tradeIdXor = 0, tradeQtySum = 0, tradePriceSum = 0;
  for (let i = 0; i < rawTrades.length; i++) {
    const t = rawTrades[i];
    // id가 숫자 형태이면 XOR, 아니면 length를 가중치로 사용
    const idNum = parseInt(t?.id || '0', 10) || (String(t?.id || '').length * (i + 1));
    tradeIdXor  ^= (idNum & 0xFFFFFFFF);
    tradeQtySum   += (Number(t?.qty   || 0) * (i + 1));
    tradePriceSum += (Number(t?.price || 0) * (i + 1));
  }
  const tradeChecksum = tradeIdXor + '_' + (tradeQtySum | 0) + '_' + (tradePriceSum | 0);

  return (typeof _operatingReadRevision734!=='undefined'?_operatingReadRevision734:0) + '|' + rawTrades.length + '|' +
    tradeChecksum + '|' +
    (EDITABLE_PRICES.length) + '|' +
    (rawHoldings.length) + '|' +
    (lastUpdated || '') + '|' +
    (typeof _portfolioDataKey === 'function' ? _portfolioDataKey() : '') + '|' +
    // Dividend values may change without changing the payer count.
    JSON.stringify(DIVDATA || {}) + '|' +
    (typeof acctFilter !== 'undefined' ? acctFilter : '') + '|' +
    (typeof typeFilter !== 'undefined' ? typeFilter : '') + '|' +
    (typeof _tradeFilter !== 'undefined' ? JSON.stringify(_tradeFilter) : '') + '|' +
    (typeof _tgFilter !== 'undefined' ? JSON.stringify(_tgFilter) : '') + '|' +
    (typeof _divHideZeroQty !== 'undefined' ? _divHideZeroQty : '');
}

function invalidateViewCache(viewId) {
  if (viewId) delete _viewCache[viewId];
  else Object.keys(_viewCache).forEach(k => delete _viewCache[k]);
}

function renderView(forceRender) {
  const area = $el('view-area');
  if (!area) return;
  area.dataset.activeView = currentView;
  const currentReadKey=typeof _operatingManaged734_==='function'&&_operatingManaged734_()?String(getGsheetConnectionGeneration()):'legacy';
  const sameReadConnection=area.dataset.operatingReadKey734===currentReadKey;

  // 현재가 polling 등 공통 데이터 갱신은 손익 조회 DOM을 다시 만들 이유가 없습니다.
  // 손익 화면은 명시적 조회 결과를 자체 상태로 관리하므로 현재 탭에서는 그대로 유지합니다.
  if (!forceRender && sameReadConnection && currentView === 'history' && area.dataset.renderedView === 'history') return;

  const hash = _getDataHash();
  const cacheKey = currentView + '|' + hash;

  // 캐시 히트: 같은 탭·같은 데이터이고, 실제 DOM도 해당 탭일 때만 재렌더 생략한다.
  // 다른 탭의 DOM이 남아 있는데 데이터 캐시만 일치하면 잘못된 화면이 유지될 수 있다.
  if (!forceRender && sameReadConnection && _viewCache[currentView] === cacheKey && area.dataset.renderedView === currentView) return;

  _viewCache[currentView] = cacheKey;

  _perfRun(`renderView:${currentView}`, () => {
    if(['acct','sector','merge'].includes(currentView)&&typeof _operatingManaged734_==='function'&&_operatingManaged734_()&&_operatingReadContext734_()?.state!=='verified')area.innerHTML='<p class="empty-msg">검증된 운영 보유 자료 미확인 · 0건 또는 0원으로 확정하지 않습니다.</p>';
    else if (currentView === 'acct')       renderAcctView(area);
    else if (currentView === 'sector')     renderSectorView(area);
    else if (currentView === 'merge')      renderMergeView(area);
    else if (currentView === 'trades')     renderTradesView(area);
    else if (currentView === 'tradegroup') renderTradeGroupView(area);
    else if (currentView === 'history')    renderHistoryView(area);
    else if (currentView === 'div')        renderDivView(area, area.dataset.renderedView === 'div');
    else if (currentView === 'asset')      renderAssetView(area);
    else if (currentView === 'plan')       renderPlanView(area);
    else if (currentView === 'stocks')     {if(typeof _renderOperatingMaster734_!=='function'||!_renderOperatingMaster734_(area))renderStocksView(area);}
    else if (currentView === 'gsheet')     {if(typeof _renderOperatingConnection734_!=='function'||!_renderOperatingConnection734_(area))renderGsheetView(area);}
    if(['acct','sector','merge'].includes(currentView)&&typeof _operatingReadContext734_==='function'){
      const c=_operatingReadContext734_();if(c?.state==='verified'){
        const note=document.createElement('div');note.className='txt-muted-68';note.textContent='상세: '+c.date+' 확정 평가 · 상단 잠정 평가는 별도 기준';area.prepend(note);
      }
    }
    area.dataset.operatingReadKey734=currentReadKey;
    area.dataset.renderedView = currentView;
  });
}

// ════════════════════════════════════════════════════════════════
//  계좌 순서 관리
// ════════════════════════════════════════════════════════════════
let ACCT_ORDER = lsGet(ACCT_ORDER_KEY, ['전체']);

function saveAcctOrder() { lsSave(ACCT_ORDER_KEY, ACCT_ORDER); }

function syncAcctOrder() {
  [].concat(rawHoldings, rawTrades).forEach(function(h) {
    if (!h.acct) return;
    getOrAssignColor(h.acct);
    if (!ACCT_ORDER.includes(h.acct)) { ACCT_ORDER.push(h.acct); saveAcctOrder(); }
  });
}

// ════════════════════════════════════════════════════════════════
//  날짜 뱃지 업데이트
// ════════════════════════════════════════════════════════════════
function updateDateBadge(dateStr, isToday) {
  const badge = $el('dateBadge');
  if (!badge) return;
  const digits = (dateStr || '').replace(/\D/g, '');
  const normalized = digits.length >= 8
    ? digits.slice(0,4) + '.' + digits.slice(4,6) + '.' + digits.slice(6,8)
    : (dateStr || '').replace(/-/g, '.').slice(0, 10);
  const todayLabel = getDateStr(0).replace(/-/g, '.');
  const _isToday = (isToday === undefined) ? (normalized === todayLabel) : isToday;
  badge.textContent = _isToday ? normalized + ' 실시간' : normalized + ' 종가';
  badge.style.display = 'inline-block';
  badge.className = _isToday ? 'date-badge date-badge-live' : 'date-badge';
}

// ════════════════════════════════════════════════════════════════
//  데이터 백업/복원
// ════════════════════════════════════════════════════════════════
function exportData() {
  if(typeof _operatingManaged734_==='function'&&_operatingManaged734_()){_exportOperatingReport734_();return;}
  const data = getPortfolioBackupState();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const d = new Date();
  a.download = `portfolio_${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function getPortfolioBackupState() {
  ensureAccountsMaster();
  const accounts = ACCOUNTS_MASTER.map(item => ({ ...item, color:ACCT_COLORS[item.displayName] || item.color || '', sortOrder:ACCT_ORDER.indexOf(item.displayName) >= 0 ? ACCT_ORDER.indexOf(item.displayName) : item.sortOrder }));
  const accountIds = Object.fromEntries(accounts.map(item => [item.displayName, item.id]));
  const isaAccount = accounts.find(item => item.taxType === 'ISA');
  const isaHasSource = isaAccount && (_planSettings?.isaJoinDate || _planSettings?.isaMaturityDate || Number(_planSettings?.isaContributionLimit) > 0 || Number(_planSettings?.isaContributionUsed) > 0);
  return BackupSchema.createBackup({
    dataAsOf: lastUpdated || null, accounts,
    transactions: rawTrades.map(item => ({ ...item, accountId: accountIds[item.acct] || null })),
    portfolio: { stockCodes: STOCK_CODE, editablePrices: EDITABLE_PRICES, prices: savedPrices, priceDates: savedPriceDates, lastUpdated, sectorColors: SECTOR_COLORS, fundDirect, holdings: rawHoldings },
    dividends: DIVDATA, realEstate: REAL_ESTATE, loan: LOAN, loanSchedule: LOAN_SCHEDULE, realEstateValueHistory: RE_VALUE_HIST,
    planSettings: typeof _planSettings === 'object' ? _planSettings : {},
    isaAccounts: isaHasSource ? [{ accountId: isaAccount.id, accountType: _planSettings.isaExemptType || null, joinDate: _planSettings.isaJoinDate || null, maturityDate: _planSettings.isaMaturityDate || null, contributionLimit: Number(_planSettings.isaContributionLimit || 0), contributionUsed: Number(_planSettings.isaContributionUsed || 0), contributionAvailable: Math.max(0, Number(_planSettings.isaContributionLimit || 0) - Number(_planSettings.isaContributionUsed || 0)) }] : [],
    targets: _planSettings?.targets || {}, stockSettings: {},
  });
}

function _applyValidatedPortfolioState(data) {
  const accountById = Object.fromEntries(data.accounts.map(item => [item.id, item]));
  const restoredTrades = data.transactions.map(item => ({ ...item, acct: accountById[item.accountId]?.displayName || item.acct || '' }));
  ACCOUNTS_MASTER.length = 0; data.accounts.forEach(item => ACCOUNTS_MASTER.push({ ...item })); saveAccountsMaster();
  rawTrades.length = 0; restoredTrades.forEach(item => rawTrades.push(item));
  Object.keys(STOCK_CODE).forEach(k => delete STOCK_CODE[k]); Object.assign(STOCK_CODE, data.portfolio.stockCodes || {});
  Object.keys(ACCT_COLORS).forEach(k => delete ACCT_COLORS[k]); data.accounts.forEach(item => { ACCT_COLORS[item.displayName] = item.color || ''; });
  ACCT_ORDER.length = 0; [...data.accounts].sort((a,b) => a.sortOrder-b.sortOrder).forEach(item => ACCT_ORDER.push(item.displayName));
  const taxLabels = { GENERAL:'일반', ISA:'ISA', PENSION_SAVINGS:'연금', IRP:'IRP', UNCLASSIFIED:'' };
  Object.keys(ACCT_TAX_TYPES).forEach(k => delete ACCT_TAX_TYPES[k]); data.accounts.forEach(item => { if (taxLabels[item.taxType]) ACCT_TAX_TYPES[item.displayName] = taxLabels[item.taxType]; });
  Object.keys(LOAN).forEach(k => delete LOAN[k]); Object.assign(LOAN, data.loan);
  Object.keys(REAL_ESTATE).forEach(k => delete REAL_ESTATE[k]); Object.assign(REAL_ESTATE, data.realEstate);
  EDITABLE_PRICES.length = 0; (data.portfolio.editablePrices || []).forEach(item => EDITABLE_PRICES.push(item));
  Object.keys(SECTOR_COLORS).forEach(k => delete SECTOR_COLORS[k]); Object.assign(SECTOR_COLORS, data.portfolio.sectorColors || {});
  Object.keys(savedPrices).forEach(k => delete savedPrices[k]); Object.assign(savedPrices, data.portfolio.prices || {});
  Object.keys(savedPriceDates).forEach(k => delete savedPriceDates[k]); Object.assign(savedPriceDates, data.portfolio.priceDates || {});
  lastUpdated = data.portfolio.lastUpdated || null;
  Object.keys(DIVDATA).forEach(k => delete DIVDATA[k]); Object.assign(DIVDATA, data.dividends);
  Object.keys(fundDirect).forEach(k => delete fundDirect[k]); Object.assign(fundDirect, data.portfolio.fundDirect || {});
  LOAN_SCHEDULE.length = 0; data.loanSchedule.forEach(item => LOAN_SCHEDULE.push(item));
  RE_VALUE_HIST.length = 0; (data.realEstateValueHistory || []).forEach(item => RE_VALUE_HIST.push(item));
  if (typeof _planSettings === 'object') { Object.keys(_planSettings).forEach(k => delete _planSettings[k]); Object.assign(_planSettings, data.planSettings); if (typeof _savePlanSettings === 'function') _savePlanSettings(); }
  syncHoldingsFromTrades(); saveHoldings(); syncAcctOrder(); saveAcctColors(); saveAcctOrder(); saveRealEstate(); saveSchedule(); lsSave(LOAN_KEY, LOAN); saveAccountsMaster();
}

function importData(input) {
  if(typeof _operatingManaged734_==='function'&&_operatingManaged734_()){showToast('조회 전용 앱에서 복원하지 않습니다. 독립 백업은 운영 원장에서 관리합니다.','warn');if(input)input.value='';return;}
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = BackupSchema.parseAndValidate(e.target.result);
      if (!confirm(`📂 "${file.name}" 파일로 데이터를 복원할까요?\n현재 데이터가 덮어씌워집니다.`)) return;
      const before = getPortfolioBackupState();
      try { _applyValidatedPortfolioState(data); }
      catch (applyError) {
        try { _applyValidatedPortfolioState(before); } catch (_) {}
        throw new Error(`적용 실패로 기존 상태를 복원했습니다: ${applyError.message}`);
      }
      refreshAll();
      if (typeof _mgmtRefresh === 'function') _mgmtRefresh();
      if (typeof buildSectorMgmt === 'function') buildSectorMgmt();
      if (lastUpdated) updateDateBadge(lastUpdated, false);
      input.value = '';
      const reviewCount = data.metadata?.needsUserReview?.length || 0;
      showToast(`복원 완료! 거래 ${rawTrades.length}건 · 계좌 ${data.accounts.length}개${reviewCount ? ` · 확인 필요 ${reviewCount}개` : ''}`, reviewCount ? 'warn' : 'ok');
    } catch(err) { showToast('복원 검증 오류: ' + err.message, 'error'); }
  };
  reader.readAsText(file);
}

// ── 데이터 초기화 다이얼로그
function openResetDialog() {
  if(typeof _operatingManaged734_==='function'&&_operatingManaged734_()){showToast('조회 전용 앱에서는 금융 원장 초기화를 사용하지 않습니다.','warn');return;}
  if ($el('resetOverlay')) {
    $el('resetOverlay').style.display = 'flex';
    return;
  }
  document.body.insertAdjacentHTML('beforeend', `
  <div id="resetOverlay"
    style="display:flex;position:fixed;inset:0;background:var(--c-black-82);z-index:9900;justify-content:center;align-items:center;padding:clamp(8px,4vw,16px)">
    <div style="background:var(--s1);border:1px solid var(--c-red-40);border-radius:14px;width:100%;max-width:440px">
      <div style="padding:18px 22px 14px;border-bottom:1px solid var(--border)">
        <h3 style="margin:0 0 4px;font-size:1rem;font-weight:700;color:var(--red-lt)">🗑 데이터 초기화</h3>
        <p class="txt-73-muted">초기화할 항목을 선택하세요. 이 작업은 되돌릴 수 없어요.</p>
      </div>
      <div style="padding:16px 22px;display:flex;flex-direction:column;gap:10px">
        <label class="list-item-row"><input type="checkbox" id="rst-trades" checked class="checkbox-red"/><div><div class="fw-600">거래 이력</div><div class="txt-muted-68">rawTrades 전체 · 보유종목(rawHoldings)도 함께 초기화</div></div></label>
        <label class="list-item-row"><input type="checkbox" id="rst-stocks" checked class="checkbox-red"/><div><div class="fw-600">종목 목록 &amp; 종목코드</div><div class="txt-muted-68">EDITABLE_PRICES · STOCK_CODE 전체</div></div></label>
        <label class="list-item-row"><input type="checkbox" id="rst-sectors" checked class="checkbox-red"/><div><div class="fw-600">섹터 색상 설정</div><div class="txt-muted-68">커스텀 섹터 색상 → 기본값으로 복원</div></div></label>
        <label class="list-item-row"><input type="checkbox" id="rst-accts" checked class="checkbox-red"/><div><div class="fw-600">계좌 목록 &amp; 색상</div><div class="txt-muted-68">ACCT_COLORS · ACCT_ORDER 전체</div></div></label>
        <label class="list-item-row"><input type="checkbox" id="rst-realestate" class="checkbox-red"/><div><div class="fw-600">부동산 &amp; 대출 데이터</div><div class="txt-muted-68">REAL_ESTATE · LOAN · LOAN_SCHEDULE · RE_VALUE_HIST</div></div></label>
        <label class="list-item-row"><input type="checkbox" id="rst-prices" class="checkbox-red"/><div><div class="fw-600">현재가 캐시</div><div class="txt-muted-68">savedPrices · savedPriceDates · lastUpdated</div></div></label>
        <div id="rst-confirm-wrap" style="display:none;margin-top:4px">
          <div style="background:var(--c-red-08);border:1px solid rgba(239,68,68,.25);border-radius:8px;padding:10px 14px;font-size:.75rem;color:var(--red-lt);margin-bottom:10px">
            ⚠️ 선택한 데이터가 영구 삭제됩니다. 계속하려면 아래에 <b>초기화</b> 를 입력하세요.
          </div>
          <input id="rst-confirm-input" type="text" placeholder="초기화"
            style="width:100%;background:var(--s2);border:1px solid var(--c-red-40);border-radius:var(--ui-command-radius,var(--radius-control));padding:8px 12px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))"/>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 22px 16px;border-top:1px solid var(--border);gap:8px">
<button data-system-action="reset-next" class="btn-amber">다음 →</button>
        <div class="flex-gap8">
          <button data-system-action="reset-cancel" class="btn-ghost-muted">취소</button>
          <button data-system-action="reset-apply" class="btn-danger-lg">🗑 초기화 실행</button>
        </div>
      </div>
    </div>
  </div>`);
}

function applyReset() {
  const confirmInput = $el('rst-confirm-input');
  if (!confirmInput || confirmInput.value.trim() !== '초기화') {
    showToast('"초기화" 를 정확히 입력해야 실행됩니다.', 'warn');
    $el('rst-confirm-wrap').style.display = 'block';
    if (confirmInput) confirmInput.focus();
    return;
  }

  const keys = {
    trades:     $el('rst-trades')?.checked,
    stocks:     $el('rst-stocks')?.checked,
    sectors:    $el('rst-sectors')?.checked,
    accts:      $el('rst-accts')?.checked,
    realestate: $el('rst-realestate')?.checked,
    prices:     $el('rst-prices')?.checked,
  };

  if (keys.trades) {
    rawTrades.length = 0; rawHoldings.length = 0;
    Object.keys(DIVDATA).forEach(k => delete DIVDATA[k]);
    lsRemove(TRADES_KEY); lsRemove(HOLDINGS_KEY); lsRemove(DIVDATA_KEY);
  }
  if (keys.stocks) {
    EDITABLE_PRICES.length = 0;
    Object.keys(STOCK_CODE).forEach(k => delete STOCK_CODE[k]);
    Object.keys(fundDirect).forEach(k => delete fundDirect[k]);
    lsRemove(EDITABLES_KEY); lsRemove(STOCKCODE_KEY); lsRemove(FUNDDIRECT_KEY);
  }
  if (keys.sectors) {
    lsRemove(SECTOR_COLORS_KEY);
    Object.keys(SECTOR_COLORS).forEach(k => delete SECTOR_COLORS[k]);
  }
  if (keys.accts) {
    Object.keys(ACCT_COLORS).forEach(k => delete ACCT_COLORS[k]);
    ACCT_ORDER.length = 0;
    lsRemove(ACCT_COLORS_KEY); lsRemove(ACCT_ORDER_KEY);
  }
  if (keys.trades && keys.stocks && keys.sectors && keys.accts && keys.realestate && keys.prices) {
    lsRemove(TAB_ORDER_KEY);
    TAB_ORDER.length = 0;
    TAB_DEFAULTS.forEach(t => TAB_ORDER.push({...t}));
  }
  if (keys.prices) {
    Object.keys(savedPrices).forEach(k => delete savedPrices[k]);
    Object.keys(savedPriceDates).forEach(k => delete savedPriceDates[k]);
    lastUpdated = null;
    lsRemove(PRICES_KEY); lsRemove(PRICE_DATES_KEY); localStorage.removeItem(LAST_UPDATED_KEY);
  }
  if (keys.realestate) {
    Object.keys(REAL_ESTATE).forEach(k => delete REAL_ESTATE[k]);
    Object.keys(LOAN).forEach(k => delete LOAN[k]);
    LOAN_SCHEDULE.length = 0; RE_VALUE_HIST.length = 0;
    lsRemove(REALESTATE_KEY); lsRemove(LOAN_KEY); lsRemove(LOAN_SCHEDULE_KEY); lsRemove(RE_VALUE_KEY);
  }

  $el('resetOverlay').style.display = 'none';

  const labels = [];
  if (keys.trades)     labels.push('거래이력');
  if (keys.stocks)     labels.push('종목목록');
  if (keys.sectors)    labels.push('섹터색상');
  if (keys.accts)      labels.push('계좌목록');
  if (keys.realestate) labels.push('부동산/대출');
  if (keys.prices)     labels.push('현재가캐시');

  recomputeRows();
  refreshAll();
  showToast('초기화 완료: ' + labels.join(', '), 'ok');
}

// ════════════════════════════════════════════════════════════════
//  renderHistoryView — 손익 그래프 (스냅샷 이력 기반)
// ════════════════════════════════════════════════════════════════
