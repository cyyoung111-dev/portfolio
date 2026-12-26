// ── mgmt_trade.js
// 거래 관리 통합 번들 (form helpers + overlay + actions)
// ─────────────────────────────────────────────────────────────

let _editingTradeId = null;
let _teIsNewMode    = false; // 신규 종목 선택 모드
let _teNewSectorFilter = '';  // 신규 모드 섹터 필터
let _teNewTypeFilter   = '';  // 신규 모드 유형(자산종류) 필터

function _teSetTradeType(type) {
  const f      = id => $el(id);
  const isSell = type === 'sell';
  ['buy','sell','split','reverse_split'].forEach(value => f(`te-tradetype-${value}`)?.classList.toggle('active', type === value));
  const isAction = type === 'split' || type === 'reverse_split';
  const priceLabel = f('te-price-label');
  if (priceLabel) priceLabel.textContent = isSell ? '매도단가 (원) *' : '매수단가 (원) *';
  const dateLabel = f('te-date-label');
  if (dateLabel)  dateLabel.textContent  = isSell ? '매도일자 *' : '매수일자 *';
  ['te-price-wrap','te-fx-wrap'].forEach(id => { const el=f(id); if (el && isAction) el.style.display='none'; });
  const actionWrap=f('te-action-wrap'); if (actionWrap) actionWrap.style.display=isAction?'':'none';
  const qtyLabel=f('te-qty-label'); if (qtyLabel) qtyLabel.textContent=isAction?'현재 보유수량':'수량';
  window._currentTradeType = type;
}

// ── 계좌 목록 ──────────────────────────────────────────────────

function _refreshTeAcctList(selectedAcct) {
  const acctList = getAcctList();
  const inp = $el('te-acct');
  const grp = $el('te-acct-group');
  if (!inp || !grp) return;
  // '전체' 제외한 실제 계좌만
  const realAccts = acctList.filter(a => a !== '전체');
  // An old trade may belong to an archived account no longer returned by
  // getAcctList(). Never silently reassign that ledger row on a price edit.
  const oldAcct = selectedAcct && selectedAcct !== '전체'
    && !realAccts.includes(selectedAcct) ? selectedAcct : '';
  const selectable = oldAcct ? [oldAcct, ...realAccts] : realAccts;
  const active = selectedAcct && selectable.includes(selectedAcct)
    ? selectedAcct : (selectable[0] || '');
  inp.value = active;
  _renderTeAcctBtns(active, selectable);
}

function _renderTeAcctBtns(active, acctList) {
  const grp = $el('te-acct-group');
  if (!grp) return;
  const isNew = _teIsNewMode;
  grp.innerHTML = acctList.map(a =>
    `<button type="button" data-te-action="pick-acct" data-value="${_escapeHtml(a)}"`+
    ` class="${_fBtnClass(!isNew && a===active)}">${_escapeHtml(a)}</button>`
  ).join('') +
  `<button type="button" data-te-action="new-mode" class="${_fBtnClass(isNew)}" ` +
  `style="border-color:var(--c-cyan-40);${isNew?'background:rgba(6,182,212,.15);color:var(--cyan)':'color:var(--cyan)'}">✨ 신규</button>`;
}

function _tePickAcct(val) {
  _teIsNewMode = false;
  _teNewSectorFilter = '';
  _teNewTypeFilter   = '';
  const inp = $el('te-acct'); if (inp) inp.value = val;
  _renderTeAcctBtns(val, getAcctList().filter(a => a !== '전체'));
  // 계좌 선택 시 해당 계좌 종목만 필터링
  _refreshTeCodeList('', '', val, $el('te-assettype')?.value || '주식');
  // 신규 필터 UI 숨김
  const nf = $el('te-new-filter'); if (nf) nf.style.display = 'none';
}

function _tePickNewMode() {
  _teIsNewMode = true;
  const inp = $el('te-acct'); if (inp) inp.value = '';
  _renderTeAcctBtns('', getAcctList().filter(a => a !== '전체'));
  // 신규 필터 UI 표시
  const nf = $el('te-new-filter'); if (nf) nf.style.display = 'block';
  _teRenderNewFilter();
  _refreshTeCodeListNew('', '');
}

// ── 신규 모드: 섹터/자산구분 필터 ──────────────────────────────

function _teRenderNewFilter() {
  const nf = $el('te-new-filter');
  if (!nf) return;

  const sectors  = ['전체', ...new Set(EDITABLE_PRICES.map(e => e.sector || '기타').filter(Boolean)).values()].sort((a,b) => a==='전체'?-1:b==='전체'?1:a.localeCompare(b));
  // ★ [taxType 분리] 유형(자산종류)과 구분(세금/계좌)을 별도 필터로 분리
  const assetTypes = ['전체','주식','ETF','펀드','TDF'];

  const realAccts = getAcctList().filter(a => a !== '전체');
  const curAcct = $el('te-acct')?.value || '';

  nf.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:6px;padding:8px 10px;background:var(--s2);border:1px solid var(--c-cyan-30);border-radius:8px;margin-bottom:6px">
      <div style="font-size:.68rem;color:var(--cyan);font-weight:600;margin-bottom:2px">✨ 신규 종목 선택</div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:.68rem;color:var(--muted);flex-shrink:0;min-width:24px">계좌</span>
        <div class="flex-wrap-gap3">
          ${realAccts.map(a =>
            `<button type="button" data-te-action="new-acct" data-value="${_escapeHtml(a)}" ` +
            `class="f-btn-sm ${curAcct===a?'active':''}">${_escapeHtml(a)}</button>`
          ).join('')}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:.68rem;color:var(--muted);flex-shrink:0;min-width:24px">섹터</span>
        <div class="flex-wrap-gap3" id="te-new-sector-btns">
          ${sectors.map(s =>
            `<button type="button" data-te-action="new-sector" data-value="${_escapeHtml(s)}" ` +
            `class="f-btn-sm ${_teNewSectorFilter===s||(!_teNewSectorFilter&&s==='전체')?'active':''}">${_escapeHtml(s)}</button>`
          ).join('')}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:.68rem;color:var(--muted);flex-shrink:0;min-width:24px">유형</span>
        <div class="flex-wrap-gap3" id="te-new-type-btns">
          ${assetTypes.map(t =>
            `<button type="button" data-te-action="new-type" data-value="${_escapeHtml(t)}" ` +
            `class="f-btn-sm ${_teNewTypeFilter===t||(!_teNewTypeFilter&&t==='전체')?'active':''}">${_escapeHtml(t)}</button>`
          ).join('')}
        </div>
      </div>

    </div>`;
}

function _teNewPickAcct(a) {
  const inp = $el('te-acct'); if (inp) inp.value = a;
  // 상단 계좌 버튼 active 갱신 (신규 모드 유지)
  _renderTeAcctBtns('', getAcctList().filter(x => x !== '전체'));
  // 패널 재렌더 (계좌 선택 표시 갱신)
  _teRenderNewFilter();
}

function _teNewPickSector(s) {
  _teNewSectorFilter = s === '전체' ? '' : s;
  _teRenderNewFilter();
  _refreshTeCodeListNew('', '');
}

function _teNewPickType(t) {
  _teNewTypeFilter = t === '전체' ? '' : t;
  _teRenderNewFilter();
  _refreshTeCodeListNew('', '');
}

function _refreshTeCodeListNew(selectedName) {
  // 기초정보 전체에서 섹터/유형/구분 필터 적용
  let items = EDITABLE_PRICES.filter(e => e.name);
  if (_teNewSectorFilter) items = items.filter(e => (e.sector||'기타') === _teNewSectorFilter);
  if (_teNewTypeFilter)   items = items.filter(e => (e.assetType||'주식') === _teNewTypeFilter);
  const names = items.map(e => e.name).sort();

  const grp = $el('te-name-btns');
  if (!grp) return;
  if (names.length === 0) {
    grp.innerHTML = `<span style="font-size:.72rem;color:var(--muted)">해당 조건의 종목이 없습니다</span>`;
  } else {
    grp.innerHTML = names.map(n =>
      `<button type="button" data-te-action="pick-name" data-value="${_escapeHtml(n)}"`+
      ` class="${_fBtnClass(n===selectedName)} f-btn-sm">${_escapeHtml(n)}</button>`
    ).join('');
  }


  // 선택 초기화
  const nameHid = $el('te-name'); if (nameHid) nameHid.value = selectedName || '';
  const selEl = $el('te-selected-name');
  if (selEl) { selEl.style.display = 'none'; }
}

function _tePickAssetType(val) {
  const inp = $el('te-assettype'); if (inp) inp.value = val;
  // ★ [계좌별 taxType] 유형은 자산 종류만 — ISA/IRP/연금은 계좌 구분으로 이동
  const types = ['주식','ETF','펀드','TDF'];
  const grp   = $el('te-assettype-group'); if (!grp) return;
  grp.innerHTML = types.map(t =>
    `<button type="button" data-te-action="asset-type" data-value="${_escapeHtml(t)}" class="${_fBtnClass(t===val)}">${_escapeHtml(t)}</button>`
  ).join('');

  // 유형을 바꾸면 현재 계좌 안에서 해당 유형의 종목만 즉시 다시 표시합니다.
  const selectedName = $el('te-name')?.value || '';
  const selectedEp = selectedName ? getEP(selectedName) : null;
  const keepSelected = selectedName && getEPType(selectedEp, '') === val;
  _refreshTeCodeList(
    keepSelected ? selectedName : '',
    keepSelected ? ($el('te-code')?.value || '') : '',
    $el('te-acct')?.value || '',
    val
  );
}

// ── 종목 datalist / 버튼 그룹 ──────────────────────────────────

function _refreshTeCodeList(selectedName, selectedCode, acctFilter, assetTypeFilter) {
  // 소스: EDITABLE_PRICES만 사용 (기초정보 등록 종목만 허용)
  let items = EDITABLE_PRICES.filter(i => i.name);
  if (assetTypeFilter) {
    items = items.filter(i => getEPType(i, '주식') === assetTypeFilter);
  }
  const allNames = items.map(i => i.name).sort();

  // 계좌 필터가 있으면 해당 계좌에서 거래된 종목만 우선 표시
  let names;
  if (acctFilter && acctFilter !== '전체') {
    const acctNames = new Set(rawTrades.filter(t => t.acct === acctFilter).map(t => t.name));
    names = allNames.filter(n => acctNames.has(n));
    if (names.length === 0) names = allNames; // 해당 계좌 종목 없으면 전체 표시
  } else {
    names = allNames;
  }

  const grp = $el('te-name-btns');
  if (grp) {
    if (names.length === 0) {
      grp.innerHTML = '';
      const hint = $el('te-no-ep-hint');
      if (hint) hint.style.display = 'block';
    } else {
      const hint = $el('te-no-ep-hint');
      if (hint) hint.style.display = 'none';
      grp.innerHTML = names.map(n =>
        `<button type="button" data-te-action="pick-name" data-value="${_escapeHtml(n)}"`+
        ` class="${_fBtnClass(n===selectedName)} f-btn-sm">${_escapeHtml(n)}</button>`
      ).join('');
    }
  }

  // hidden input 세팅
  const nameHid = $el('te-name');
  if (nameHid) nameHid.value = selectedName || '';
  const codeHid = $el('te-code');
  if (codeHid) codeHid.value = selectedCode || (selectedName ? (STOCK_CODE[selectedName]||'') : '');

  // 선택된 종목명 표시
  const selEl = $el('te-selected-name');
  if (selEl) {
    if (selectedName) {
      selEl.textContent = selectedName;
      selEl.style.display = 'block';
    } else {
      selEl.style.display = 'none';
    }
  }
}

function _tePickName(name) {
  $el('te-name').value = name;

  // 기초정보에서 코드 + 자산구분 자동 세팅
  const ep   = getEP(name);
  const code = (ep && ep.code) ? ep.code : (STOCK_CODE[name] || '');
  $el('te-code').value = code;

  // 자산구분 자동 반영 (기초정보 우선)
  const assetType = getEPType(ep, '주식');
  // ★ [계좌별 taxType] 선택된 계좌 기준으로 구분 표시
  const curAcct = $el('te-acct')?.value || '';
  const taxType = (typeof getAcctTaxType === 'function') ? getAcctTaxType(curAcct) : '';
  $el('te-assettype').value = assetType;
  const grpAt = $el('te-assettype-group');
  if (grpAt) {
    const taxBadge = taxType !== '일반'
      ? `<span style="display:inline-block;padding:2px 8px;border-radius:6px;background:rgba(139,92,246,.12);border:1px solid var(--c-purple-30);color:var(--purple);font-size:.68rem;font-weight:600;margin-left:6px">${_escapeHtml(taxType)}</span>`
      : '';
    grpAt.innerHTML = `<span style="display:inline-block;padding:4px 10px;border-radius:6px;
      background:var(--c-amber-10);border:1px solid var(--c-amber-30);color:var(--gold);
      font-size:.72rem;font-weight:600">${_escapeHtml(assetType)}</span>${taxBadge}
      <span style="font-size:.65rem;color:var(--muted);margin-left:6px">기초정보에서 변경</span>`;
  }

  // ★ [환율 연동] 외화 종목이면 FX 입력 UI로 전환
  const currency = (ep?.currency || 'KRW').toUpperCase();
  const isForeign = currency !== 'KRW';
  const priceWrap = $el('te-price-wrap');
  const fxWrap    = $el('te-fx-wrap');
  if (priceWrap) priceWrap.style.display = isForeign ? 'none' : '';
  if (fxWrap)    fxWrap.style.display    = isForeign ? '' : 'none';
  if (isForeign) {
    const fxLabel = $el('te-price-fx-label');
    if (fxLabel) fxLabel.textContent = `매수단가 (${currency}) *`;
    // 현재 환율 자동 채움
    const curRate = exchangeRates[currency] || 0;
    const fxRateEl = $el('te-fx-rate');
    if (fxRateEl && curRate > 0 && !fxRateEl.value) fxRateEl.value = curRate;
    // FX inputs are handled by one delegated listener on the overlay.
    // That listener is also active when opening an existing trade directly.
  }

  // 선택된 종목명 표시 업데이트
  const selEl = $el('te-selected-name');
  if (selEl) { selEl.textContent = name; selEl.style.display = 'block'; }

  // 버튼 active 상태 갱신
  const grp = $el('te-name-btns');
  if (grp) {
    grp.querySelectorAll('button').forEach(btn => {
      btn.className = _fBtnClass(btn.textContent === name) + ' f-btn-sm';
    });
  }

  const status = $el('te-code-status');
  if (code) {
    status.textContent = '✅ ' + name + (code ? ' (' + code + ')' : '');
    status.style.color = 'var(--green)';
  } else {
    // ★ [버그수정] const ep 재선언 제거 — 위에서 이미 getEP(name)으로 조회했으므로
    //   ep가 null인 경우에만 이 else 블록 진입 → ep?.code는 항상 '' → 불필요한 재조회 제거
    const epCode = ep?.code || '';
    if (epCode) {
      $el('te-code').value   = epCode;
      status.textContent     = '✅ ' + name + ' (' + epCode + ')';
      status.style.color     = 'var(--green)';
    } else if (name.trim().length >= 2) {
      teCodeLookup(name);
    } else {
      status.textContent = '';
    }
  }
}

// 종목코드 입력 → 종목명 자동조회
async function teCodeLookup(code) {
  const status = $el('te-code-status');
  const nameEl = $el('te-name');
  if (!code || code.length < 4) { status.textContent = ''; return; }
  const trimCode = code.trim();

  // 1. EDITABLE_PRICES 코드 역방향 검색 (최우선)
  const epItem = getEPByCode(trimCode);
  if (epItem) {
    nameEl.value           = epItem.name;
    status.textContent     = '✅ ' + epItem.name;
    status.style.color     = 'var(--green)';
    return;
  }

  // 2. STOCK_CODE 역방향 검색
  const localName = Object.entries(STOCK_CODE).find(([n,c]) => c.trim() === trimCode)?.[0];
  if (localName) {
    nameEl.value       = localName;
    status.textContent = '✅ ' + localName;
    status.style.color = 'var(--green)';
    return;
  }

  // 3. GSheet API 조회
  if (!GSHEET_API_URL) {
    status.textContent = 'ℹ️ 코드 없는 종목 (펀드·TDF 등) — 종목명을 직접 입력하세요';
    status.style.color = 'var(--muted)';
    return;
  }
  status.textContent = '⏳ 조회 중...';
  status.style.color = 'var(--blue-lt)';
  try {
    const name = await lookupNameByCode(trimCode);
    if (name) {
      nameEl.value       = name;
      status.textContent = '✅ ' + name;
      status.style.color = 'var(--green)';
      STOCK_CODE[name]   = trimCode;
      saveHoldings();
    } else {
      status.textContent = 'ℹ️ 코드 조회 결과 없음 — 종목명을 직접 입력하거나 기초정보에서 코드를 등록하세요';
      status.style.color = 'var(--muted)';
    }
  } catch(e) {
    status.textContent = 'ℹ️ 코드 조회 중 오류 — 종목명을 직접 입력해주세요';
    status.style.color = 'var(--muted)';
  }
}

function openAddTrade(prefill, forceTradeType) {
  // A read-only projection must never mutate or close a stale local ledger
  // editor. The owner chooses/creates the real source row in the fixed
  // Google-owner session instead. No private trade values leave this page.
  if(typeof _openOwnerTradeManagement734_==='function'&&_openOwnerTradeManagement734_())return;
  _editingTradeId = prefill?.id ?? null;
  _teIsNewMode = false;
  _teNewSectorFilter = '';
  _teNewTypeFilter   = '';
  const t = prefill || {};

  if (!$el('tradeEditOverlay')) {
    document.body.insertAdjacentHTML('beforeend', buildTradeEditOverlayHTML());
    _bindTradeEditEvents($el('tradeEditOverlay'));
  }

  const el = $el('tradeEditOverlay');
  el.style.display = 'flex';

  const tradeType = forceTradeType || t.tradeType || 'buy';
  const f = id => $el(id);
  ['buy','sell','split','reverse_split'].forEach(value => f(`te-tradetype-${value}`)?.classList.toggle('active', tradeType === value));
  _teSetTradeType(tradeType);

  const _teEp        = getEP(normName(t.name) || t.name);
  const _teAssetType = getEPType(_teEp, t.assetType || t.type || '주식');
  _refreshTeAcctList(t.acct);
  _refreshTeCodeList(t.name || '', t.code || '', t.acct || '', _teAssetType);
  // ★ [계좌별 taxType] 계좌 기준으로 구분 표시
  const _teTaxType   = (typeof getAcctTaxType === 'function') ? getAcctTaxType(t.acct) : '';
  f('te-assettype').value = _teAssetType;

  (function(){
    const grp = $el('te-assettype-group'); if (!grp) return;
    const isLocked = !!_teEp;
    if (isLocked) {
      const taxBadge = _teTaxType !== '일반'
        ? `<span style="display:inline-block;padding:2px 8px;border-radius:6px;background:rgba(139,92,246,.12);border:1px solid var(--c-purple-30);color:var(--purple);font-size:.68rem;font-weight:600;margin-left:6px">${_escapeHtml(_teTaxType)}</span>`
        : '';
      grp.innerHTML = `<span style="display:inline-block;padding:4px 10px;border-radius:6px;
        background:var(--c-amber-10);border:1px solid var(--c-amber-30);color:var(--gold);
        font-size:.72rem;font-weight:600">${_escapeHtml(_teAssetType)}</span>${taxBadge}
        <span style="font-size:.65rem;color:var(--muted);margin-left:6px">기초정보에서 변경</span>`;
    } else {
      // 신규 종목: 자유롭게 선택 가능 (유형은 자산 종류만)
      const types = ['주식','ETF','펀드','TDF'];
      grp.innerHTML = types.map(t =>
        `<button type="button" data-te-action="asset-type" data-value="${_escapeHtml(t)}" class="${_fBtnClass(_teAssetType===t)}">${_escapeHtml(t)}</button>`
      ).join('');
    }
  })();

  f('te-qty').value = t.qty ?? '';
  f('te-ratio').value = t.ratio ?? '';
  f('te-fractional-cash').value = t.fractionalCash ?? '';

  // 재사용되는 편집창에 직전 거래의 환율·단가가 남지 않도록 먼저 초기화합니다.
  const currency = (_teEp?.currency || 'KRW').toUpperCase();
  const isForeign = currency !== 'KRW';
  const priceWrap = f('te-price-wrap');
  const fxWrap = f('te-fx-wrap');
  if (priceWrap) priceWrap.style.display = isForeign ? 'none' : '';
  if (fxWrap) fxWrap.style.display = isForeign ? '' : 'none';
  if (tradeType === 'split' || tradeType === 'reverse_split') {
    if (priceWrap) priceWrap.style.display = 'none';
    if (fxWrap) fxWrap.style.display = 'none';
  }
  const krwEl = f('te-price-krw');
  const fxEl = f('te-price-fx');
  const fxRateEl = f('te-fx-rate');
  const fxKrwEl = f('te-price-fx-krw');
  const fxPreview = f('te-fx-preview');
  if (krwEl) krwEl.value = '';
  if (fxEl) fxEl.value = '';
  if (fxRateEl) fxRateEl.value = '';
  if (fxKrwEl) fxKrwEl.value = '';
  if (fxPreview) fxPreview.textContent = '';

  // ★ [환율 연동] 외화 단가 복원
  if (isForeign) {
    if (fxEl) fxEl.value = t.priceRaw ?? '';
    if (fxRateEl) fxRateEl.value = t.fxRateAtBuy ?? '';
    if (fxKrwEl) fxKrwEl.value = t.price ?? '';
    const fxLabel = f('te-price-fx-label');
    if (fxLabel) fxLabel.textContent = `${tradeType === 'sell' ? '매도' : '매수'}단가 (${currency}) *`;
    if (t.priceRaw != null && t.fxRateAtBuy != null) _teUpdateFxPreview(currency);
  } else {
    // 원화 종목 단가 복원 (콤마 서식 표시)
    if (krwEl) krwEl.value = t.price != null ? Number(t.price).toLocaleString() : '';
  }
  f('te-date').value = t.date ?? '';
  f('te-memo').value = t.memo ?? '';
  f('te-title').textContent       = _editingTradeId != null ? '거래 수정' : '거래 추가';
  f('te-error').style.display     = 'none';
  f('te-code-status').textContent = '';
}

function buildTradeEditOverlayHTML() {
  const inp = (id, ph, tp='text') =>
    `<input id="${id}" type="${tp}" placeholder="${ph}" class="input-full-82"/>`;
  const lbl = (txt, req) =>
    `<label class="form-label">${txt}${req?'<span class="c-red"> *</span>':''}</label>`;

  return `<div id="tradeEditOverlay"
    style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:9000;justify-content:center;align-items:flex-start;padding:8px;overflow-y:auto">
    <div style="background:var(--s1);border:1px solid var(--border);border-radius:var(--ui-surface-radius);width:100%;max-width:480px;margin:auto;min-height:min-content">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px 12px;border-bottom:1px solid var(--border)">
        <h3 id="te-title" class="h3-95">거래 추가</h3>
        <button data-te-action="close" class="btn-close-icon">✕</button>
      </div>
      <div style="padding:14px 16px;display:flex;flex-direction:column;gap:11px">
        <div id="te-error" style="display:none;background:var(--c-red-10);border:1px solid var(--c-red-30);border-radius:6px;padding:8px 12px;font-size:var(--type-caption);color:var(--red-lt)"></div>

        <!-- 매수 / 매도 / 분할 / 병합 탭 -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:0;border:1px solid var(--border);border-radius:8px;overflow:hidden">
          <button id="te-tradetype-buy" data-te-action="trade-type" data-value="buy"
            style="padding:4px 6px;font-size:var(--type-caption);font-weight:600;cursor:pointer;border:none;background:transparent;color:var(--muted);transition:background-color .15s,color .15s,border-color .15s"
            class="te-type-btn">📈 매수</button>
          <button id="te-tradetype-sell" data-te-action="trade-type" data-value="sell"
            style="padding:4px 6px;font-size:var(--type-caption);font-weight:600;cursor:pointer;border:none;background:transparent;color:var(--muted);border-left:1px solid var(--border);transition:background-color .15s,color .15s,border-color .15s"
            class="te-type-btn">📉 매도</button>
          <button id="te-tradetype-split" data-te-action="trade-type" data-value="split"
            style="padding:4px 6px;font-size:var(--type-caption);font-weight:600;cursor:pointer;border:none;background:transparent;color:var(--muted);border-left:1px solid var(--border)"
            class="te-type-btn">➗ 분할</button>
          <button id="te-tradetype-reverse_split" data-te-action="trade-type" data-value="reverse_split"
            style="padding:4px 6px;font-size:var(--type-caption);font-weight:600;cursor:pointer;border:none;background:transparent;color:var(--muted);border-left:1px solid var(--border)"
            class="te-type-btn">🔗 병합</button>
        </div>

        <!-- 계좌 + 자산구분 -->
        <div>
          ${lbl('계좌',true)}
          <input type="hidden" id="te-acct" value=""/>
          <div id="te-acct-group" class="flex-wrap-gap4-mt"></div>
        </div>
        <div>
          ${lbl('유형',false)}
          <input type="hidden" id="te-assettype" value="주식"/>
          <div id="te-assettype-group" class="flex-wrap-gap4-mt"></div>
        </div>

        <!-- 종목명 선택 (기초정보 등록 종목만) -->
        <div>
          ${lbl('종목명',true)}
          <div id="te-new-filter" style="display:none"></div>
          <div id="te-name-btns" style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px"></div>
          <div style="margin-top:2px">
            <div id="te-selected-name" style="display:none;padding:6px 10px;border-radius:6px;
              background:var(--s2);border:1px solid var(--border);font-size:var(--type-body);color:var(--text)"></div>
            <div id="te-no-ep-hint" style="display:none;font-size:.72rem;color:var(--muted);margin-top:4px">
              ⚠️ 기초정보 탭에서 종목을 먼저 등록해주세요
            </div>
          </div>
          <input type="hidden" id="te-name" value=""/>
          <input type="hidden" id="te-code" value=""/>
          <div id="te-code-status" style="margin-top:4px;font-size:.70rem;min-height:16px"></div>
        </div>

        <!-- 수량 + 날짜 -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div>
            ${lbl('수량',true)}
            ${inp('te-qty','100','number')}
          </div>
          <div>
            <label id="te-date-label" class="form-label">매수일자 *</label>
            <input id="te-date" type="date" class="input-full-82" style="width:100%;box-sizing:border-box"/>
          </div>
        </div>

        <div id="te-action-wrap" style="display:none;background:var(--c-amber-10);border:1px solid var(--c-amber-30);border-radius:8px;padding:9px">
          <label class="form-label">비율 *</label>
          <input id="te-ratio" type="number" min="0.000001" step="0.000001" placeholder="2 (1주→2주)" class="input-full-82"/>
          <div style="font-size:.68rem;color:var(--muted);margin-top:5px">분할·병합은 매수/매도가 아니며 총 취득원가는 유지됩니다.</div>
          <label class="form-label" style="margin-top:7px">병합 단주 현금정산(선택)</label>
          <input id="te-fractional-cash" type="number" min="0" step="0.01" placeholder="실제 단주 정산액" class="input-full-82"/>
        </div>

        <!-- 단가 -->
        <div id="te-price-wrap">
          <label id="te-price-label" class="form-label">매수단가 (원) *</label>
          <input id="te-price-krw" type="text" inputmode="numeric" data-format="number-comma" placeholder="58,000" class="input-full-82"/>
        </div>
        <!-- ★ [환율 연동] 외화 종목 선택 시 표시 (기본 hidden) -->
        <div id="te-fx-wrap" style="display:none">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div>
              <label id="te-price-fx-label" class="form-label">매수단가 (외화) *</label>
              <input id="te-price-fx" type="number" class="input-full-82" placeholder="150.00" step="0.01"/>
            </div>
            <div>
              <label class="form-label">매입 환율 (원) *</label>
              <input id="te-fx-rate" type="number" class="input-full-82" placeholder="1380"/>
            </div>
          </div>
          <div id="te-fx-preview" style="margin-top:6px;font-size:.70rem;color:var(--green);min-height:16px"></div>
          <input type="hidden" id="te-price-fx-krw"/>
        </div>

        <div>${lbl('메모',false)}${inp('te-memo','선택사항')}</div>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 16px 16px;border-top:1px solid var(--border)">
        <button data-te-action="close" class="btn-ghost-muted">취소</button>
        <button data-te-action="save" class="btn-amber">💾 저장</button>
      </div>
    </div>
  </div>`;
}


function _bindTradeEditEvents(el) {
  if (!el || el._tradeEditDelegatedBound) return;
  el._tradeEditDelegatedBound = true;
  // Delegate once: directly opening an existing foreign trade does not call
  // _tePickName(), so per-input listeners registered there were missing.
  el.addEventListener('input', function(e) {
    if (!['te-price-fx', 'te-fx-rate'].includes(e.target?.id)) return;
    const name = $el('te-name')?.value || '';
    const currency = (getEP(normName(name) || name)?.currency || 'KRW').toUpperCase();
    if (currency !== 'KRW') _teUpdateFxPreview(currency);
  });
  el.addEventListener('click', function(e) {
    if (e.target === el) { closeTradeEdit(); return; }
    const actionEl = e.target.closest('[data-te-action]');
    if (!actionEl || !el.contains(actionEl)) return;
    const action = actionEl.dataset.teAction;
    const value = actionEl.dataset.value || '';
    if (action === 'close') closeTradeEdit();
    else if (action === 'save') saveTrade();
    else if (action === 'trade-type') _teSetTradeType(value || 'buy');
    else if (action === 'pick-acct') _tePickAcct(value);
    else if (action === 'new-mode') _tePickNewMode();
    else if (action === 'new-acct') _teNewPickAcct(value);
    else if (action === 'new-sector') _teNewPickSector(value);
    else if (action === 'new-type') _teNewPickType(value);
    else if (action === 'pick-name') _tePickName(value);
    else if (action === 'asset-type') _tePickAssetType(value);
  });
}

function closeTradeEdit() {
  const el = $el('tradeEditOverlay');
  if (el) el.style.display = 'none';
  _editingTradeId = null;
}

// ★ [환율 연동] 외화 단가 × 환율 → 원화 미리보기
function _teUpdateFxPreview(currency) {
  const fxPrice = parseFloat($el('te-price-fx')?.value || '0') || 0;
  const fxRate  = parseFloat($el('te-fx-rate')?.value  || '0') || 0;
  const preview = $el('te-fx-preview');
  const hidden  = $el('te-price-fx-krw');
  if (!preview) return;
  const krw = Math.round(fxPrice * fxRate);
  if (Number.isFinite(fxPrice) && Number.isFinite(fxRate)
      && fxPrice > 0 && fxRate > 0 && Number.isFinite(krw) && krw > 0) {
    preview.textContent = `→ 원화 단가: ${krw.toLocaleString()}원 (${currency} ${fxPrice} × ${fxRate})`;
    if (hidden) hidden.value = krw;
  } else {
    preview.textContent = '';
    if (hidden) hidden.value = '';
  }
}

// Validate both the new and the previous account+security timelines before
// committing an edit. Matches syncHoldingsFromTrades() chronological
// average-cost reducer and preserves original same-day transaction order.
function _tradeEditorDateKey(value) {
  const m = String(value || '').trim().match(/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/);
  if (!m) return '';
  const [year,month,day] = m.slice(1).map(Number);
  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (!Number.isFinite(ts) || check.getUTCFullYear() !== year
      || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return '';
  return String(year).padStart(4,'0') + '-' + String(month).padStart(2,'0')
    + '-' + String(day).padStart(2,'0');
}

function _validateTradeTimelineCorrection(candidate, editingId) {
  const editingIndex = editingId == null ? -1
    : rawTrades.findIndex(t => String(t.id) === String(editingId));
  if (editingId != null && editingIndex === -1) {
    return { ok:false, message:'❌ 수정할 원본 거래를 찾을 수 없습니다. 다시 조회해주세요' };
  }
  const previous = editingIndex >= 0 ? rawTrades[editingIndex] : null;
  const next = editingIndex >= 0
    ? rawTrades.map((t,i) => i === editingIndex ? candidate : t)
    : rawTrades.concat(candidate);
  const codesByName = _portfolioTradeCodesByName(next);
  const previousCodesByName = _portfolioTradeCodesByName(rawTrades);
  const affected = new Set([_portfolioTradePositionKey(candidate, codesByName)]);
  if (previous) affected.add(_portfolioTradePositionKey(previous, previousCodesByName));
  for (const trade of rawTrades) {
    if (trade === previous) continue;
    const oldKey = _portfolioTradePositionKey(trade, previousCodesByName);
    const newKey = _portfolioTradePositionKey(trade, codesByName);
    if (oldKey !== newKey) {
      affected.add(oldKey);
      affected.add(newKey);
    }
  }
  let currentQty = 0;
  for (const key of affected) {
    const ordered = next.map((item,index) => ({item,index}))
      .filter(({item}) => _portfolioTradePositionKey(item, codesByName) === key)
      .sort((a,b) => _tradeEditorDateKey(a.item.date).localeCompare(_tradeEditorDateKey(b.item.date)) || a.index - b.index);
    let balance = 0;
    for (const {item} of ordered) {
      const count = Number(item.qty), actionRatio = Number(item.ratio);
      const day = _tradeEditorDateKey(item.date);
      if (item === candidate) currentQty = balance;
      if (!day) {
        return {ok:false,message:'❌ 거래일을 확인할 수 없습니다. 날짜를 다시 선택해주세요'};
      }
      if (item.tradeType === 'buy') {
        if (!(count > 0) || !Number.isFinite(count))
          return {ok:false,message:`❌ ${day} 매수수량이 유효하지 않습니다`};
        balance += count;
      } else if (item.tradeType === 'sell') {
        if (!(count > 0) || !Number.isFinite(count) || count > balance + 1e-8)
          return {ok:false,message:`❌ ${day} 매도수량이 해당 날짜의 보유수량을 초과합니다`};
        balance -= count;
      } else if (item.tradeType === 'split' || item.tradeType === 'reverse_split') {
        if (!(actionRatio > 0) || !Number.isFinite(actionRatio) || balance <= 0)
          return {ok:false,message:`❌ ${day} 분할·병합의 이전 보유수량 또는 비율이 유효하지 않습니다`};
        balance = item.tradeType === 'split' ? balance * actionRatio : balance / actionRatio;
      }
      if (!Number.isFinite(balance) || balance < -1e-8)
        return {ok:false,message:`❌ ${day} 이후 보유수량에 오류가 있습니다`};
      if (Math.abs(balance) < 1e-8) balance = 0;
    }
  }
  return {ok:true,currentQty};
}

function saveTrade() {
  if(typeof _ownerTradeManaged734_==='function'&&_ownerTradeManaged734_()){
    const error=$el('te-error');if(error){error.textContent='운영 원장 등록·수정 버튼에서 소유자 원장으로 연결하십시오. 미저장 입력은 그대로 유지됩니다.';error.style.display='block';}
    return;
  }
  const f         = id => $el(id);
  const err       = f('te-error');
  const name      = f('te-name').value.trim();
  const qty       = parseFloat(f('te-qty').value);
  const date      = f('te-date').value;
  // ★ [환율 연동] 외화 모드(te-fx-wrap 표시 중)면 te-price-fx-krw, 원화면 te-price-krw
  const isFxMode  = $el('te-fx-wrap')?.style.display !== 'none';
  // The hidden FX preview is display-only and can be stale when an existing
  // trade is edited. Persist a freshly calculated KRW price from visible fields.
  const price     = isFxMode
    ? Math.round(Number(f('te-price-fx')?.value || '0')
      * Number(f('te-fx-rate')?.value || '0'))
    : parseFloat((f('te-price-krw')?.value || '0').replace(/,/g, ''));
  const tradeType = window._currentTradeType || 'buy';
  const isAction = tradeType === 'split' || tradeType === 'reverse_split';
  const ratio = parseFloat(f('te-ratio')?.value || '0') || 0;
  const isEditing = _editingTradeId != null;

  const acctVal = f('te-acct').value;
  if (_teIsNewMode && !acctVal) { err.textContent='❌ 계좌를 선택해주세요'; err.style.display='block'; return; }
  if (!name)                      { err.textContent='❌ 종목명을 선택하세요'; err.style.display='block'; return; }
  // 기초정보 미등록 종목 차단
  const epCheck = getEP(normName(name) || name);
  if (!epCheck && !isEditing) {
    err.textContent = '❌ 기초정보에 등록되지 않은 종목입니다. 기초정보 탭에서 먼저 등록해주세요';
    err.style.display = 'block'; return;
  }
  if (!qty || qty <= 0)           { err.textContent='❌ 수량을 입력하세요 (양수)'; err.style.display='block'; return; }
  if (!date)                      { err.textContent='❌ 날짜를 입력하세요'; err.style.display='block'; return; }
  if (isAction && (!ratio || ratio <= 0)) { err.textContent='❌ 분할·병합 비율을 입력하세요 (양수)'; err.style.display='block'; return; }
  // ★ [환율 연동] 외화 모드 유효성 검사. Corporate Action은 단가·환율을 받지 않습니다.
  if (!isAction) {
    if (isFxMode) {
      const fxPriceVal = parseFloat(f('te-price-fx')?.value || '0') || 0;
      const fxRateVal  = parseFloat(f('te-fx-rate')?.value  || '0') || 0;
      if (!Number.isFinite(fxPriceVal) || fxPriceVal <= 0) { err.textContent='❌ 외화 단가를 입력하세요'; err.style.display='block'; return; }
      if (!Number.isFinite(fxRateVal) || fxRateVal <= 0) { err.textContent='❌ 매입 환율을 입력하세요'; err.style.display='block'; return; }
    }
    if (!Number.isFinite(price) || price <= 0) {
      err.textContent='❌ 유효한 원화 환산 단가를 입력하세요'; err.style.display='block'; return;
    }
  }

  const code  = f('te-code').value.trim();
  // ★ [버그수정] normN을 매도 수량 체크 블록 밖으로 호이스팅
  //   기존: if(sell) 블록 안 + 블록 밖에 const normN 중복 선언 → strict mode/번들러에서 SyntaxError
  //   수정: 유효성 검사 통과 후 1회만 선언, 이하 모든 로직에서 공유
  const normN = normName(name) || name;

  // Historical corrections must validate the ENTIRE affected timeline before
  // changing rawTrades. A past buy reduction or an edited sale can invalidate a
  // later sale even when the current holding appears non-negative.
  const candidate = { date, tradeType, qty, ratio, name:normN, code, acct:acctVal || '' };
  const timeline = _validateTradeTimelineCorrection(candidate, _editingTradeId);
  if (!timeline.ok) {
    err.textContent = timeline.message;
    err.style.display = 'block';
    return;
  }
  const currentQty = timeline.currentQty;

  const trade = {
    id:        _editingTradeId ?? genTradeId(),
    tradeType,
    acct:      acctVal,
    accountId: getAccountId(acctVal),
    assetType: f('te-assettype').value,
    name: normN, code, qty: isAction ? (isEditing ? qty : currentQty) : qty, price: isAction ? 0 : price, date,
    memo: f('te-memo').value.trim(),
  };
  if (isAction) {
    trade.ratio = ratio;
    trade.fractionalCash = Math.max(0, parseFloat(f('te-fractional-cash')?.value || '0') || 0);
  }

  // ★ [환율 연동] 외화 종목이면 외화 단가 + 매입 환율도 저장
  const ep2 = getEP(normN);
  const currency2 = (ep2?.currency || 'KRW').toUpperCase();
  if (currency2 !== 'KRW') {
    const fxPrice = parseFloat(f('te-price-fx')?.value || '0') || 0;
    const fxRate  = parseFloat(f('te-fx-rate')?.value  || '0') || 0;
    if (fxPrice > 0) trade.priceRaw = fxPrice;
    if (fxRate  > 0) trade.fxRateAtBuy = fxRate;
  }

  if (trade.assetType === '펀드' || trade.assetType === 'TDF') trade.fund = true;

  let targetIndex=-1;
  if (isEditing) {
    // Legacy number/string IDs must refer to the same immutable transaction.
    // An ID removed by another edit must NEVER produce a silent successful UI
    // close or a misleading commit with an unchanged ledger.
    const idx = rawTrades.findIndex(t =>
      t?.id != null && String(t.id) === String(_editingTradeId));
    if (idx === -1) {
      err.textContent='❌ 수정할 원본 거래가 사라졌습니다. 다시 조회해주세요';
      err.style.display='block';
      return;
    }
    // The DOM selection ID may be text while legacy ledger ID is numeric.
    // Retain the persisted ID exactly; never change identity during an edit.
    trade.id = rawTrades[idx].id;
    targetIndex=idx;
  }
  const proposed=targetIndex<0?rawTrades.concat(trade):rawTrades.map((t,i)=>i===targetIndex?trade:t);
  if(typeof _portfolioPreflightTradeProposal734_==='function'&&!_portfolioPreflightTradeProposal734_(proposed).ok){
    err.textContent='원장 정합성 오류 · 변경 전 데이터 유지. 거래 순서 및 수량을 확인해주세요.';err.style.display='block';return;
  }
  if(targetIndex<0)rawTrades.push(trade);else rawTrades[targetIndex]=trade;

  // EDITABLE_PRICES 동기화 (우선 원칙 유지)
  const epIdx = EDITABLE_PRICES.findIndex(e => e.name === normN);
  if (epIdx === -1) {
    // A rename alias must not create a second master for an existing code.
    if(!(code&&typeof getEPByCode==='function'&&getEPByCode(code)))epPush(normN, code, trade.assetType);
    if (code) STOCK_CODE[normN] = code;
  } else {
    if (!EDITABLE_PRICES[epIdx].code && code) {
      EDITABLE_PRICES[epIdx].code = code;
      STOCK_CODE[normN] = code;
    }
    if (!EDITABLE_PRICES[epIdx].assetType && !EDITABLE_PRICES[epIdx].type && trade.assetType) {
      EDITABLE_PRICES[epIdx].assetType = trade.assetType;
    }
  }

  if(_commitTrades()===false){_editingTradeId=trade.id;err.textContent='정합성 검증 미완료 · 원격 저장 보류. 현재 입력을 수정해주세요.';err.style.display='block';return;}
  closeTradeEdit();
}

function editTrade(id) {
  // DOM dataset은 항상 문자열이므로 숫자형 레거시 ID도 동일하게 비교합니다.
  const t = rawTrades.find(t => String(t.id) === String(id));
  if (t) openAddTrade(t);
}
