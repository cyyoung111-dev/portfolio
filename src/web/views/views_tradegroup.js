// ── views_tradegroup.js
// 종목별 거래내역 그룹 뷰 (renderTradeGroupView)
// tgToggle, goToTradeGroup
// ─────────────────────────────────────────────────────────────

let _tgFilter      = { name: '', acct: '' };
let _tgFilterTimer = null;
let _tgFilterComposing = false;

function _tgFilterIsComposing(evt) {
  return !!(_tgFilterComposing || evt?.isComposing || evt?.inputType === 'insertCompositionText');
}

function _scheduleTgFilterRender(el) {
  clearTimeout(_tgFilterTimer);
  const caretStart = Number.isFinite(el?.selectionStart) ? el.selectionStart : null;
  const caretEnd = Number.isFinite(el?.selectionEnd) ? el.selectionEnd : caretStart;
  _tgFilterTimer = setTimeout(() => {
    if (_tgFilterComposing) return;
    renderView(true);
    const inp = document.getElementById('tgFilterName');
    if (inp) {
      const v = inp.value;
      const start = caretStart === null ? v.length : Math.min(caretStart, v.length);
      const end = caretEnd === null ? start : Math.min(caretEnd, v.length);
      inp.focus();
      inp.setSelectionRange(start, end);
    }
  }, 260);
}

function _tgFilterDebounce(evt, el) {
  clearTimeout(_tgFilterTimer);
  if (_tgFilterIsComposing(evt)) return;
  _scheduleTgFilterRender(el || document.getElementById('tgFilterName'));
}

function tgFilterCompStart() {
  _tgFilterComposing = true;
  clearTimeout(_tgFilterTimer);
}
function tgFilterCompEnd(el) {
  _tgFilterComposing = false;
  setTimeout(() => {
    _tgFilter.name = el?.value || _tgFilter.name || '';
    _scheduleTgFilterRender(el);
  }, 0);
}

function _tgSearchKey(value) {
  return _normalizeSearchText(value);
}

function _tgSearchTargets(name) {
  const ep = getEP(name);
  return [
    name,
    ep?.code || '',
    ep?.sector || '',
    getEPType(ep, ''),
  ];
}

function _tgMatchesFilter(name, queryKey) {
  if (!queryKey) return true;
  return _tgSearchTargets(name).some(value => _searchIncludes(value, queryKey));
}

function _tgCalcPosition(trades) {
  const reduced=_portfolioReduceLedger(trades),m=[...reduced.positions.values()];
  const sum=k=>m.reduce((n,x)=>n+x[k],0),qty=sum('qty'),totalCost=sum('totalCost');
  return {qty,totalCost,avgCost:qty>0?totalCost/qty:0,realizedPnl:sum('realizedPnl'),buyCount:sum('buyCount'),sellCount:sum('sellCount'),issues:reduced.issues};
}

function _tgInstrumentKey(t){
  const code=typeof normalizeStockCode==='function'?normalizeStockCode(t.code):String(t.code||'');
  const ep=typeof getEPByCode==='function'&&code?getEPByCode(code):typeof getEP==='function'?getEP(t.name):null;
  return JSON.stringify([code||ep?.code||t.name,String(t.currency||ep?.currency||'UNKNOWN').toUpperCase()]);
}
function _tgBuildGroup(name, acctFilter, instrumentKey=null) {
  const allTrades=rawTrades.filter(t=>instrumentKey?_tgInstrumentKey(t)===instrumentKey:t.name===name);
  const trades = (acctFilter ? allTrades.filter(t => t.acct === acctFilter) : allTrades)
    .sort((a,b) => (a.date||'').localeCompare(b.date||''));
  const byAcct = {};
  trades.forEach(t => {
    const acct = t.acct || '(미지정)';
    (byAcct[acct] || (byAcct[acct] = [])).push(t);
  });
  const accounts = Object.entries(byAcct)
    .sort(([a], [b]) => a.localeCompare(b, 'ko'))
    .map(([acct, acctTrades]) => ({ acct, trades: acctTrades, ..._tgCalcPosition(acctTrades) }));
  const summary = accounts.reduce((out, account) => {
    out.qty += account.qty;
    out.totalCost += account.totalCost;
    out.realizedPnl += account.realizedPnl;
    out.buyCount += account.buyCount;
    out.sellCount += account.sellCount;
    return out;
  }, { qty: 0, totalCost: 0, realizedPnl: 0, buyCount: 0, sellCount: 0 });
  summary.avgCost = summary.qty > 0 ? summary.totalCost / summary.qty : 0;
  summary.issues=accounts.flatMap(a=>a.issues||[]);
  return { trades, accounts, ...summary };
}

function renderTradeGroupView(area) {
  if(typeof _renderOperatingTrades734_==='function'&&_renderOperatingTrades734_(area,true))return;
  const saleContext = typeof _buildTradeRealizedContext === 'function' ? _buildTradeRealizedContext(rawTrades) : null;
  const sourceTrades = _tgFilter.acct ? rawTrades.filter(t => t.acct === _tgFilter.acct) : rawTrades;
  const instruments=[...new Map(sourceTrades.filter(t=>t.name).map(t=>[_tgInstrumentKey(t),t])).entries()].sort((a,b)=>a[1].name.localeCompare(b[1].name,'ko'));
  const queryKey = _tgSearchKey(_tgFilter.name);
  const filtered = queryKey
    ? instruments.filter(([,t]) => _tgMatchesFilter(t.name,queryKey)||_searchIncludes(t.code,queryKey))
    : instruments;

  function calcGroup(name,instrumentKey,instrument) {
    const position=_tgBuildGroup(name,_tgFilter.acct,instrumentKey);
    const ep=(typeof getEPByCode==='function'&&instrument.code?getEPByCode(instrument.code):null)||getEP(name);
    const code=instrument.code||(ep&&ep.code)||'';
    const sector  = (ep && ep.sector) || '기타';
    const type    = getEPType(ep, position.trades[0]?.assetType || '주식');
    return { ...position, code, sector, type };
  }

  area.innerHTML = `
  <div class="p-0-4">
    <div class="flex-between-mb14">
      <div>
        <h3 class="h3-section">📊 종목별 거래내역</h3>
        <p class="mt-3-muted-72">종목 클릭 → 거래 상세 펼치기</p>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end">
        <input id="tgFilterName" placeholder="🔍 종목명·코드 검색" value="${_escapeHtml(_tgFilter.name)}"
          data-tg-filter="name"
          style="background:var(--s2);border:1px solid var(--border);border-radius:var(--ui-command-radius,var(--radius-control));padding:5px 10px;color:var(--text);font-size:var(--ui-field-font,var(--type-body));width:150px"/>
        <select data-tg-filter="acct" style="background:var(--s2);border:1px solid var(--border);border-radius:var(--ui-command-radius,var(--radius-control));padding:5px 8px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))">
          <option value="">전체 계좌</option>
          ${getAcctList().filter(a => a !== '전체' && a !== '합계').map(a => `<option value="${_escapeHtml(a)}"${_tgFilter.acct===a?' selected':''}>${_escapeHtml(a)}</option>`).join('')}
        </select>
        <button data-tg-action="audit-all" class="btn-edit-sm" title="현재 검색 결과 전체 계좌/거래 대조">🧪 전체 검증</button>
      </div>
    </div>

    ${rawTrades.length === 0 ? `
    <div class="info-box-blue-lg">
      <div class="emoji-lg">📋</div>
      <div class="txt-blue-700">거래 이력이 없어요</div>
      <div class="txt-muted-75">거래 이력 탭에서 먼저 거래를 입력해주세요</div>
    </div>` : filtered.length === 0 ? `
    <div class="empty-msg">검색 결과가 없어요</div>
    ` : `
    <div class="flex-col-gap8">
      ${filtered.map(([instrumentKey,instrument]) => {
        const name=instrument.name;
        const g=calcGroup(name,instrumentKey,instrument);
        const isHolding = g.qty > 0;
        const pnlColor  = g.realizedPnl >= 0 ? 'var(--green)' : 'var(--red)';
        const pnlSign   = g.realizedPnl >= 0 ? '+' : '';
        // ★ 현재단가/평가금액/매입금액 계산
        const ep         = getEP(name);
        const epCode     = (ep && ep.code) || '';
        const currency=String(instrument.currency||ep?.currency||'UNKNOWN').toUpperCase();
        const quote=savedPrices[g.code]||savedPrices[epCode]||savedPrices[name]||null;
        const usd=currency==='USD'&&typeof _portfolioUsdValuationFor==='function'?_portfolioUsdValuationFor(g.code,Number(quote)):null;
        const foreign=currency!=='USD'&&currency!=='KRW'&&typeof _portfolioVerifiedForeignValuationFor==='function'?
          _portfolioVerifiedForeignValuationFor(g.code,currency,Number(quote)):null;
        const rate=currency==='KRW'?1:currency==='USD'?usd?.rate:
          foreign?.currency===currency&&foreign?.currentConnection===true&&foreign?.market===String(ep?.market||'').trim().toUpperCase()&&
          _portfolioTradeDayValid(foreign.date)&&_portfolioTradeDayValid(foreign.quoteDate)&&foreign.date<=foreign.quoteDate&&foreign.quote===Number(quote)?foreign.rate:null;
        const curPrice=quote>0&&rate>0?Math.round(quote*rate):null;
        const evalAmt=curPrice!=null?curPrice*g.qty:null;
        const costAmt    = g.avgCost * g.qty;
        return `
        <div class="tg-group" data-tg-code="${_escapeHtml(g.code)}" style="background:var(--s1);border:1px solid var(--border);border-radius:10px;overflow:hidden">
          <!-- 종목 요약 헤더 (클릭으로 토글) -->
          <div data-tg-action="toggle" style="display:flex;align-items:center;gap:10px;padding:11px 14px;cursor:pointer;user-select:none">
            <span style="font-size:.65rem;color:var(--muted);transform:rotate(0deg);transition:transform .2s;display:inline-block" class="tg-arrow">▶</span>
            <div style="flex:1;min-width:0">
              <div class="flex-ac-g8-wrap">
                <span class="tg-name" style="font-weight:650;font-size:var(--type-body)">${_escapeHtml(name)}</span>
                ${g.code ? `<span style="display:block;font-size:.65rem;color:var(--muted);font-variant-numeric:tabular-nums;margin-top:1px">${_escapeHtml(g.code)}</span>` : ''}
                <span style="font-size:.65rem;padding:2px 6px;border-radius:4px;background:var(--c-purple2-10);color:var(--purple-lt)">${_escapeHtml(g.type)}</span>
                <span style="font-size:.65rem;padding:2px 6px;border-radius:4px;background:var(--c-muted-10);color:var(--muted)">${_escapeHtml(g.sector)}</span>
                ${g.issues.length?'<span style="color:var(--amber)">원장 미확인 '+g.issues.length+'건</span>':isHolding
                  ? `<span style="font-size:.65rem;padding:2px 7px;border-radius:10px;background:rgba(74,222,128,.12);color:var(--green-lt);font-weight:600">보유중 ${g.qty.toLocaleString()}주</span>`
                  : `<span style="font-size:.65rem;padding:2px 7px;border-radius:10px;background:var(--c-muted-10);color:var(--muted)">청산완료</span>`}
              </div>
              <div style="display:flex;gap:14px;margin-top:4px;font-size:.70rem;color:var(--muted);flex-wrap:wrap">
                <span>매수 <b class="c-text">${g.buyCount}</b>건</span>
                <span>매도 <b class="c-text">${g.sellCount}</b>건</span>
                ${isHolding ? `<span>주식수 <b class="c-text">${g.qty.toLocaleString()}</b></span>` : ''}
                ${isHolding ? `<span>매입단가 <b class="c-text">${Math.round(g.avgCost).toLocaleString()}</b></span>` : ''}
                ${isHolding ? `<span>매입금액 <b class="c-text">${Math.round(costAmt).toLocaleString()}</b></span>` : ''}
                ${isHolding && curPrice != null ? `<span>현재단가 <b style="color:var(--cyan)">${curPrice.toLocaleString()}</b></span>` : ''}
                ${isHolding && evalAmt != null ? `<span>평가금액 <b style="color:var(--cyan)">${Math.round(evalAmt).toLocaleString()}</b></span>` : ''}
                ${g.sellCount > 0 ? `<span>실현손익 <b style="color:${pnlColor}">${pnlSign}${Math.round(g.realizedPnl).toLocaleString()}</b></span>` : ''}
              </div>
              ${g.accounts.length > 1 && !_tgFilter.acct ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
                ${g.accounts.map(a => `<span style="font-size:.64rem;padding:3px 7px;border:1px solid var(--border);border-radius:999px;color:var(--muted);background:var(--s2)">
                  ${_escapeHtml(a.acct)} · ${a.qty.toLocaleString()}주 · ${Math.round(a.totalCost).toLocaleString()}원
                </span>`).join('')}
              </div>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0" data-tg-no-toggle="1">
              <span style="font-size:.70rem;color:var(--muted);white-space:nowrap;margin-right:4px">${g.trades.length}건</span>
              <button data-tg-action="add-buy" data-bname="${_escapeHtml(name)}" data-bcode="${_escapeHtml(g.code)}" data-instrument="${_escapeHtml(instrumentKey)}" title="매수 추가" class="btn-buy-sm">＋ 매수</button>
              <button data-tg-action="audit" data-bname="${_escapeHtml(name)}" data-bcode="${_escapeHtml(g.code)}" data-instrument="${_escapeHtml(instrumentKey)}" title="계좌/거래 대조" class="btn-edit-sm">🧪 검증</button>
              ${isHolding ? `<button data-tg-action="add-sell" data-bname="${_escapeHtml(name)}" data-bcode="${_escapeHtml(g.code)}" data-instrument="${_escapeHtml(instrumentKey)}" title="매도 추가" class="btn-sell-sm">－ 매도</button>` : ''}
            </div>
          </div>

          <!-- 거래 상세 테이블 (기본 숨김) -->
          <div class="tg-detail" style="display:none;border-top:1px solid var(--border);overflow-x:auto">
            <div style="padding:8px 12px 0;text-align:right;font-size:.65rem;color:var(--muted)">(단위:원)</div>
            <table style="width:100%;border-collapse:collapse;font-size:.72rem;min-width:400px">
              <thead>
                <tr style="background:var(--s2);border-bottom:1px solid var(--border)">
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:left">날짜</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:center">구분</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:left">계좌</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">수량</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">단가</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">금액</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:right">손익</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:left">메모</th>
                  <th style="padding:8px 12px;font-size:var(--type-caption);font-weight:600;color:var(--muted);text-align:center">수정</th>
                </tr>
              </thead>
              <tbody>
                ${(() => {
                  const runByAcct = {};
                  return g.trades.map(t => {
                    const acctKey = t.acct || '(미지정)';
                    const run = runByAcct[acctKey] || (runByAcct[acctKey] = { qty: 0, cost: 0 });
                    const isBuy  = t.tradeType === 'buy';
                    const isSell = t.tradeType === 'sell';
                    const usdSale = isSell ? saleContext?.realizedByTrade?.get(t)?.usdSale : null;
                    const price  = t.price || 0;
                    const qty    = t.qty   || 0;
                    const amount = price * qty;
                    let pnlCell  = '';
                    if (isBuy) {
                      run.qty  += qty;
                      run.cost += qty * price;
                    } else if (isSell) {
                      const avg = run.qty > 0 ? run.cost / run.qty : 0;
                      const pnl = (price - avg) * Math.min(qty, run.qty);
                      const pct = avg > 0 ? ((price - avg) / avg * 100) : 0;
                      const pc  = pnl >= 0 ? 'var(--green)' : 'var(--red)';
                      const ps  = pnl >= 0 ? '+' : '';
                      pnlCell   = `<div style="color:${pc};font-weight:600">${ps}${Math.round(pnl).toLocaleString()}</div>
                                   <div style="font-size:.65rem;color:${pc}">${ps}${pct.toFixed(1)}%</div>`;
                      run.cost -= Math.min(qty, run.qty) * avg;
                      run.qty  -= Math.min(qty, run.qty);
                    }
                    return `<tr style="border-bottom:1px solid var(--border);background:${isSell?'rgba(239,68,68,.03)':'transparent'}">
                      <td style="padding:7px 12px;text-align:center;color:var(--muted);white-space:nowrap;font-size:var(--type-body)">${_escapeHtml(fmtDateDot(t.date)||'⚠️없음')}</td>
                      <td style="padding:7px 12px;text-align:center">
                        ${isSell ? `<span class="trade-badge-sell">📉 매도</span>` : `<span class="trade-badge-hold">📈 매수</span>`}
                      </td>
                      <td style="padding:7px 12px;text-align:center;white-space:nowrap;font-size:var(--type-body)">
                        <span class="adot" style="background:${ACCT_COLORS[t.acct]||'var(--muted)'}"></span>${_escapeHtml(t.acct || '-')}
                      </td>
                      <td style="padding:7px 12px;text-align:right;font-variant-numeric:tabular-nums;font-size:var(--type-body)">${qty.toLocaleString()}</td>
                      <td style="padding:7px 12px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:var(--type-body);color:${isSell?'var(--red-lt)':'var(--green-lt)'}">
                        ${price.toLocaleString()}
                      </td>
                      <td style="padding:7px 12px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:var(--type-body)">${amount.toLocaleString()}</td>
                      <td style="padding:7px 12px;text-align:right">
                        ${usdSale ? _renderUsdTradeSale(usdSale) : pnlCell || '<span style="color:var(--muted)">-</span>'}
                      </td>
                      <td style="padding:7px 12px;text-align:left;color:var(--muted);font-size:var(--type-body)">${_escapeHtml(t.memo||'')}</td>
                      <td style="padding:7px 12px;text-align:center">
                        <button data-tg-action="edit" data-trade-id="${_escapeHtml(String(t.id ?? ''))}" class="btn-edit-sm">✏️</button>
                      </td>
                    </tr>`;
                  }).join('');
                })()}
              </tbody>
            </table>
            <!-- 이 종목 거래 추가 버튼 -->
            <div style="display:flex;gap:8px;padding:9px 12px;border-top:1px solid var(--border);background:var(--s2)">
              <button data-tg-action="add-buy" data-bname="${_escapeHtml(name)}" data-bcode="${_escapeHtml(g.code)}" data-instrument="${_escapeHtml(instrumentKey)}" class="btn-buy-lg">📈 매수 추가</button>
              ${isHolding ? `<button data-tg-action="add-sell" data-bname="${_escapeHtml(name)}" data-bcode="${_escapeHtml(g.code)}" data-instrument="${_escapeHtml(instrumentKey)}" class="btn-sell-lg">📉 매도 추가</button>` : ''}
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>`}
  </div>`;

  _bindTradeGroupViewEvents(area);
}


function _bindTradeGroupViewEvents(area) {
  if (!area || area._tradeGroupDelegatedBound) return;
  area._tradeGroupDelegatedBound = true;

  area.addEventListener('click', function(e) {
    const actionEl = e.target.closest('[data-tg-action]');
    if (!actionEl || !area.contains(actionEl)) return;
    const action = actionEl.dataset.tgAction;
    const name = actionEl.dataset.bname || '',code=actionEl.dataset.bcode||'',instrument=actionEl.dataset.instrument||null;
    if (action === 'toggle') {
      if (e.target.closest('[data-tg-no-toggle]')) return;
      tgToggle(actionEl);
    } else if (action === 'add-buy' && typeof openAddTrade === 'function') {
      openAddTrade({ name, code }, 'buy');
    } else if (action === 'add-sell' && typeof openAddTrade === 'function') {
      openAddTrade({ name, code }, 'sell');
    } else if (action === 'audit') {
      tgAuditStock(name,instrument);
    } else if (action === 'audit-all') {
      tgAuditAllStocks();
    } else if (action === 'edit') {
      const id = actionEl.dataset.tradeId;
      if (id) editTrade(id);
    }
  });

  area.addEventListener('input', function(e) {
    if (e.target.dataset?.tgFilter === 'name') {
      _tgFilter.name = e.target.value;
      _tgFilterDebounce(e, e.target);
    }
  });

  area.addEventListener('change', function(e) {
    if (e.target.dataset?.tgFilter === 'acct') {
      _tgFilter.acct = e.target.value || '';
      renderView();
    }
  });

  area.addEventListener('compositionstart', function(e) {
    if (e.target.dataset?.tgFilter === 'name') tgFilterCompStart();
  });

  area.addEventListener('compositionend', function(e) {
    if (e.target.dataset?.tgFilter === 'name') tgFilterCompEnd(e.target);
  });
}

function tgToggle(header) {
  const group  = header.closest('.tg-group');
  const detail = group.querySelector('.tg-detail');
  const arrow  = header.querySelector('.tg-arrow');
  const open   = detail.style.display === 'none';
  detail.style.display = open ? 'block' : 'none';
  if (arrow) arrow.style.transform = open ? 'rotate(90deg)' : 'rotate(0deg)';
}

// 거래이력 탭 → 종목명 클릭 시 종목별 거래 뷰로 이동 + 해당 종목 자동 펼치기
function goToTradeGroup(name,code='') {
  if(typeof _operatingManaged734_==='function'&&_operatingManaged734_()){
    _operatingTradeFilters734.tradegroup={query:String(code||name||''),account:'',type:''};switchView('tradegroup');return;
  }
  _tgFilter.name = code||name;
  switchView('tradegroup');
  requestAnimationFrame(() => {
    document.querySelectorAll('.tg-group').forEach(g => {
      const title = g.querySelector('.tg-name');
      if (title && (code?g.dataset.tgCode===String(code):title.textContent.trim()===name)) {
        const detail = g.querySelector('.tg-detail');
        const arrow  = g.querySelector('.tg-arrow');
        if (detail && detail.style.display === 'none') {
          detail.style.display = 'block';
          if (arrow) arrow.style.transform = 'rotate(90deg)';
        }
      }
    });
  });
}



function _tgBuildAuditRows(name,instrumentKey=null) {
  const target=String(name||'').trim();
  if(!target)return {target,rows:[],issues:[]};
  const match=t=>instrumentKey?_tgInstrumentKey(t)===instrumentKey:(t.name||'').trim()===target;
  const filtered=rawTrades.filter(match),reduced=_portfolioReduceLedger(filtered),byAcct={};
  for(const t of reduced.trades){
    const acct=t.acct||'(미지정)',row=byAcct[acct]||(byAcct[acct]={buyQty:0,sellQty:0,buyAmt:0,netQty:0});
    if(t.tradeType==='buy'){row.buyQty+=Number(t.qty);row.buyAmt+=Number(t.qty)*Number(t.price);}
    if(t.tradeType==='sell')row.sellQty+=Number(t.qty);
  }
  for(const m of reduced.positions.values()){const acct=m.trade.acct;byAcct[acct]||={buyQty:0,sellQty:0,buyAmt:0,netQty:0};byAcct[acct].netQty+=m.qty;}
  const byAcctHoldings={};rawHoldings.filter(match).forEach(h=>{const acct=h.acct||'(미지정)';byAcctHoldings[acct]=(byAcctHoldings[acct]||0)+Number(h.qty||0);});
  const accts=[...new Set([...Object.keys(byAcct),...Object.keys(byAcctHoldings)])].sort((a,b)=>a.localeCompare(b,'ko'));
  const rows=accts.map(acct=>{const t=byAcct[acct]||{buyQty:0,sellQty:0,buyAmt:0,netQty:0};const hQty=byAcctHoldings[acct]||0;return {acct,...t,hQty,diff:Math.round((hQty-t.netQty)*10000)/10000};});
  return {target,rows,issues:reduced.issues};
}

function _tgFormatAuditLine(row) {
  return `${row.acct} | 매수 ${row.buyQty.toLocaleString()} / 매도 ${row.sellQty.toLocaleString()} / 순수량 ${row.netQty.toLocaleString()} | 보유 ${row.hQty.toLocaleString()} | 차이 ${row.diff.toLocaleString()}`;
}

function tgAuditAllStocks() {
  const instruments=[...new Map(rawTrades.filter(t=>t.name).map(t=>[_tgInstrumentKey(t),t])).entries()];
  const queryKey=_tgSearchKey(_tgFilter.name);
  const targets=queryKey?instruments.filter(([,t])=>_tgMatchesFilter(t.name,queryKey)||_searchIncludes(t.code,queryKey)):instruments;
  if (targets.length === 0) {
    alert('검증할 종목이 없습니다.');
    return;
  }

  const mismatches = [];
  let checkedRows = 0;
  targets.forEach(([key,t]) => {
    const name=t.name;const audit=_tgBuildAuditRows(name,key);
    checkedRows += audit.rows.length;
    const badRows = audit.rows.filter(row => row.diff !== 0);
    if(badRows.length||audit.issues.length)mismatches.push({name,rows:badRows,issues:audit.issues.length});
  });

  const title = queryKey ? `검색 결과 ${targets.length}개 종목` : `전체 ${targets.length}개 종목`;
  if (mismatches.length === 0) {
    alert(`[종목별 전체 검증] ${title}\n계좌 ${checkedRows}개 항목 모두 차이 0입니다.`);
    return;
  }

  const lines = [`[종목별 전체 검증] ${title}`, `불일치 ${mismatches.length}개 종목`, ''];
  mismatches.slice(0, 30).forEach(item => {
    lines.push(`■ ${item.name}${item.issues?' · 원장 미확인 '+item.issues+'건':''}`);
    item.rows.forEach(row => lines.push('  ' + _tgFormatAuditLine(row)));
  });
  if (mismatches.length > 30) lines.push(`... 외 ${mismatches.length - 30}개 종목`);
  lines.push('', '※ 차이가 0이 아니면 해당 계좌 거래 내역 점검 필요');
  alert(lines.join('\n'));
}

function tgAuditStock(name,instrumentKey=null) {
  const audit=_tgBuildAuditRows(name,instrumentKey);
  if (!audit.target) return;

  const lines = audit.rows.map(_tgFormatAuditLine);
  const msg = [`[${audit.target}] 계좌별 대조`, ...(audit.issues.length?['원장 미확인 '+audit.issues.length+'건']:[]), ...lines, '', '※ 차이가 0이 아니면 해당 계좌 거래 내역 점검 필요'].join('\n');
  alert(msg);
}
