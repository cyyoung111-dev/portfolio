// ════════════════════════════════════════════════════════════════
//  views_table.js — 종목 테이블 렌더링
//  의존: views_table_state.js, views_table_filters.js
// ════════════════════════════════════════════════════════════════

// 활성 필터 칩 렌더링
function buildActiveFiltersBar(tableId) {
  const st = getTableState(tableId);
  const entries = Object.entries(st.filters);
  if (entries.length === 0) return '';

  const tableIdEsc = _escapeHtml(tableId);
  const colLabels = { acct:'계좌', type:'구분', name:'종목명', sector:'섹터' };
  const chips = entries.map(([col, vals]) => {
    const label = colLabels[col] || col;
    const valStr = vals.size===0?'선택 없음':vals.size <= 3 ? [...vals].map(v => _escapeHtml(v)).join(', ') : `${vals.size}개 선택`;
    return `<span class="active-filter-chip">
      ${_escapeHtml(label)}: <strong>${valStr}</strong>
      <button data-table-action="clear-filter" data-table-id="${tableIdEsc}" data-col="${_escapeHtml(col)}">✕</button>
    </span>`;
  }).join('');

  return `<div class="active-filters-bar">
    <span class="txt-muted-68">🔍 활성 필터:</span>
    ${chips}
    <button data-table-action="clear-all-filters" data-table-id="${tableIdEsc}" class="btn-link">전체 해제</button>
  </div>`;
}

// 테이블 내부 HTML 빌더 (필터/정렬 상태 반영)
function buildTableInner(rawData, tableId, extraCol) {
  const perfRun = window.__pfPerfRun;
  if (window.__pfPerfMode && typeof perfRun === 'function') {
    return perfRun(`buildTableInner:${tableId}`, () => buildTableInnerCore(rawData, tableId, extraCol));
  }
  return buildTableInnerCore(rawData, tableId, extraCol);
}

function buildTableInnerCore(rawData, tableId, extraCol) {
  const st = getTableState(tableId);
  const data = applyFiltersAndSort(rawData, tableId);
  const valuationUnverified = typeof _portfolioPricingUnavailable === 'function'
    && _portfolioPricingUnavailable();

  const hasFilters = Object.keys(st.filters).length > 0;
  const filteredBadge = hasFilters
    ? `<span class="filter-active-badge">🔍 ${data.length}/${rawData.length}</span>` : '';

  function thFilter(col, label) {
    const isFiltered = !!st.filters[col];
    const badge = isFiltered ? `<span class="c-amber">▼</span>` : `<span style="opacity:.35">▼</span>`;
    return `<th class="th-filter" data-table-action="open-filter" data-table-id="${_escapeHtml(tableId)}" data-col="${_escapeHtml(col)}">
      ${_escapeHtml(label)} ${badge}
    </th>`;
  }

  function thSort(col, label) {
    const cls = st.sortCol === col ? ' ' + st.sortDir : '';
    return `<th class="th-filter num${cls}" data-table-action="sort" data-table-id="${_escapeHtml(tableId)}" data-col="${_escapeHtml(col)}">
      ${_escapeHtml(label)} <span class="sort-icon"></span>
    </th>`;
  }

  const headerCols = [
    extraCol === '섹터' ? thFilter('sector','섹터') : '',
    thFilter('acct','계좌'),
    thFilter('type','구분'),
    thFilter('name','종목명'),
    thSort('qty','주식수'),
    thSort('cost','매입단가'),
    thSort('costAmt','매입금액'),
    thSort('price','현재단가'),
    thSort('eval','평가금액'),
    thSort('pnl','손익'),
    thSort('pct','수익률'),
  ].join('');

  let totalEval = 0;
  let totalCost = 0, unknownCost=0, unknownCount=0;
  const rowsHtml = [];

  data.forEach(r => {
    const rowUnverified=valuationUnverified||r.priceUnverified===true;
    if(rowUnverified){unknownCost+=Number(r.costAmt)||0;unknownCount++;}else{totalEval+=(r.evalAmt||0);totalCost+=(r.costAmt||0);}
    const pC2 = pColor(r.pnl), pS2 = pSign(r.pnl);
    const currency = (r.currency || 'KRW').toUpperCase();
    const isForeign = currency !== 'KRW'&&!r.storedKrw;
    const priceCell = rowUnverified
      ? '<span class="c-muted" title="GAS 전체 복원이 완료되지 않아 현재가를 확인할 수 없습니다.">미검증</span>'
      : r.directFund?'미확인':r.fund
      ? `<span style='color:var(--cyan)'>${r.price.toLocaleString()}</span>`
      : r.price
        ? `${r.price.toLocaleString()}${isForeign ? `<span style="font-size:.60rem;color:var(--amber);margin-left:3px;font-weight:700">${currency}</span>` : ''}`
        : '<span class="c-muted">-</span>';
    const qtyCell = r.directFund?'미확인':r.qty != null ? r.qty.toLocaleString() : '-';
    const costCell = r.directFund?'미확인':r.cost != null ? r.cost.toLocaleString() : '-';
    const costAmtCell = r.costAmt != null ? fmtW(r.costAmt) : '-';

    let sectorCell = '';
    if (extraCol === '섹터') {
      const sectorColor = SECTOR_COLORS[r.sector] || 'var(--muted)';
      sectorCell = `<td><span style="font-size:.70rem;padding:2px 8px;border-radius:4px;background:${sectorColor}22;color:${sectorColor}">${_escapeHtml(r.sector || '기타')}</span></td>`;
    }

    rowsHtml.push(`<tr>
      ${sectorCell}
      <td><span class="adot" style="background:${ACCT_COLORS[r.acct]||'var(--muted)'}"></span>${_escapeHtml(r.acct || '-')}</td>
      <td><span class="tag">${_escapeHtml(r.type || '-')}</span></td>
      <td class="fw6"><span data-table-action="go-trade-group" data-gname="${_escapeHtml(r.name || '')}" data-gcode="${_escapeHtml(r.code||'')}" class="dotted-link" title="종목별 거래 보기">${_escapeHtml(r.name || '-')}</span>${r.code?`<span class="lbl-62-mt2">${_escapeHtml(r.code)}</span>`:''}</td>
      <td class="num">${qtyCell}</td>
      <td class="num">${costCell}</td>
      <td class="num">${costAmtCell}</td>
      <td class="num">${priceCell}</td>
      <td class="num">${rowUnverified ? '미확인' : fmtW(r.evalAmt)}</td>
      <td class="num" style="color:${pC2}">${rowUnverified ? '—' : pS2+fmt(r.pnl)}</td>
      <td class="num" style="color:${pC2}">${rowUnverified ? '—' : pS2+r.pct.toFixed(1)+'%'}</td>
    </tr>`);
  });

  const totalPnl  = totalEval - totalCost;
  const totalPct  = totalCost > 0 ? totalPnl / totalCost * 100 : 0;
  const pC = pColor(totalPnl), pS = pSign(totalPnl);

  let html = `${buildActiveFiltersBar(tableId)}
  <div class="tbl-wrap">
    <div class="tbl-head">
      <h3>종목 목록 ${filteredBadge}</h3>
      <div class="tsum">${unknownCount?'미확인 '+unknownCount+'건 · 참고 원가 '+fmt(unknownCost)+' · 확인 범위만 집계<br>':''}${valuationUnverified
        ? 'GAS 복원 미완료 · 가격·평가액·손익 표시 보류'
        : `평가 <b>${fmt(totalEval)}</b> &nbsp; 손익 <span style="color:${pC}">${pS}${fmt(totalPnl)} (${pS}${totalPct.toFixed(1)}%)</span> <span class="txt-muted-68">(단위:원)</span>`}</div>
    </div>
    <div class="overflow-x-auto"><table><thead><tr>${headerCols}</tr></thead><tbody>`;
  html += rowsHtml.join('');
  html += `</tbody></table></div></div>`;

  return html;
}
