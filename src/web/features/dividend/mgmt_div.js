// ── 배당 관리 상수
const FREQ_OPTIONS = ['-', '월배당', '분기', '반기', '연간'];
const DIV_AUTO_SOURCE_LABEL = 'ETF SEIBro · 일반 종목 공공데이터';
const DIV_GF_SOURCE_LABEL = '과거 GOOGLEFINANCE 자료(최신 확인 안 됨)';
const DIV_PUBLIC_KEY = 'public_data_api_key';
const DIV_MANUAL_GUIDE = '공공데이터포털 키가 있으면 KRX상장종목정보로 종목코드를 공식명/법인번호에 매핑한 뒤 주식배당정보를 조회합니다.';
const MONTHS_OPTIONS = {
  '-':    [],
  '월배당': [1,2,3,4,5,6,7,8,9,10,11,12],
  '분기':  [[1,4,7,10],[2,5,8,11],[3,6,9,12]],
  '반기':  [[1,7],[2,8],[3,9],[4,10],[5,11],[6,12]],
  '연간':  [1,2,3,4,5,6,7,8,9,10,11,12],
};

// ── 공통 인라인 메시지 헬퍼 (계좌·섹터·종목 관리 탭 공용)
function showMgmtMsg(id, text, isError) {
  const el = $el(id);
  if(!el) { if(isError) showToast(text, 'error'); return; }
  el.textContent = text;
  el.style.display = 'block';
  if(isError) {
    el.style.background = 'rgba(239,68,68,.13)';
    el.style.color = 'var(--red-lt)';
    el.style.border = '1px solid rgba(239,68,68,.28)';
  } else {
    el.style.background = 'rgba(16,185,129,.13)';
    el.style.color = 'var(--green)';
    el.style.border = '1px solid rgba(16,185,129,.28)';
  }
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.display = 'none'; }, isError ? 3500 : 1800);
}

// ★ 배당 주기 버튼 클릭 핸들러 (buildDivMgmt의 위임 이벤트에서 호출)
function _dvPickFreq(key, freq) {
  // 1. hidden input 값 갱신
  const freqInp = $el('dv_freq_' + key);
  if (freqInp) freqInp.value = freq;

  // 2. 버튼 active 상태 토글
  const grp = $el('dv_freq_grp_' + key);
  if (grp) {
    grp.querySelectorAll('button').forEach(btn => {
      btn.className = _fBtnClass(btn.textContent === freq);
    });
  }

  // 3. MONTHS_OPTIONS에 따라 지급월 자동 채움
  const monthsOpt = MONTHS_OPTIONS[freq];
  const monthsInp = $el('dv_months_' + key);
  if (monthsInp && monthsOpt !== undefined) {
    if (freq === '-') {
      monthsInp.value = '';
    } else if (Array.isArray(monthsOpt) && Array.isArray(monthsOpt[0])) {
      // 2D 배열 (분기·반기): 첫 번째 옵션 자동 선택
      monthsInp.value = monthsOpt[0].join(',');
    } else if (Array.isArray(monthsOpt)) {
      monthsInp.value = monthsOpt.join(',');
    }
  }
}

function _divKey(name) {
  return 'k' + Array.from(String(name || ''))
    .map(ch => ch.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('');
}

// ★ [버그수정] DOM id용 키 — getDivKey(종목코드/종목명) 기반으로 통일
// 기존 _divKey()는 유니코드 hex 인코딩 → getDivKey()와 키 불일치 → 배당 저장 항상 실패
function _divIdKey(name) {
  const base = (typeof getDivKey === 'function') ? getDivKey(name) : name;
  return 'dik_' + String(base || '').replace(/[^A-Za-z0-9\-\.]/g, '_');
}

// ── 배당 관리 DOM 생성 (buildDivMgmt)
// Deliberately not an ordinary ticker key: cached/older viewers calculate
// KRW dividends by matching ticker/name. They must not match these USD events.
// This isolated preview never touches DIVDATA, the ledger or a backend save.
function _validateUsdSourcePreview(payload) {
  if (payload?.schema !== 'usd-dividend-preview-v1' || !Array.isArray(payload.events)
      || !payload.events.length || payload.events.length > 8) throw Error('invalid preview');
  const sourceByTicker = {
    IAU: ['https://www.ishares.com/us/literature/fact-sheet/iau-ishares-gold-trust-fund-fact-sheet-en-us.pdf'],
    BCI: ['https://www.aberdeeninvestments.com/docs?editionId=5e9e5fb4-6a81-48af-9324-b3950138c02c'],
    LTPZ: ['https://massive.com/docs/rest/stocks/corporate-actions/dividends','https://etfiq.com/funds/ltpz/dividends/'],
    EMLC: ['https://etfiq.com/funds/emlc/dividends/'],
    VCLT: ['https://investor.vanguard.com/irr/funds/profile/VCLT.json'],
    EDV: ['https://investor.vanguard.com/irr/funds/profile/EDV.json'],
    VT: ['https://investor.vanguard.com/irr/funds/profile/VT.json'],
    NVDA: ['https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027'],
  };
  const goodDay = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + 'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0,10) === value;
  };
  const seen = new Set();
  return payload.events.map(row => {
    const {ticker,status,currency,amount,exDate,payDate,source,asOf} = row || {};
    if (!Object.hasOwn(sourceByTicker,ticker) || !sourceByTicker[ticker].includes(source) || seen.has(ticker))
      throw Error('invalid preview source');
    seen.add(ticker);
    if (status === 'unavailable') return {ticker,status,source};
    if (ticker === 'IAU') {
      if (status !== 'no_regular_distribution' || amount != null || exDate != null || payDate != null) throw Error('invalid IAU disclosure');
      return {ticker,status,source};
    }
    if (status !== (ticker === 'BCI' ? 'estimate' : 'provider_review') || currency !== 'USD'
        || !Number.isFinite(amount) || amount <= 0 || !goodDay(exDate) || !goodDay(payDate) || payDate < '2026-01-01' || exDate > payDate)
      throw Error('invalid preview event');
    if (source.startsWith('https://etfiq.com/') && (!goodDay(asOf) || asOf < exDate))
      throw Error('invalid ETFIQ evidence date');
    return {ticker,status,amount,exDate,payDate,source,asOf:goodDay(asOf) ? asOf : ''};
  });
}

// Validate the historical position against current holdings, never substitute
// current quantity for an event. Dates in this view are US market dates.
function _usdPreviewEligibleShares(ticker, exDate, today, trades, holdings) {
  if (!Array.isArray(trades) || !Array.isArray(holdings) || exDate>today) return null;
  const code = t => String(t?.code || '').trim().toUpperCase();
  const own = trades.filter(t=>code(t)===ticker);
  const current = holdings.filter(t=>code(t)===ticker);
  // A first buy in 2026 is known for NVDA only. For the older funds a
  // pre-2026 ledger position is necessary before any entitlement is inferred.
  const opening = ticker==='NVDA' ? today : '2025-12-31';
  if (!own.length || !own.some(t=>t.tradeType==='buy' && t.date<=opening)) return null;
  const dates=new Map();
  for (const t of own) {
    if (!t.acct || !/^\d{4}-\d{2}-\d{2}$/.test(t.date||'') || t.date>today) return null;
    const k=t.acct+'|'+t.date;
    if (!dates.has(k)) dates.set(k,[]);
    dates.get(k).push(t);
  }
  const validQty=x=>x!==null && x!=='' && Number.isFinite(Number(x)) && Number(x)>0;
  const live=new Map(), eligible=new Map(), actual=new Map();
  for (const day of [...dates.values()].sort((a,b)=>a[0].date.localeCompare(b[0].date))) {
    if (day.length>1 && day.some(t=>!['buy','sell'].includes(t.tradeType))) return null;
    const {acct,date}=day[0];
    const prior=live.get(acct)||0;
    const totals={buy:0,sell:0};
    for (const t of day) {
      if (t.tradeType==='buy'||t.tradeType==='sell') {
        if (!validQty(t.qty)) return null;
        totals[t.tradeType]+=Number(t.qty);
      } else if (!['split','reverse_split'].includes(t.tradeType) || !validQty(t.ratio)) return null;
    }
    const t=day[0];
    const next=t.tradeType==='split'?prior*Number(t.ratio):t.tradeType==='reverse_split'?prior/Number(t.ratio)
      :prior+totals.buy-totals.sell;
    if (!Number.isFinite(next) || next < -1e-8) return null;
    live.set(acct,Math.max(0,next));
    if(date<exDate) eligible.set(acct,Math.max(0,next));
  }
  for (const h of current) {
    if (!h.acct || !validQty(h.qty) || h.fund) return null;
    actual.set(h.acct,(actual.get(h.acct)||0)+Number(h.qty));
  }
  for(const acct of new Set([...live.keys(),...actual.keys()]))
    if (Math.abs((live.get(acct)||0)-(actual.get(acct)||0))>1e-7) return null;
  // Do not interpret a newly registered older ETF in a different account
  // as proof of complete opening-position coverage.
  if (ticker!=='NVDA') for(const acct of new Set([...live.keys(),...actual.keys()])) {
    if (!own.some(t=>t.acct===acct && t.tradeType==='buy' && t.date<='2025-12-31')) return null;
  }
  return [...eligible.values()].reduce((sum,n)=>sum+n,0);
}

async function _loadUsdSourcePreviewFromFile(input) {
  const output = input?.closest('.div-usd-panel')?.querySelector('[data-usd-source-preview-output]');
  const file = input?.files?.[0];
  if (!output || !file) return;
  output.replaceChildren();
  try {
    if (file.size > 16000) throw Error('oversized');
    const rows = _validateUsdSourcePreview(JSON.parse(await file.text()));
    const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6});
    for (const row of rows) {
      const line = document.createElement('div');
      line.className = 'div-usd-row';
      const content = document.createElement('span');
      content.textContent = row.status === 'unavailable' ? row.ticker + ' · 조회 미확인'
        : row.status === 'no_regular_distribution' ? row.ticker + ' · 정기 분배 없음 (운용사 자료)'
        : row.ticker + ' · ' + (row.status === 'estimate' ? '운용사 예상' : '공급사 대조용')
        + ' · 주당 ' + usd.format(row.amount) + ' · 배당락 ' + row.exDate + ' · 지급 ' + row.payDate
        + (row.asOf ? ' · 자료 기준 ' + row.asOf : '');
      if (row.status==='provider_review' || row.status==='estimate') {
        const shares = _usdPreviewEligibleShares(row.ticker,row.exDate,
          typeof _kstTodayStr==='function'?_kstTodayStr():'',
          typeof rawTrades==='undefined'?null:rawTrades,typeof rawHoldings==='undefined'?null:rawHoldings);
        content.textContent += shares===null ? ' · 해당 회차 보유수량 미확인'
          : ' · 배당락 전 '+shares.toLocaleString('ko-KR',{maximumFractionDigits:8})
            +'주 · 세전 '+(row.status==='estimate'?'예상 ':'')+usd.format(shares*row.amount);
      }
      const source = document.createElement('a');
      source.href = row.source;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      source.textContent = row.source.startsWith('https://etfiq.com/') ? 'ETFIQ 출처' : '출처';
      line.append(content,source);
      output.append(line);
    }
  } catch {
    output.textContent = '미리보기 파일을 검증하지 못했어요. 배당 기록은 변경하지 않았어요.';
  } finally {
    input.value = '';
  }
}

const USD_DIVIDEND_KEY_PREFIX = 'USD_DIV_V1:';
function _dividendInstrumentCurrency(ep) {
  const currency = String(ep?.currency || ep?.cur || '').trim().toUpperCase();
  const market = String(ep?.market || '').trim().toUpperCase();
  const us = ['US','USA','NYSE','NASDAQ','AMEX','OTC','NYSEARCA','ARCA'].includes(market);
  if (currency === 'USD' && (!market || us)) return 'USD';
  if ((!currency || currency === 'KRW') && !us && (!market || ['KR','KRX','KOSPI','KOSDAQ','ETF'].includes(market))) return 'KRW';
  return '';
}
function _dividendManualStorage(name) {
  const ep = typeof getEP === 'function' ? getEP(name) : null;
  const currency = _dividendInstrumentCurrency(ep);
  const key = (typeof getDivKey === 'function') ? getDivKey(name) : name;
  if (currency !== 'USD') return {currency,key};
  const code = String(ep?.code || '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9.-]{0,11}$/.test(code)
    ? {currency,key:USD_DIVIDEND_KEY_PREFIX+code} : {currency:'',key:''};
}
function buildDivMgmt() {
  const container = $el('divMgmtBody');
  if (!container) return;

  // 보유 종목 기준으로 DIVDATA 기본값 초기화
  const names = [...new Set(rawHoldings.filter(h => !h.fund).map(h => h.name))];
  const usdNames = new Set(names.filter(name => _dividendManualStorage(name).currency === 'USD'));
  if (typeof rawTrades !== 'undefined' && Array.isArray(rawTrades)) rawTrades.forEach(trade => {
    if (trade?.name && _dividendManualStorage(trade.name).currency === 'USD') usdNames.add(trade.name);
  });
  names.forEach(name => {
    const {currency,key} = _dividendManualStorage(name);
    if (currency === 'KRW' && !DIVDATA[key]) DIVDATA[key] = { perShare: 0, freq: '-', months: [], note: '' };
  });

  const renderItems = (items, label, color) => {
    if (!items.length) return '';
    let section = `<div style="font-size:.66rem;font-weight:800;color:${color};padding:8px 2px 5px;border-bottom:1px solid var(--border)">${label} <span style="color:var(--muted);font-weight:500">${items.length}종목</span></div>`;
    items.forEach(name => {
    const {currency,key} = _dividendManualStorage(name);
    const d = DIVDATA[key] || {};
    const unit = currency === 'USD' ? ' USD' : '원';
    const source = d.providerCheckStatus === 'NO_EVENTS' ? 'SEIBro 조회기간 내 0건 · 기존 자료 유지(무배당 확정 아님)'
      : d.refreshState === 'UNVERIFIED' ? '최신 갱신 미확인 · 기존 자료'
      : d.source === 'MANUAL' ? '수동 입력' : (d.note || '배당 정보 없음');
    const eventCount = Array.isArray(d.events) ? d.events.length : 0;
    section += `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border);padding:10px 2px">
      <div style="min-width:0">
        <div style="font-size:.72rem;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${_escapeHtml(name)}</div>
        <div class="lbl-60-muted-mt">${eventCount ? `배당 ${eventCount}건 · ${_escapeHtml(source)}` : d.perShare > 0 ? `주당 ${Number(d.perShare).toLocaleString()}${unit} · ${_escapeHtml(d.freq || '-')} · ${_escapeHtml(source)}` : _escapeHtml(source)}</div>
      </div>
      <button type="button" data-div-action="manual-open" data-div-name="${_escapeHtml(name)}" class="btn-amber-sm" style="flex-shrink:0">✏️ 입력</button>
    </div>`;
    });
    return section;
  };

  const krwNames = names.filter(name => _dividendManualStorage(name).currency === 'KRW');
  const etfNames = krwNames.filter(name => {
    const ep = typeof getEP === 'function' ? getEP(name) : null;
    return (ep?.assetType || ep?.type) === 'ETF';
  });
  const stockNames = krwNames.filter(name => !etfNames.includes(name));
  const h = renderItems(stockNames, '📈 일반 종목', 'var(--text)')
    + renderItems(etfNames, '🧺 ETF', 'var(--cyan)')
    + renderItems([...usdNames], '미국 상장 · USD 수동 입력', 'var(--cyan)');

  container.innerHTML = h || '<div style="color:var(--muted);font-size:.75rem;padding:20px;text-align:center">보유 종목이 없어요</div>';

}

let _divManualName = '';
function openDivManualEditor(name) {
  const modal = $el('divManualModal');
  if (!modal || !name) return;
  const {currency,key:divKey} = _dividendManualStorage(name);
  if (!currency) { showToast('종목 시장·통화를 확인해주세요. 배당 수동 입력은 KRW·USD만 지원합니다.', 'error'); return; }
  _divManualName = name;
  const d = DIVDATA[divKey] || (currency === 'KRW' ? DIVDATA[name] : null) || { perShare: 0, freq: '-', months: [] };
  const currencyLabel = $el('dv_amt_unit_manual');
  if (currencyLabel) currencyLabel.textContent = '주당 배당금 (' + currency + ')';
  const amountField = $el('dv_amt_manual');
  if (amountField) amountField.placeholder = currency === 'USD' ? '예: 0.25' : '예: 350';
  const freq = d.freq || '-';
  $el('divManualTitle').textContent = `${name} 배당 입력`;
  $el('dv_amt_manual').value = Number(d.perShare || 0) || '';
  $el('dv_freq_manual').value = freq;
  $el('dv_months_manual').value = Array.isArray(d.months) ? d.months.join(',') : '';
  const group = $el('dv_freq_grp_manual');
  group.innerHTML = FREQ_OPTIONS.map(f => `<button type="button" data-div-freq-key="manual" data-div-freq="${_escapeHtml(f)}" class="${_fBtnClass(freq === f)}">${_escapeHtml(f)}</button>`).join('');
  const events = Array.isArray(d.events) ? d.events : [];
  $el('divManualEvents').innerHTML = '';
  if (events.length) events.forEach(event => addDivManualEventRow(event));
  else addDivManualEventRow();
  modal.style.display = 'flex';
  setTimeout(() => $el('dv_amt_manual')?.focus(), 30);
}

function addDivManualEventRow(event) {
  const container = $el('divManualEvents');
  if (!container) return;
  const row = document.createElement('div');
  const usd = _dividendManualStorage(_divManualName).currency === 'USD';
  const unit = usd ? 'USD' : '원';
  row.className = 'div-manual-event-row';
  row.style.cssText = `display:grid;grid-template-columns:${window.innerWidth <= 480 ? '1fr 1fr' : '1fr 1fr 90px 30px'};gap:5px;align-items:end;margin-bottom:6px`;
  row.innerHTML = `
    <label class="lbl-60-muted-mt">${usd ? '배당락 전 보유 확인일' : '배당 기준일'}<input type="date" data-div-event="date" value="${_escapeHtml(String(event?.date || '').slice(0, 10))}" class="input-full-73" style="margin-top:3px"/></label>
    <label class="lbl-60-muted-mt">지급일<input type="date" data-div-event="payDate" value="${_escapeHtml(String(event?.payDate || '').slice(0, 10))}" class="input-full-73" style="margin-top:3px"/></label>
    <label class="lbl-60-muted-mt">주당 금액<input type="number" min="0" step="any" data-div-event="amount" value="${Number(event?.amount || 0) || ''}" placeholder="${unit}" class="input-full-73" style="margin-top:3px"/><span style="display:flex;align-items:center;gap:4px;margin-top:4px;white-space:nowrap;font-size:.59rem"><input type="checkbox" data-div-event="receivedConfirmed" ${event?.receivedConfirmed === true ? 'checked' : ''}/> 입금 확인 (수동)</span><input type="number" min="0" step="any" data-div-event="netReceived" value="${event?.netReceived != null && Number.isFinite(Number(event.netReceived)) ? Number(event.netReceived) : ''}" placeholder="세후 실입금 총액(${unit})" title="해당 배당 이벤트 전체 실제 입금액, 주당 금액 아님" class="input-full-73" style="margin-top:4px"/><input type="number" min="0" step="any" data-div-event="withheldTax" value="${event?.withheldTax != null && Number.isFinite(Number(event.withheldTax)) ? Number(event.withheldTax) : ''}" placeholder="원천징수 총액(${unit})" title="해당 배당 이벤트 전체 실제 원천징수액, 주당 금액 아님" class="input-full-73" style="margin-top:4px"/></label>
    <button type="button" data-div-action="manual-event-remove" class="btn-cancel-sm" title="배당 건 삭제">−</button>`;
  container.appendChild(row);
}

function removeDivManualEventRow(button) {
  const row = button?.closest?.('.div-manual-event-row');
  if (row) row.remove();
  if (!$el('divManualEvents')?.children.length) addDivManualEventRow();
}

function closeDivManualEditor() {
  const modal = $el('divManualModal');
  if (modal) modal.style.display = 'none';
  _divManualName = '';
}

async function saveDivManualEditor() {
  if (!_divManualName) return;
  const savedName = _divManualName;
  const {currency,key:divKey} = _dividendManualStorage(savedName);
  if (!currency || !divKey) { showToast('종목 시장·통화를 확인해주세요.', 'error'); return; }
  const perShare = Number($el('dv_amt_manual')?.value || 0);
  const freq = $el('dv_freq_manual')?.value || '-';
  const months = String($el('dv_months_manual')?.value || '').split(',')
    .map(m => Number(m.trim())).filter(m => Number.isInteger(m) && m >= 1 && m <= 12);
  const events = [...document.querySelectorAll('#divManualEvents .div-manual-event-row')].map(row => {
    const netText = String(row.querySelector('[data-div-event="netReceived"]')?.value || '').trim();
    const taxText = String(row.querySelector('[data-div-event="withheldTax"]')?.value || '').trim();
    return {
      date: row.querySelector('[data-div-event="date"]')?.value || '',
      payDate: row.querySelector('[data-div-event="payDate"]')?.value || '',
      amount: Number(row.querySelector('[data-div-event="amount"]')?.value || 0),
      receivedConfirmed: row.querySelector('[data-div-event="receivedConfirmed"]')?.checked === true,
      ...(netText !== '' ? {netReceived:Number(netText)} : {}),
      ...(taxText !== '' ? {withheldTax:Number(taxText)} : {}),
      source: 'MANUAL',
    };
  }).filter(event => event.date || event.payDate || event.amount).sort((a, b) => a.date.localeCompare(b.date));
  if (events.some(event => !/^\d{4}-\d{2}-\d{2}$/.test(event.date) || !Number.isFinite(event.amount) || event.amount <= 0)) {
    showToast('각 배당 건의 기준일과 주당 금액을 확인해주세요', 'error'); return;
  }
  // One code and payment event is one economic dividend, regardless of
  // repeated UI rows. Do not silently sum duplicated events into cashflow.
  const uniqueDividendKeys = new Set();
  for (const ev of events) {
    const key = [ev.date,ev.payDate,ev.amount].join('|');
    if (uniqueDividendKeys.has(key)) {
      showToast('동일한 배당 기준일·지급일·주당 금액이 중복됐습니다.', 'error'); return;
    }
    uniqueDividendKeys.add(key);
  }
  if (events.some(ev =>
      (ev.netReceived !== undefined
        && (!Number.isFinite(ev.netReceived) || ev.netReceived < 0))
      || (ev.withheldTax !== undefined
        && (!Number.isFinite(ev.withheldTax) || ev.withheldTax < 0))
      || (!ev.receivedConfirmed
        && (ev.netReceived !== undefined || ev.withheldTax !== undefined)))) {
    showToast('세후 실입금·원천징수 총액은 입금 확인된 건에만 0 이상으로 입력해주세요.', 'error'); return;
  }
  // Never equate an event or elapsed pay date with actual receipt.
  if (events.some(event => event.receivedConfirmed
      && (!/^\d{4}-\d{2}-\d{2}$/.test(event.payDate) || event.payDate > _kstTodayStr()))) {
    showToast('입금 확인은 지급일이 지난 배당 건만 선택할 수 있습니다.', 'error'); return;
  }
  if (!Number.isFinite(perShare) || perShare < 0) { showToast('주당 배당금 숫자를 확인해주세요.', 'error'); return; }
  if (!events.length && perShare <= 0) { showToast('배당 건 또는 예상 주당 배당금을 입력해주세요', 'error'); return; }
  if (!events.length && (freq === '-' || months.length === 0)) { showToast('예상 배당의 지급 주기와 지급 월을 입력해주세요', 'error'); return; }
  const eventMonths = events.map(event => Number((event.payDate || event.date).slice(5, 7))).filter(Boolean);
  const savedMonths = [...new Set([...months, ...eventMonths])].sort((a, b) => a - b);
  const latestEventAmount = events.length ? events[events.length - 1].amount : perShare;
  const hadPrevious = Object.prototype.hasOwnProperty.call(DIVDATA, divKey);
  const previous = hadPrevious ? DIVDATA[divKey] : undefined;
  DIVDATA[divKey] = {
    ...(DIVDATA[divKey] || (currency === 'KRW' ? DIVDATA[savedName] : null) || {}),
    perShare: perShare > 0 ? perShare : latestEventAmount,
    freq, months: savedMonths, events,
    source: 'MANUAL', note: `수동 입력${events.length ? ` · 배당 ${events.length}건` : ''}`, updatedAt: new Date().toISOString(),
  };
  const saveButton = document.querySelector('#divManualModal [data-div-action="manual-save"]');
  if (saveButton) { saveButton.disabled = true; saveButton.textContent = '저장 중...'; }
  // USD writes only the namespace key, via the existing exact readback path.
  // Never fall back to merging old full settings for a USD manual edit.
  const savedToGas = currency === 'USD'
    ? (typeof saveDividendSettings === 'function' && await saveDividendSettings(true, {divDataPatch:{[divKey]:DIVDATA[divKey]}}))
    : await persistDividendSettings(true);
  if (!savedToGas) {
    if (hadPrevious) DIVDATA[divKey] = previous;
    else delete DIVDATA[divKey];
    if (saveButton) { saveButton.disabled = false; saveButton.textContent = '💾 저장'; }
    showToast('GAS 저장에 실패했습니다. 구글시트 연동 상태를 확인해주세요.', 'error', 5000);
    return;
  }
  if (saveButton) { saveButton.disabled = false; saveButton.textContent = '💾 저장'; }
  closeDivManualEditor();
  showToast(`${savedName} 배당 정보가 GAS에 저장되었습니다`, 'ok');
  const area = $el('view-area');
  if (area) renderDivView(area, true);
}

// ── 배당 탭 진입 시 자동 GS fetch (버튼 클릭 없이 조용히 갱신)
function _normDivCode(code) {
  const cleaned = String(code || '')
    .trim()
    .toUpperCase()
    .replace(/^KRX:/, '')
    .replace(/^KOSDAQ:/, '')
    .replace(/^NASDAQ:/, '')
    .replace(/^NYSE:/, '')
    .replace(/^AMEX:/, '')
    .replace(/^A(?=\d{6}$)/, '')
    .replace(/[^A-Z0-9.-]/g, '');
  if (/^\d{1,6}$/.test(cleaned)) return cleaned.padStart(6, '0');
  return cleaned;
}

function _buildDivCodeToNameMap() {
  const map = {};
  EDITABLE_PRICES.filter(ep => ep.code).forEach(ep => {
    const raw = String(ep.code || '').trim();
    const norm = _normDivCode(raw);
    if (raw) map[raw] = ep.name;
    if (norm) map[norm] = ep.name;
  });
  return map;
}

// A company-level public-data response may combine common/preferred
// shares under one registration number. Without a share-class identifier,
// two amounts for the same economic payment are not safe to auto-import.
function _publicDividendHasShareClassCollision(obj) {
  if (String(obj?.source || '').toUpperCase() !== 'PUBLIC_DATA') return false;
  const amounts = new Map();
  for (const ev of (Array.isArray(obj?.events) ? obj.events : [])) {
    const date = String(ev?.date || '').slice(0, 10);
    const pay = String(ev?.payDate || '').slice(0, 10);
    const value = Number(ev?.amount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(value > 0)) continue;
    const key = date + '|' + pay;
    if (!amounts.has(key)) amounts.set(key, new Set());
    amounts.get(key).add(value);
    if (amounts.get(key).size > 1) return true;
  }
  return false;
}

// Issuer-level sources can change from two share-class amounts to just one.
// An exact payment already held as verified PUBLIC_DATA must not be silently
// replaced by a different amount even if the new response has no collision.
function _publicDividendChangesVerifiedAmount(obj, prev) {
  if (String(obj?.source || '').toUpperCase() !== 'PUBLIC_DATA'
      || String(prev?.source || '').toUpperCase() !== 'PUBLIC_DATA') return false;
  const known = new Map();
  for (const ev of (Array.isArray(prev?.events) ? prev.events : [])) {
    const d = String(ev?.date || '').slice(0, 10);
    const p = String(ev?.payDate || '').slice(0, 10);
    const amount = Number(ev?.amount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(amount > 0)) continue;
    const key = d + '|' + p;
    if (!known.has(key)) known.set(key, new Set());
    known.get(key).add(amount);
  }
  return (Array.isArray(obj?.events) ? obj.events : []).some(ev => {
    const d = String(ev?.date || '').slice(0, 10);
    const p = String(ev?.payDate || '').slice(0, 10);
    const amount = Number(ev?.amount);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) && amount > 0
      && known.has(d + '|' + p) && !known.get(d + '|' + p).has(amount);
  });
}

function _normalizeDividendResponse(obj, prev) {
  // 수동 입력은 사용자가 명시적으로 관리하는 값이므로 자동 조회 결과로 덮어쓰지 않습니다.
  if (prev?.source === 'MANUAL') return { ...prev };
  if (_publicDividendHasShareClassCollision(obj) || _publicDividendChangesVerifiedAmount(obj, prev)) return {
    ...prev, refreshState: 'UNVERIFIED',
    lastAttemptAt: new Date().toISOString()
  };
  const next = { ...prev };
  const perShare = Number(obj?.perShare || 0);
  if (perShare > 0) {
    next.perShare = perShare;
    next.refreshState = 'VERIFIED';
    next.freq = obj?.freq || prev?.freq || '-';
    if (Array.isArray(obj?.months)) {
      next.months = obj.months
        .map(m => Number(m))
        .filter(m => Number.isInteger(m) && m >= 1 && m <= 12);
    } else if (typeof obj?.months === 'string') {
      next.months = obj.months
        .split(',')
        .map(m => Number(String(m).trim()))
        .filter(m => Number.isInteger(m) && m >= 1 && m <= 12);
    } else {
      next.months = Array.isArray(prev?.months) ? prev.months : [];
    }
    if (Array.isArray(obj?.events)) {
      next.events = obj.events
        .map(ev => ({
          date: String(ev?.date || '').slice(0, 10),
          payDate: String(ev?.payDate || '').slice(0, 10),
          amount: Number(ev?.amount || 0),
          source: ev?.source || obj?.source || '',
        }))
        .filter(ev => /^\d{4}-\d{2}-\d{2}$/.test(ev.date) && ev.amount > 0);
    } else if (Array.isArray(prev?.events)) {
      next.events = prev.events;
    }
    next.source = obj?.source || 'GOOGLEFINANCE';
    next.listedName = obj?.listedName || prev?.listedName || '';
    next.crno = obj?.crno || prev?.crno || '';
    const srcLabel = next.source === 'PUBLIC_DATA' ? '공공데이터' : DIV_GF_SOURCE_LABEL;
    next.note = next.events?.length ? `${srcLabel} 실제 배당일 기준 자동갱신` : `${srcLabel} 자동갱신`;
    next.updatedAt = new Date().toISOString();
  } else {
    next.refreshState = 'UNVERIFIED';
    next.lastAttemptAt = new Date().toISOString();
    // An empty public response also covers upstream errors; it cannot turn
    // cached estimates into confirmed zero dividends or change provenance.
  }
  return next;
}


function getPublicDataApiKey() {
  return '';
}

async function savePublicDataApiKeyFromUI() {
  const input=$el('publicDataKeyInput')||$el('divPublicKeyInput');
  const key=String(input?.value||'').trim();
  const status=$el('publicDataKeyStatus')||$el('divFetchStatus');
  const inform=(message,ok)=>{if(status){status.textContent=message;status.style.color=ok?'var(--green-lt)':'var(--amber)';}};
  if(!key||key==='-') {
    inform('빈 입력은 저장하거나 삭제하지 않습니다. 삭제하려면 별도 삭제 버튼을 사용하세요.',false);
    return false;
  }
  if(!GSHEET_API_URL||typeof requestGsheetFormJson!=='function') {
    inform('GAS 연결 후 서버에 저장할 수 있습니다.',false);return false;
  }
  const target=String(GSHEET_API_URL);
  inform('공공데이터 인증키를 GAS에 저장 중…',true);
  const data=await requestGsheetFormJson('savePublicDataApiKey',{key},
    {timeoutMs:10000,retry:0});
  if(target!==String(GSHEET_API_URL))return false;
  if(data?.status==='ok'&&data.saved===true&&data.cleared===false){
    if(input)input.value='';
    if(typeof lsRemove==='function')lsRemove(DIV_PUBLIC_KEY);
    if(typeof _setGASKeyConfigured==='function')_setGASKeyConfigured('publicDataApiKeyConfigured',true);
    inform('GAS 키 저장됨 · 실제 배당·종목 조회 성공은 별도 확인이 필요합니다.',true);
    if(typeof showToast==='function')showToast('공공데이터 키를 GAS에 저장했습니다','ok');
    return true;
  }
  inform('GAS 저장 실패 또는 응답 미확인 · 기존 설정 유지',false);
  return false;
}

async function clearPublicDataApiKeyFromUI() {
  const status=$el('publicDataKeyStatus')||$el('divFetchStatus');
  if(typeof window.confirm!=='function'
    ||!window.confirm('GAS에 저장된 공공데이터 API 키를 삭제하시겠습니까? 배당·종목정보 연동에 영향을 줄 수 있습니다.'))return false;
  if(!GSHEET_API_URL||typeof requestGsheetFormJson!=='function'){
    if(status)status.textContent='GAS 연결 확인 후 삭제할 수 있습니다.';return false;
  }
  const target=String(GSHEET_API_URL);
  const data=await requestGsheetFormJson('savePublicDataApiKey',{key:'-'},
    {timeoutMs:10000,retry:0});
  if(target!==String(GSHEET_API_URL))return false;
  if(data?.status==='ok'&&data.cleared===true&&data.saved===false) {
    if(typeof lsRemove==='function')lsRemove(DIV_PUBLIC_KEY);
    if(typeof _setGASKeyConfigured==='function')_setGASKeyConfigured('publicDataApiKeyConfigured',false);
    if(status)status.textContent='GAS 공공데이터 키 삭제 완료 · 기존 배당정보는 유지됩니다.';
    if(typeof showToast==='function')showToast('GAS 공공데이터 키 삭제 완료','warn');
    return true;
  }
  if(status)status.textContent='키 삭제 실패 · 기존 설정 유지';
  return false;
}

async function _fetchDividendSource(action, codeItems, extraParams, requestOptions) {
  const codes = codeItems.map(ep => _normDivCode(ep.code)).filter(Boolean).join(',');
  if (!codes) return null;
  const params = { codes, ...(extraParams || {}) };
  if (action === 'dividendPublic') {
    params.names = codeItems.map(ep => ep.name || '').join('|');
  }
  // ★ [버그수정] dividendPublic은 종목당 공공데이터 API를 2회씩(상장정보+배당정보) 순차 호출하므로
  //   종목 수가 많으면(30개 이상) 45초를 넘겨 중간에 abort되는 문제가 있었음 → 150초로 상향
  // 접근 토큰이 설정된 브라우저에서는 공통 유틸이 인증 form POST로 전환합니다.
  const data = await requestGsheetActionJson(
    action,
    params,
    { timeoutMs: action === 'dividendPublic' ? 150000 : 65000, retry: 0, preserveError: true, ...(requestOptions || {}) }
  );
  if (!data) throw new Error(action + ' 네트워크 응답 없음');
  if (data.status !== 'ok' || !data.dividends) {
    const error = new Error(action + ' 응답 오류');
    error.errorCode = data.message === '인증 실패' ? 'GAS_AUTH_REJECTED' : data.errorCode;
    throw error;
  }
  // Follow the same complete-response contract as the monthly collector.
  // A positive amount from an incomplete page is not a verified dividend.
  const dividends = {}, noEvents = new Set();
  for (const item of codeItems) {
    const code = _normDivCode(item.code), value = data.dividends[code];
    const retry = data.diagnostics?.retry?.[code];
    const source = retry?.returnedRows > 0 ? retry : data.diagnostics?.dividend?.[code];
    const normalized = data.diagnostics?.normalized?.[code];
    if (source?.status === 'OK' && value?.source === 'PUBLIC_DATA'
        && Number(value.perShare) > 0 && Array.isArray(value.events) && value.events.length
        && value.events.every(e => Number(e.amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)))) {
      dividends[code] = value;
    } else if (['OK','NO_ROWS'].includes(source?.status)
        && normalized?.acceptedEvents === 0
        && normalized.inputRows === source.returnedRows
        && normalized.rejected?.identity === 0 && normalized.rejected?.date === 0) {
      noEvents.add(code);
    }
  }
  return {dividends, noEvents};
}

function _mergeDividendResults(targetCodes, primary, fallback) {
  const merged = {};
  targetCodes.forEach(code => {
    const p = primary && primary[code];
    const f = fallback && fallback[code];
    merged[code] = Number(p?.perShare || 0) > 0 ? p : (f || p || { perShare: 0, freq: '-', months: [], count: 0 });
  });
  return merged;
}

function _hasSeibroDividend(code, name) {
  const normCode = _normDivCode(code);
  const divKey = (typeof getDivKey === 'function') ? getDivKey(name) : name;
  const data = DIVDATA[normCode] || DIVDATA[divKey];
  return String(data?.source || '').toUpperCase() === 'SEIBRO'
    && Array.isArray(data?.events)
    && data.events.length > 0;
}

function _getLegacyDividendFetchItems() {
  return EDITABLE_PRICES.filter(ep => {
    if (_dividendInstrumentCurrency(ep) !== 'KRW') return false;
    const holding = rawHoldings.find(h => h.name === ep.name && !h.fund);
    if (!holding || !/^\d{6}$/.test(_normDivCode(ep.code))) return false; // Korean public API only
    // SEIBro로 확정된 ETF는 Settings.DIVDATA를 그대로 사용하고 공공데이터/GF로 덮어쓰지 않습니다.
    const isEtf = String(ep.assetType || ep.type || '').toUpperCase() === 'ETF';
    const key = getDivKey(ep.name);
    const current = DIVDATA[_normDivCode(ep.code)] || DIVDATA[key];
    return !isEtf && !['TDF','펀드','FUND'].includes(String(ep.assetType || ep.type || '').toUpperCase())
      && String(current?.source || '').toUpperCase() !== 'MANUAL';
  });
}

let _seibroRefreshPromise = null;
let _seibroRefreshDetail = '';
let _dividendLinkState = { state: 'idle', message: '' };

function _dividendUnverifiedMessage(seibroOk, items, dividends, noEvents = new Set()) {
  const parts = [];
  if (!seibroOk) parts.push(_seibroRefreshDetail || 'ETF 최신 갱신 결과 미확인');
  const missing = items.filter(item => !noEvents.has(_normDivCode(item.code)) && Number(dividends?.[_normDivCode(item.code)]?.perShare || 0) <= 0)
    .map(item => `${item.name || '종목명 미확인'} (${_normDivCode(item.code)})`);
  if (missing.length) parts.push(`일반 종목 배당 자료 미확인 ${missing.length}개: ${missing.join(', ')}`);
  if (!parts.length) parts.push('종목별 저장 또는 출처 확인 필요');
  return `⚠️ 일부 배당 갱신 미확인 · ${parts.join(' · ')} · 기존 자료 유지 (자료 없음이 무배당 확정은 아닙니다)`;
}

function _setDividendLinkState(state, message) {
  _dividendLinkState = { state, message: String(message || '') };
  const status = $el('dividendLinkStatus');
  if (status) {
    status.textContent = _dividendLinkState.message;
    status.dataset.state = state;
  }
  const fetchButton = $el('divFetchBtn');
  if (fetchButton) fetchButton.disabled = state === 'syncing';
  const syncButton = $el('sync-btn-div');
  if (syncButton) syncButton.disabled = state === 'syncing' || !GSHEET_API_URL;
}

function _hasMixedMarketEtfDividendTargets() {
  const foreignEtf = row => {
    const ep = typeof getEP === 'function' && row?.name ? getEP(row.name) : null;
    const type = String(row?.assetType || row?.type || ep?.assetType || ep?.type || '').toUpperCase();
    return type === 'ETF' && _dividendInstrumentCurrency(ep) !== 'KRW';
  };
  const holdings = typeof rawHoldings !== 'undefined' && Array.isArray(rawHoldings) ? rawHoldings : [];
  if (holdings.some(x => Number(x?.qty) > 0 && foreignEtf(x))) return true;
  if (typeof rawTrades === 'undefined' || !Array.isArray(rawTrades) || typeof _kstTodayStr !== 'function') return false;
  const last = _kstTodayStr();
  // Conservative one-year window for the existing TTM ETF target scan.
  const year = Number(last.slice(0,4));
  const first = String(year-1)+last.slice(4);
  return rawTrades.some(t => {
    const day = String(t?.date || '').trim().replace(/[.\/]/g,'-').slice(0,10);
    return day >= first && day <= last && foreignEtf(t);
  });
}
async function _refreshSeibroEtfDividends(force) {
  if (!GSHEET_API_URL || typeof requestGsheetFormJson !== 'function') return false;
  // Current production does not yet exclude USD ETFs from its server target
  // scan. Do not start a mixed refresh or guess at a domestic match.
  if (_hasMixedMarketEtfDividendTargets()) {
    _seibroRefreshDetail = '해외 ETF가 있어 국내 ETF 재조회 보류 · 기존 국내 분배금 자료 유지';
    return false;
  }
  if (_seibroRefreshPromise) return _seibroRefreshPromise;
  const targetUrl = String(GSHEET_API_URL).trim();
  const generation = typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : null;
  _seibroRefreshPromise = (async () => {
    try {
      const data = await requestGsheetFormJson(
        'refreshEtfDividends',
        { force: force ? '1' : '' },
        { timeoutMs: 180000, retry: 0, targetUrl }
      );
      if (!data || data.status !== 'ok' || !data.divData || typeof data.divData !== 'object') {
        throw new Error(data?.message || 'SEIBro ETF 자동 갱신 응답 오류');
      }
      if (typeof isGsheetConnectionCurrent === 'function' && !isGsheetConnectionCurrent(targetUrl,generation)) return false;
      _applyDivData(data.divData);
      const noEvents = (data.targetCodes || []).filter(code => data.divData[code]?.providerCheckStatus === 'NO_EVENTS');
      _seibroRefreshDetail = data.partial === true
        ? `ETF 조회 기간 내 배당 이력 미확인${noEvents.length ? `: ${noEvents.map(code => (EDITABLE_PRICES.find(item => _normDivCode(item.code) === _normDivCode(code))?.name || code)).join(', ')}` : ''}`
        : '';
      return data.partial !== true;
    } catch (e) {
      console.warn('_refreshSeibroEtfDividends 실패:', e.message);
      _seibroRefreshDetail = 'ETF 조회 또는 저장 결과 미확인';
      return false;
    } finally {
      _seibroRefreshPromise = null;
    }
  })();
  return _seibroRefreshPromise;
}

// Tab renders are not a refresh trigger after the first attempt of this
// KST day/connection. An explicit user refresh remains available.
let _dividendRefreshFlight = null;
let _dividendAutoAttemptKey = '';
function _dividendRefreshKey() {
  const day = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
  const generation = typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : '';
  return String(GSHEET_API_URL || '').trim() + '|' + generation + '|' + day;
}
// A successful auto-save must not replace a newer manual edit or server
// restore that arrived while the request was in flight (including aliases).
function _captureDividendPatchBaseline(baselines, code, alias) {
  const keys = [...new Set([code, alias].filter(Boolean))];
  baselines.set(code, keys.map(key => [key, Object.prototype.hasOwnProperty.call(DIVDATA,key), JSON.stringify(DIVDATA[key])]));
}
function _applyAcknowledgedDividendPatch(patch, baselines) {
  for (const [code, next] of Object.entries(patch)) {
    const before = baselines.get(code);
    if (!before || !before.every(([key, present, value]) =>
      Object.prototype.hasOwnProperty.call(DIVDATA,key) === present &&
      JSON.stringify(DIVDATA[key]) === value)) continue;
    DIVDATA[code] = next;
  }
}
function _dividendFailureMessage(stage, error) {
  const reason = {
    key: window.GAS_API_KEY_STATUS?.publicDataApiKeyConfigured === false
      ? '공공데이터 API 키 미설정' : '공공데이터 API 키 상태 미확인',
    public: '일반 주식 배당 조회 실패',
    save: '일반 주식 배당 GAS 저장 미확인',
    restore: 'GAS 배당자료 복원 미확인',
    unknown: '배당 갱신 결과 미확인'
  }[stage] || '배당 갱신 결과 미확인';
  const detail = stage === 'public' ? ({
    CLIENT_TIMEOUT:'응답 시간 초과', INVALID_RESPONSE:'응답 형식 오류',
    HTTP_401:'인증 실패', HTTP_403:'접근 거부', HTTP_429:'호출 한도',
    GAS_AUTH_REJECTED:'GAS 인증 실패', SERVER_ERROR:'네트워크 또는 서버 오류'
  }[error?.errorCode] || '') : '';
  return reason + (detail ? ' · ' + detail : '') + ' · 기존 확인 자료 유지';
}
function _runDividendRefreshOnce(manual, area) {
  if (_dividendRefreshFlight) return _dividendRefreshFlight;
  if (!GSHEET_API_URL) return Promise.resolve(false);
  const key = _dividendRefreshKey();
  if (!manual && _dividendAutoAttemptKey === key) return Promise.resolve(false);
  if (typeof isGsheetPortfolioWriteReady === 'function' && !isGsheetPortfolioWriteReady()) {
    _setDividendLinkState('idle','GAS 전체 자료 복원 후 배당 갱신 가능 · 기존 자료 유지');
    return Promise.resolve(false);
  }
  _dividendAutoAttemptKey = key;
  const flight = Promise.resolve().then(() => manual ? _startDivFetchInner() : _autoFetchDivInner(area));
  _dividendRefreshFlight = flight;
  return flight.finally(() => { if (_dividendRefreshFlight === flight) _dividendRefreshFlight = null; });
}
function _autoFetchDiv(area) { return _runDividendRefreshOnce(false, area); }
function startDivFetch() { return _runDividendRefreshOnce(true); }

async function _autoFetchDivInner(area) {
  const divTarget = String(GSHEET_API_URL || '').trim();
  const divGeneration = typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : null;
  const connectionCurrent = () => typeof isGsheetConnectionCurrent !== 'function' || isGsheetConnectionCurrent(divTarget, divGeneration);
  // GAS가 오늘 아직 갱신하지 않았다면 전체 검증 후 SEIBro 이력을 증분 저장합니다.
  // 실패하더라도 마지막 정상 DIVDATA를 다시 읽어 화면과 기존 데이터는 유지합니다.
  _setDividendLinkState('syncing', '⏳ GAS·SEIBro 자동 연동 중...');
  const refreshedSeibro = await _refreshSeibroEtfDividends(false);
  if (!connectionCurrent()) return;
  const loadedFromGas = refreshedSeibro || ((typeof loadDividendSettings === 'function')
    ? await loadDividendSettings()
    : false);
  if (!connectionCurrent()) return false;
  const codeItems = _getLegacyDividendFetchItems();
  if (!codeItems.length) {
    if (loadedFromGas && currentView === 'div') {
      const liveArea = $el('view-area');
      if (liveArea) renderDivView(liveArea, true);
    }
    _setDividendLinkState(refreshedSeibro ? 'ok' : 'fail', refreshedSeibro ? '✅ SEIBro 배당 갱신 완료' : (loadedFromGas ? _dividendUnverifiedMessage(false, [], {}) : '⚠️ ETF 갱신 미확인 · GAS 저장 자료 복원 실패'));
    return;
  }

  const codes = codeItems
    .map(ep => _normDivCode(ep.code))
    .filter(Boolean)
    .join(',');
  if (!codes) {
    _setDividendLinkState('fail', '⚠️ 자동 연동 실패 · 유효한 종목코드를 확인해주세요.');
    return;
  }
  let stage = 'key';
  try {
    if (!window.GAS_API_KEY_STATUS?.publicDataApiKeyConfigured)
      throw new Error('공공데이터 키 상태 미확인');
    stage = 'public';
    const targetCodes = codes.split(',').filter(Boolean);
    const sourceStats = { public: 0, gf: 0 };
    const {dividends: publicDividends, noEvents} = await _fetchDividendSource('dividendPublic', codeItems, {}, { targetUrl: divTarget });
    if (!connectionCurrent()) throw new Error('연결 변경으로 오래된 배당 응답을 적용하지 않았습니다.');
    const divPatch = {};
    const patchBaselines = new Map();
    const dividends = _mergeDividendResults(targetCodes, publicDividends, null);
    const sourceConflicts = [];

    const codeToName = _buildDivCodeToNameMap();

    Object.entries(dividends).forEach(([code, obj]) => {
      const name = codeToName[String(code || '').trim()] || codeToName[_normDivCode(code)];
      if (!name) return;
      const divKey = (typeof getDivKey === 'function') ? getDivKey(name) : name;
      const normCode = _normDivCode(String(code || '').trim());
      const storeKey = normCode || divKey;
      const prev = DIVDATA[storeKey] || DIVDATA[divKey] || {};
      if (String(prev.source || '').toUpperCase() === 'MANUAL') return;
      if (_publicDividendHasShareClassCollision(obj) || _publicDividendChangesVerifiedAmount(obj, prev)) {
        sourceConflicts.push(name);
        return;
      }
      if (Number(obj?.perShare || 0) > 0 && obj?.source === 'PUBLIC_DATA') {
        _captureDividendPatchBaseline(patchBaselines, storeKey, getDivKey(name));
        divPatch[storeKey] = _normalizeDividendResponse(obj, prev);
      }
    });

    if (Object.keys(divPatch).length) {
      stage = 'save';
      const savedToGas = await persistDividendSettings(true, { targetUrl: divTarget, generation: divGeneration, divDataPatch: divPatch });
      if (!connectionCurrent()) return false;
      if (!savedToGas) throw new Error('배당 조회 결과 GAS 저장 미확인');
      _applyAcknowledgedDividendPatch(divPatch, patchBaselines);
      // 항상 현재 DOM의 view-area 참조 (area 클로저 stale 방지)
      if (currentView === 'div') {
        const _liveArea = $el('view-area');
        if (_liveArea) renderDivView(_liveArea, true);
      }
    }
    const complete = refreshedSeibro && sourceConflicts.length === 0
      && targetCodes.every(code => noEvents.has(code) || Object.prototype.hasOwnProperty.call(divPatch, code));
    _setDividendLinkState(complete ? 'ok' : 'fail', sourceConflicts.length
      ? '공공데이터 주식 종류·기존 확인금액 충돌: '
        + sourceConflicts.join(', ') + ' · 기존 원본 유지'
      : complete ? 'ETF·주식 배당 조회 완료' + (noEvents.size ? ` · 조회기간 내 배당 0건 ${noEvents.size}종목 (기존 자료 유지)` : ' · 저장 완료')
      : _dividendUnverifiedMessage(refreshedSeibro, codeItems, dividends, noEvents));
  } catch(e) {
    // 자동 fetch 실패 시 조용히 무시 (수동 버튼으로 재시도 가능)
    if (!connectionCurrent()) return false;
    console.warn('_autoFetchDiv 실패:', stage, e?.errorCode || '');
    _setDividendLinkState('fail', '⚠️ ' + _dividendFailureMessage(stage,e));
  }
}

// ── 배당금 Claude API 자동 조회
async function _startDivFetchInner() {
  const divTarget = String(GSHEET_API_URL || '').trim();
  const divGeneration = typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : null;
  const connectionCurrent = () => typeof isGsheetConnectionCurrent !== 'function' || isGsheetConnectionCurrent(divTarget, divGeneration);
  const btn    = $el('divFetchBtn');
  const status = $el('divFetchStatus');

  // 구글시트 연동 여부 확인
  if (!GSHEET_API_URL) {
    if (status) {
      status.style.color = 'var(--amber)';
      status.textContent = '⚠️ 구글시트 미연동 — 배당금을 수동으로 입력해주세요. (외부연동에서 설정)';
    }
    return false;
  }

  if (btn) { btn.disabled = true; btn.textContent = '⏳ 전체 갱신 중...'; }
  _setDividendLinkState('syncing', '⏳ ETF는 SEIBro, 일반 종목은 공공데이터에서 강제 갱신 중...');
  if (status) {
    status.style.color = 'var(--amber)';
    status.textContent = `구글시트 ${DIV_AUTO_SOURCE_LABEL} 조회 중... · ${DIV_MANUAL_GUIDE}`;
  }

  // SEIBro ETF를 일 1회 자동 갱신한 뒤, SEIBro가 없는 종목만 기존 API로 조회합니다.
  const refreshedSeibro = await _refreshSeibroEtfDividends(true);
  if (!connectionCurrent()) return false;
  if (!refreshedSeibro && typeof loadDividendSettings === 'function') await loadDividendSettings();
  if (!connectionCurrent()) return false;
  const codeItems = _getLegacyDividendFetchItems();

  if (codeItems.length === 0) {
    if (status) {
      status.style.color = 'var(--amber)';
      status.textContent = refreshedSeibro ? '✅ ETF 배당 조회 및 저장 완료' : '⚠️ ETF 최신 갱신 미확인 · 기존 자료를 유지합니다.';
    }
    if (btn) { btn.disabled = false; btn.textContent = '📥 배당 데이터 갱신'; }
    _setDividendLinkState(refreshedSeibro ? 'ok' : 'fail', refreshedSeibro ? '✅ ETF 배당 갱신 완료' : _dividendUnverifiedMessage(false, [], {}));
    return refreshedSeibro;
  }

  const codes = codeItems
    .map(ep => _normDivCode(ep.code))
    .filter(Boolean)
    .join(',');
  if (!codes) {
    if (status) {
      status.style.color = 'var(--amber)';
      status.textContent = '⚠️ 유효한 종목코드가 없습니다. 종목코드를 확인해주세요.';
    }
    if (btn) { btn.disabled = false; btn.textContent = '📥 배당 데이터 갱신'; }
    _setDividendLinkState('fail', '⚠️ 강제 갱신 실패 · 유효한 종목코드를 확인해주세요.');
    return false;
  }

  let stage = 'key';
  try {
    if (!window.GAS_API_KEY_STATUS?.publicDataApiKeyConfigured)
      throw new Error('공공데이터 키 상태 미확인');
    stage = 'public';
    const targetCodes = codes.split(',').filter(Boolean);
    const sourceStats = { public: 0, gf: 0 };
    const {dividends: publicDividends, noEvents} = await _fetchDividendSource('dividendPublic', codeItems, {}, { targetUrl: divTarget });
    if (!connectionCurrent()) throw new Error('연결 변경으로 오래된 배당 응답을 적용하지 않았습니다.');
    const divPatch = {};
    const patchBaselines = new Map();
    const dividends = _mergeDividendResults(targetCodes, publicDividends, null);

    // 코드 → 이름 역매핑
    const codeToName = _buildDivCodeToNameMap();

    let updated = 0, skipped = 0, sourceConflicts = 0;
    Object.entries(dividends).forEach(([code, obj]) => {
      const name = codeToName[String(code || '').trim()] || codeToName[_normDivCode(code)];
      if (!name) return;
      const normCode = _normDivCode(String(code || '').trim());
      const storeKey = normCode || ((typeof getDivKey === 'function') ? getDivKey(name) : name);
      const prev = DIVDATA[storeKey] || DIVDATA[getDivKey(name)] || {};
      if (String(prev.source || '').toUpperCase() === 'MANUAL') return;
      if (_publicDividendHasShareClassCollision(obj) || _publicDividendChangesVerifiedAmount(obj, prev)) {
        skipped++; sourceConflicts++;
        return;
      }
      if (Number(obj?.perShare || 0) > 0 && obj?.source === 'PUBLIC_DATA') {
        _captureDividendPatchBaseline(patchBaselines, storeKey, getDivKey(name));
        divPatch[storeKey] = _normalizeDividendResponse(obj, prev);
        sourceStats.public++;
        updated++;
      } else if (!noEvents.has(code)) {
        skipped++;
      }
    });

    const resultMsg = `${refreshedSeibro && skipped === 0 ? '✅' : '⚠️'} 일반 종목 ${updated}개 갱신 · ${noEvents.size}개 기간 내 0건 · ${skipped}개 미확인${sourceConflicts ? ` (주식 종류·기존 확인금액 충돌 ${sourceConflicts}건, 원본 유지)` : ''} · ETF ${refreshedSeibro ? '완료' : '일부 미확인'}`;
    if (sourceConflicts && updated === 0) {
      if (status) { status.style.color = 'var(--amber)'; status.textContent = resultMsg; }
      const stoppedButton = $el('divFetchBtn');
      if (stoppedButton) { stoppedButton.disabled = false; stoppedButton.textContent = '📥 배당 데이터 갱신'; }
      _setDividendLinkState('fail', '주식 종류·기존 확인금액 충돌 · 기존 원본 유지 · 자동 저장하지 않았습니다.');
      return false;
    }
    if (Object.keys(divPatch).length) {
      stage = 'save';
      const savedToGas = await persistDividendSettings(true, { targetUrl: divTarget, generation: divGeneration, divDataPatch: divPatch });
      if (!connectionCurrent()) return false;
      if (!savedToGas) throw new Error('배당 조회 결과 GAS 저장 미확인');
      _applyAcknowledgedDividendPatch(divPatch, patchBaselines);
    }
    // Only re-render the live dividend view; don't replace a different tab.
    const _area = $el('view-area');
    if (currentView === 'div' && _area) renderDivView(_area, true);
    // renderDivView 후 DOM이 새로 그려지므로 메시지·버튼 재설정
    const _st2 = $el('divFetchStatus');
    if (_st2) { _st2.style.color = 'var(--green-lt)'; _st2.textContent = resultMsg; }
    const _btn = $el('divFetchBtn');
    if (_btn) { _btn.disabled = false; _btn.textContent = '📥 배당 데이터 갱신'; }
    _setDividendLinkState(refreshedSeibro && skipped === 0 ? 'ok' : 'fail', refreshedSeibro && skipped === 0
      ? '✅ ETF·주식 배당 조회 완료' + (noEvents.size ? ` · 조회기간 내 배당 0건 ${noEvents.size}종목 (기존 자료 유지)` : ' · GAS 저장 완료') : resultMsg);
    if (!refreshedSeibro || skipped > 0) return false;

  } catch(e) {
    if (!connectionCurrent()) return false;
    const failure = _dividendFailureMessage(stage,e);
    showToast('❌ ' + failure, 'error', 5000);
    const _btnE = $el('divFetchBtn');
    if (_btnE) { _btnE.disabled = false; _btnE.textContent = '📥 배당 데이터 갱신'; }
    _setDividendLinkState('fail', '❌ ' + failure);
    return false;
  }

  return true;
}

// ── 종목 관리 탭
// ── 섹터 관리
