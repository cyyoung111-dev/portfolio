// ════════════════════════════════════════════════════════════════
//  views_history.js — 스냅샷 히스토리, 구글시트탭, 종목코드탭
//  의존: data.js, settings.js, views_system.js
// ════════════════════════════════════════════════════════════════
function _calcHistoryMdd(points, valueKey) {
  let peak = -Infinity;
  let peakDate = '';
  let maxDrawdown = 0;
  let maxPeakDate = '';
  let troughDate = '';
  (Array.isArray(points) ? points : []).forEach(point => {
    const value = Number(point?.[valueKey]);
    if (!Number.isFinite(value) || value < 0) return;
    if (value > peak) {
      peak = value;
      peakDate = point?.date || '';
      return;
    }
    const drawdown = peak > 0 ? ((value / peak) - 1) * 100 : 0;
    if (drawdown < maxDrawdown) {
      maxDrawdown = drawdown;
      maxPeakDate = peakDate;
      troughDate = point?.date || '';
    }
  });
  return { pct: maxDrawdown, peakDate: maxPeakDate, troughDate };
}

const HISTORY_BENCHMARK_VISUALS = Object.freeze({
  KOSPI: { color: '#60a5fa', dash: '' },
  KOSDAQ: { color: '#34d399', dash: '5 3' },
  SP500: { color: '#f97316', dash: '7 4' },
  DOW: { color: '#f472b6', dash: '' },
  // 손익 상승선의 초록색과 혼동되지 않도록 녹색 성분이 강한 teal 대신 밝은 cyan을 사용합니다.
  NASDAQ: { color: '#22d3ee', dash: '' },
  NASDAQ100: { color: '#a78bfa', dash: '' },
});

const HISTORY_BLOCKING_INTEGRITY_STATUSES = Object.freeze(['PARTIAL', 'MISMATCH', 'CONFLICT', 'NO_SNAPSHOT', 'PRICE_SUSPICIOUS']);
function _isVerifiedHistoryPoint(point) {
  return !HISTORY_BLOCKING_INTEGRITY_STATUSES.includes(String(point?.integrityStatus || 'UNCHECKED'));
}

// Opt-in attribution requires an exact evaluation date and independently proven source amounts.
// Existing servers do not return this optional field; their totals remain authoritative.
function _historyValuationAttribution(snapshot, date, total) {
  const evidence = snapshot?.valuationAttribution;
  if (!evidence || evidence.date !== date || !Number.isFinite(total)) return null;
  const closedCarry=evidence.basis==='HOLDINGS_CLOSED_FX_CARRY_V1';
  if (!closedCarry && evidence.basis!=='HOLDINGS_EXACT_DATE_V1') return null;
  if (closedCarry && (!/^\d{4}-\d{2}-\d{2}$/.test(evidence.fxSourceDate || '') || evidence.fxSourceDate>=date)) return null;
  const { instrumentPnlKrw, fxPnlKrw } = evidence;
  if (![instrumentPnlKrw, fxPnlKrw].every(Number.isSafeInteger) || instrumentPnlKrw + fxPnlKrw !== total) return null;
  return { instrumentPnlKrw, fxPnlKrw, ...(closedCarry ? {fxSourceDate:evidence.fxSourceDate} : {}) };
}

function _historyAttributionToggle(event) {
  const box = event.target;
  if (!box?.matches('[data-history-fx-toggle]')) return;
  const chart = event.currentTarget;
  box.toggleAttribute('checked', box.checked);
  chart.querySelector('[data-history-fx-layer]')?.setAttribute('visibility', box.checked ? 'visible' : 'hidden');
  chart.querySelector('[data-history-fx-detail]')?.toggleAttribute('hidden', !box.checked);
  if (typeof _captureSuccessfulHistoryView === 'function') _captureSuccessfulHistoryView();
}

function _historyAttributionDateChanged(event) {
  const select = event.target;
  if (!select?.matches('[data-history-fx-date]')) return;
  const output = event.currentTarget.querySelector('[data-history-fx-values]');
  if (output) output.textContent = select.selectedOptions[0]?.dataset.values || '';
  Array.from(select.options).forEach(option => option.toggleAttribute('selected', option.selected));
  if (typeof _captureSuccessfulHistoryView === 'function') _captureSuccessfulHistoryView();
}

function _drawHistoryChart(wrap, snapshots, _mode, benchmarkOpt) {
  const W = Math.min(wrap.clientWidth || 700, 900);
  const H = 260;
  const PAD = { top: 20, right: 54, bottom: 52, left: 72 };
  const CW = W - PAD.left - PAD.right;
  const CH = H - PAD.top - PAD.bottom;

  // 데이터 추출 (손익 중심)
  const pts = snapshots.map(s => ({
    date: _mode === 'month' ? _fmtHistDateShortMonth(s.date || '') : _fmtHistDateShortWeek(s.date || ''),
    rawDate: _normalizeHistDate(s.date || ''),
    cost: parseFloat(s.costAmt || s.cost || 0),
    eval: parseFloat(s.evalAmt || s.total || s.eval || 0),
    navInputRequired: !!s.navInputRequired,
    navInputRequiredCodes: Array.isArray(s.navInputRequiredCodes) ? s.navInputRequiredCodes : [],
    integrityStatus: String(s.integrityStatus || 'UNCHECKED'),
  }));
  pts.forEach((p, i) => {
    p.pnl = p.eval - p.cost;
    p.attribution = _isVerifiedHistoryPoint(p)
      ? _historyValuationAttribution(snapshots[i], p.rawDate, p.pnl) : null;
  });

  // 거래별 순현금흐름을 제거한 기간수익률을 연결해 추가 매수·매도를 성과로 오인하지 않습니다.
  const portfolioMddPoints = _buildCashflowAdjustedReturnIndex(
    (Array.isArray(benchmarkOpt?.portfolioSnapshots) ? benchmarkOpt.portfolioSnapshots : snapshots).filter(_isVerifiedHistoryPoint),
    typeof rawTrades !== 'undefined' ? rawTrades : []
  );
  const portfolioMdd = _calcHistoryMdd(portfolioMddPoints, 'returnIndex');
  const portfolioFirst = portfolioMddPoints[0]?.returnIndex || 0;
  const portfolioLast = portfolioMddPoints[portfolioMddPoints.length - 1]?.returnIndex || 0;
  const portfolioDelta = portfolioFirst > 0 && portfolioLast > 0
    ? (portfolioLast / portfolioFirst - 1) * 100
    : 0;
  // Use the exact cashflow-adjusted MDD trough; a raw portfolio-value low is
  // NOT an MDD trough when deposits or withdrawals changed invested capital.
  const portfolioMddTroughSnapshot = portfolioMdd.troughDate
    ? (Array.isArray(benchmarkOpt?.portfolioSnapshots) ? benchmarkOpt.portfolioSnapshots : snapshots)
      .find(s => _normalizeHistDate(s?.date || '') === portfolioMdd.troughDate)
    : null;
  const portfolioMddTroughCost = portfolioMddTroughSnapshot
    ? Number(portfolioMddTroughSnapshot.costAmt ?? portfolioMddTroughSnapshot.cost)
    : NaN;
  const portfolioMddTroughEval = portfolioMddTroughSnapshot
    ? Number(portfolioMddTroughSnapshot.evalAmt || portfolioMddTroughSnapshot.total || portfolioMddTroughSnapshot.eval || 0)
    : NaN;

  // Cashflow-adjusted MDD expressed as trough-date capital-equivalent loss.
  // This is NOT the raw peak-to-trough valuation difference.
  const portfolioMddEquivalentLoss = Number.isFinite(portfolioMddTroughEval)
    && portfolioMddTroughEval > 0 && portfolioMdd.pct < 0 && portfolioMdd.pct > -100
    ? portfolioMddTroughEval * (-portfolioMdd.pct / 100) / (1 + portfolioMdd.pct / 100)
    : null;

  const validPts = pts.filter(_isVerifiedHistoryPoint);
  if (!validPts.length) {
    wrap.innerHTML = '<div style="padding:36px;text-align:center;color:var(--amber)">⚠️ 선택 기간의 Snapshot이 모두 오류/충돌 상태라 정상 손익선을 표시할 수 없습니다.</div>';
    return;
  }
  const fxAmounts = validPts.filter(p => p.attribution).map(p => p.attribution.fxPnlKrw);
  const moneyValues = validPts.map(p => p.pnl).concat(fxAmounts);
  const minMoney = Math.min(...moneyValues);
  const maxMoney = Math.max(...moneyValues);
  const moneyPad = (maxMoney - minMoney) * 0.1 || Math.max(Math.abs(maxMoney), Math.abs(minMoney)) * 0.08 || 1000000;
  const yMoneyMin = minMoney - moneyPad;
  const yMoneyMax = maxMoney + moneyPad;

  const xScale = i => PAD.left + (i / (pts.length - 1 || 1)) * CW;
  const yMoney = v => PAD.top + CH - ((v - yMoneyMin) / (yMoneyMax - yMoneyMin || 1)) * CH;

  // 손익 polyline
  const pnlSegments = [];
  let pnlSegment = [];
  pts.forEach((p, i) => {
    if (!_isVerifiedHistoryPoint(p)) {
      if (pnlSegment.length) pnlSegments.push(pnlSegment);
      pnlSegment = [];
    } else pnlSegment.push(`${xScale(i).toFixed(1)},${yMoney(p.pnl).toFixed(1)}`);
  });
  if (pnlSegment.length) pnlSegments.push(pnlSegment);
  const pnlLines = pnlSegments.map(segment => `<polyline points="${segment.join(' ')}" fill="none" stroke="var(--green)" stroke-width="2.5" stroke-linejoin="round"/>`).join('');
  const fxStroke = '#a78bfa';
  const fxSegments = [];
  let fxSegment = [];
  const signedKrw = amount => `${amount > 0 ? '+' : ''}${_fmtKrw(amount)}`;
  const attributionText = p => p.attribution
    ? `원화 평가손익 ${signedKrw(p.pnl)} = 상품 평가손익 ${signedKrw(p.attribution.instrumentPnlKrw)} + 환율 평가손익 ${signedKrw(p.attribution.fxPnlKrw)}${p.attribution.fxSourceDate ? ' · 외환 휴장 이월 '+p.attribution.fxSourceDate : ''}`
    : (_isVerifiedHistoryPoint(p)
      ? `원화 평가손익 ${signedKrw(p.pnl)} · 환율·매입원가 근거 미확보: 세부 손익 미표시`
      : '스냅샷 확인 필요: 손익 미표시');
  const fxDots = pts.map((p, i) => {
    if (!p.attribution) {
      if (fxSegment.length) fxSegments.push(fxSegment);
      fxSegment = [];
      return '';
    }
    const x = xScale(i).toFixed(1);
    const y = yMoney(p.attribution.fxPnlKrw).toFixed(1);
    fxSegment.push(`${x},${y}`);
    return `<circle cx="${x}" cy="${y}" r="2" fill="${fxStroke}"><title>${_escapeHtml(p.rawDate + ' · ' + attributionText(p))}</title></circle>`;
  }).join('');
  if (fxSegment.length) fxSegments.push(fxSegment);
  const fxLines = fxSegments.filter(segment => segment.length > 1).map(segment =>
    `<polyline points="${segment.join(' ')}" fill="none" stroke="${fxStroke}" stroke-width="2" stroke-dasharray="5 4"/>`).join('');
  const invalidPointCount = pts.reduce((count, p) => count + (!_isVerifiedHistoryPoint(p) ? 1 : 0), 0);
  const denseIntegrityMarkers = invalidPointCount > 24;
  const integrityMarkers = pts.map((p, i) => {
    if (_isVerifiedHistoryPoint(p)) return '';
    const x = xScale(i).toFixed(1);
    // 오류 날짜가 많을 때 전체 높이 점선을 모두 그리면 dash 위상이 겹쳐 차트가 가로 줄무늬처럼 보입니다.
    // 밀집 구간은 상단 짧은 tick만 표시하고 상세 상태는 상단 정합성 요약에서 확인합니다.
    if (denseIntegrityMarkers) {
      return `<line x1="${x}" y1="${PAD.top}" x2="${x}" y2="${PAD.top + 8}" stroke="var(--amber)" stroke-width="1.4" opacity=".8"/>`;
    }
    return `<g><line x1="${x}" y1="${PAD.top}" x2="${x}" y2="${PAD.top + CH}" stroke="var(--amber)" stroke-dasharray="3 3" opacity=".75"/><circle cx="${x}" cy="${PAD.top + 5}" r="2.6" fill="var(--amber)"/></g>`;
  }).join('');
  // 손익 fill path (0선 기준)
  const zero    = yMoney(0).toFixed(1);
  const pnlFill = '';

  // x축 레이블 (최대 5개 + 마지막)
  const labelStep = Math.max(1, Math.ceil(pts.length / 5));
  let xLabels = '';
  for (let i = 0; i < pts.length; i += labelStep) {
    xLabels += `<text x="${xScale(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--muted)">${pts[i].date || ''}</text>`;
  }
  if ((pts.length - 1) % labelStep !== 0) {
    xLabels += `<text x="${xScale(pts.length - 1).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="var(--muted)">${pts[pts.length - 1].date || ''}</text>`;
  }

  // 비교지수 정렬 (우측축, 복수 선택)
  const benchTypes = Array.isArray(benchmarkOpt?.types) ? benchmarkOpt.types : [];
  const benchSeriesMap = benchmarkOpt?.seriesMap || {};
  const benchMetaMap = benchmarkOpt?.metaMap || {};
  const benchLines = benchTypes.map((benchType) => {
    const benchRaw = Array.isArray(benchSeriesMap[benchType]) ? benchSeriesMap[benchType] : [];
    const benchByDate = {};
    benchRaw.forEach(b => { if (b.date && b.value > 0) benchByDate[b.date] = b.value; });

    // ★ [버그수정] base 계산 개선 — 스냅샷 시작일 기준 지수값을 정확히 찾기
    //   기존: carry-over 후 arr[0].raw → 지수 데이터가 스냅샷 시작일보다 늦게 시작하면
    //         첫 carry값이 base가 되어 수익률이 왜곡됨
    //   수정: 스냅샷 첫 날짜 이전 중 가장 가까운 지수값을 base로 사용
    const firstSnapshotDate = snapshots[0]?.date || '';
    let base = 0;
    if (firstSnapshotDate) {
      if (benchByDate[firstSnapshotDate]) {
        base = benchByDate[firstSnapshotDate];
      } else {
        const sortedBenchDates = Object.keys(benchByDate).sort();
        // 스냅샷 시작일 이전 중 가장 가까운 날짜 (carry-back)
        for (let di = sortedBenchDates.length - 1; di >= 0; di--) {
          if (sortedBenchDates[di] <= firstSnapshotDate) {
            base = benchByDate[sortedBenchDates[di]];
            break;
          }
        }
        // carry-back 없으면 가장 첫 값 사용
        if (!base && sortedBenchDates.length > 0) base = benchByDate[sortedBenchDates[0]];
      }
    }

    // carry-over: 스냅샷 날짜별 지수값 매핑 (해당 날짜 없으면 직전값 사용)
    let lastBench = 0;
    const arr = pts.map((p, i) => {
      const date = snapshots[i]?.date || '';
      const now = benchByDate[date];
      if (now > 0) lastBench = now;
      return { i, date, raw: lastBench || 0 };
    }).filter(b => b.raw > 0);
    arr.forEach(b => { b.idx = base > 0 ? (b.raw / base * 100) : 0; });
    // MDD는 주간/월간 스냅샷 간격이 아니라 조회된 지수의 일별 원자료로 계산해
    // 기간 중간의 실제 저점을 놓치지 않도록 합니다.
    const lastSnapshotDate = snapshots[snapshots.length - 1]?.date || '';
    const dailyMddPoints = benchRaw
      .filter(b => b?.date && Number(b?.value) > 0
        && (!firstSnapshotDate || b.date >= firstSnapshotDate)
        && (!lastSnapshotDate || b.date <= lastSnapshotDate))
      .map(b => ({ date: b.date, raw: Number(b.value) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const mdd = _calcHistoryMdd(dailyMddPoints.length ? dailyMddPoints : arr, dailyMddPoints.length ? 'raw' : 'idx');
    const usedSymbol = String(benchMetaMap[benchType] || '');
    const latestRaw = benchRaw.filter(row => row?.date && Number(row?.value)>0
      && (!lastSnapshotDate || row.date<=lastSnapshotDate)).at(-1);
    const sourceSet = [...new Set(benchRaw.map(row=>String(row?.source||'SOURCE_NOT_TAGGED')))];
    const sourceLabel = sourceSet.map(source=>source==='NH_REGULAR_CLOSE'?'NH'
      :source==='KRX_OFFICIAL'?'KRX'
      :source==='FDR_KRX_CACHE'?'FDR·KRX 참고 종가'
      :source.includes('YAHOO')?'Yahoo':'원천 미확인').join(' + ');
    const latestDate=latestRaw?.sourceDate||latestRaw?.date||'';
    const latestPrice=Number(latestRaw?.value)||0;
    const displayType = benchType;
    const chartDisplayType = displayType;
    const visual = HISTORY_BENCHMARK_VISUALS[benchType] || { color: '#94a3b8', dash: '' };
    return { type: benchType, displayType, chartDisplayType, usedSymbol, color: visual.color, dash: visual.dash, pts: arr, mdd,
      sourceLabel,latestDate,latestPrice };
  }).filter(x => x.pts.length > 1);
  const hasBench = benchLines.length > 0;
  const allIdx = hasBench ? benchLines.flatMap(x => x.pts.map(p => p.idx)) : [];
  const minIdx = hasBench ? Math.min(...allIdx) : 90;
  const maxIdx = hasBench ? Math.max(...allIdx) : 110;
  const idxPad = (maxIdx - minIdx) * 0.15 || 5;
  const yIdxMin = minIdx - idxPad;
  const yIdxMax = maxIdx + idxPad;
  const yIdx = v => PAD.top + CH - ((v - yIdxMin) / (yIdxMax - yIdxMin || 1)) * CH;
  const benchLineSvg = hasBench
    ? benchLines.map(line => {
        const ptsStr = line.pts.map((b) => `${xScale(b.i).toFixed(1)},${yIdx(b.idx).toFixed(1)}`).join(' ');
        return `<polyline points="${ptsStr}" fill="none" stroke="${line.color}" stroke-width="2.1" stroke-linejoin="round"${line.dash ? ` stroke-dasharray="${line.dash}"` : ''}/>`;
      }).join('')
    : '';

  // y축 레이블 (왼쪽: 금액, 오른쪽: 지수)
  let yLabels = '';
  let yLabelsRight = '';
  const yTicks = 4;
  for (let i = 0; i <= yTicks; i++) {
    const moneyV = yMoneyMin + (yMoneyMax - yMoneyMin) * (i / yTicks);
    const idxV   = yIdxMin + (yIdxMax - yIdxMin) * (i / yTicks);
    const y = yMoney(moneyV).toFixed(1);
    yLabels += `<text x="${PAD.left - 5}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="10" fill="var(--muted)">${_fmtAxisKrw(moneyV)}</text>`;
    yLabelsRight += `<text x="${PAD.left + CW + 5}" y="${y}" dominant-baseline="middle" font-size="10" fill="var(--muted)">${hasBench ? idxV.toFixed(1) : ''}</text>`;
    yLabels += `<line x1="${PAD.left}" y1="${y}" x2="${PAD.left + CW}" y2="${y}" stroke="var(--border)" stroke-width="0.5"/>`;
  }

  // 마지막 포인트 표시
  const lastPt = pts[pts.length - 1];
  const lastX  = xScale(pts.length - 1);
  const pnlColor = lastPt.pnl >= 0 ? 'var(--green)' : 'var(--red)';
  const portfolioDeltaColor = portfolioDelta >= 0 ? 'var(--green)' : 'var(--red-lt)';
  const navInputMarkers = pts.map((point, index) => point.navInputRequired
    ? `<circle data-history-action="marker-date" data-date="${_escapeHtml(point.rawDate)}" cx="${xScale(index).toFixed(1)}" cy="${yMoney(point.pnl).toFixed(1)}" r="7" fill="#f59e0b" stroke="var(--s1)" stroke-width="2" style="cursor:pointer"><title>${_escapeHtml(point.rawDate)} · 손익 ${_escapeHtml(_fmtKrw(point.pnl))} · ${_escapeHtml(point.navInputRequiredCodes.join(', '))} NAV 미확정 (선택하여 상세 보기)</title></circle>`
    : '').join('');

  wrap.innerHTML = `
    <div class="hist-legend-list">
      <label class="hist-legend-chip"><input type="checkbox" data-history-fx-toggle><span>환율 평가손익선 표시</span></label>
      ${fxAmounts.length ? '' : '<span class="hist-context-note">이 기간은 환율·매입원가 근거가 없어 환율선이 비어 있습니다.</span>'}
    </div>
    <div data-history-fx-detail hidden>
      <p class="hist-context-note">원화 평가손익 = 상품 평가손익 + 환율 평가손익. 배당·실현손익·현금 제외. 근거 없는 날짜는 선을 잇지 않습니다.</p>
      <label>기준일 <select data-history-fx-date>${pts.map((p, i) => `<option${i === pts.length - 1 ? ' selected' : ''} data-values="${_escapeHtml(attributionText(p))}">${_escapeHtml(p.rawDate)}</option>`).join('')}</select></label>
      <p data-history-fx-values aria-live="polite">${_escapeHtml(attributionText(lastPt))}</p>
    </div>
    <svg class="hist-chart-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="선택 기간 손익 및 비교지수 변화 추이" style="display:block;max-width:100%;font-variant-numeric:tabular-nums">
      <defs>
        <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${lastPt.pnl >= 0 ? '#22c55e' : '#ef4444'}" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="${lastPt.pnl >= 0 ? '#22c55e' : '#ef4444'}" stop-opacity="0.03"/>
        </linearGradient>
      </defs>
      ${yLabels}
      ${yLabelsRight}
      ${xLabels}
      <!-- 손익 fill -->
      <path d="${pnlFill}" fill="url(#pnlGrad)" />
      <!-- 0선 -->
      <line x1="${PAD.left}" y1="${zero}" x2="${PAD.left + CW}" y2="${zero}"
        stroke="${lastPt.pnl >= 0 ? 'var(--green)' : 'var(--red)'}" stroke-width="0.8" stroke-dasharray="3,3"/>
      <!-- 손익 라인 -->
      ${pnlLines}
      <g data-history-fx-layer visibility="hidden">${fxLines}${fxDots}</g>
      ${integrityMarkers}
      ${navInputMarkers}
      ${benchLineSvg}
      <!-- 마지막 포인트 dot -->
      ${!_isVerifiedHistoryPoint(lastPt) ? '' : `<circle data-history-action="marker-date" data-date="${_escapeHtml(lastPt.rawDate)}" cx="${lastX.toFixed(1)}" cy="${yMoney(lastPt.pnl).toFixed(1)}" r="6" fill="${pnlColor}" stroke="var(--s1)" stroke-width="2" style="cursor:pointer"><title>${_escapeHtml(lastPt.rawDate)} · 손익 ${_escapeHtml(_fmtKrw(lastPt.pnl))} · 최신 저장 스냅샷 (선택하여 상세 보기)</title></circle>`}
      <!-- 지수 범례는 그래프 하단의 반응형 칩에서 표시합니다. -->
    </svg>
    <div class="hist-legend-list" aria-label="선택한 비교지수 수익률">
      <span class="hist-legend-chip" title="현금흐름 반영 MDD 구간: ${_escapeHtml(portfolioMdd.troughDate ? `${portfolioMdd.peakDate || '-'} → ${portfolioMdd.troughDate}` : '선택 기간 내 하락 없음')}">
        <span class="hist-legend-mark hist-legend-mark-portfolio" style="--hist-accent:${pnlColor}"></span>
        <span class="hist-legend-label">원화 평가손익</span>
        <strong style="color:${portfolioDeltaColor}">${portfolioDelta >= 0 ? '+' : ''}${portfolioDelta.toFixed(1)}%</strong>
      </span>
      ${hasBench ? benchLines.map(line => {
        const last = line.pts[line.pts.length - 1];
        const delta = last ? (last.idx - 100) : 0;
        const mddTitle = line.mdd?.troughDate
          ? `${line.mdd.peakDate || '-'} → ${line.mdd.troughDate}` : '선택 기간 내 하락 없음';
        return `<span class="hist-legend-chip" title="MDD 구간: ${_escapeHtml(mddTitle)}">
          <span class="hist-legend-mark ${line.dash ? 'is-dashed' : ''}" style="--hist-accent:${line.color}"></span>
          <span class="hist-legend-label">${_escapeHtml(line.displayType)}</span>
          <strong style="color:${line.color}">${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%</strong>
        </span>`;
      }).join('') : ''}
    </div>
    <div class="hist-kpi-grid">
      <div class="hist-kpi-card">
        <div class="hist-kpi-label">현재 손익</div>
        <strong class="hist-kpi-number" style="color:${pnlColor}">${pSign(lastPt.pnl)}${_fmtKrw(lastPt.pnl)}</strong>
        <div class="hist-kpi-caption">최신 평가 기준</div>
      </div>
      <div class="hist-kpi-card" title="매수·매도 순현금흐름을 제외한 기간수익률">
        <div class="hist-kpi-label">나의 손익 변화 <span title="매수·매도 순현금흐름을 제외한 기간수익률">ⓘ</span></div>
        <strong class="hist-kpi-number" style="color:${portfolioDeltaColor}">${portfolioDelta >= 0 ? '+' : ''}${portfolioDelta.toFixed(1)}%</strong>
        <div class="hist-kpi-caption">현금흐름 보정 기간수익률</div>
      </div>
      <div class="hist-mdd-key-card" title="현금흐름을 보정한 일별 수익률 지수의 고점 대비 최대 하락률">
        <div class="hist-mdd-head"><span class="hist-kpi-label">최대 낙폭 · MDD</span><strong class="hist-mdd-value">${portfolioMdd.pct.toFixed(1)}%</strong><span class="hist-mdd-loss">고점 대비 감소액(환산) <strong>${portfolioMddEquivalentLoss === null ? "산출 불가" : "-" + _fmtKrw(portfolioMddEquivalentLoss)}</strong></span></div>
        <div class="hist-mdd-when">
          <strong>최대 낙폭일 ${portfolioMdd.troughDate ? _fmtHistDateCompact(portfolioMdd.troughDate) : '하락 없음'}</strong>
          <span class="hist-mdd-trough-eval">매입원가 <strong>${Number.isFinite(portfolioMddTroughCost) ? _fmtKrw(portfolioMddTroughCost) : '-'}</strong></span><span class="hist-mdd-trough-eval">평가금액 <strong>${Number.isFinite(portfolioMddTroughEval) ? _fmtKrw(portfolioMddTroughEval) : '-'}</strong></span>
        </div>
        <details class="hist-mdd-more">
          <summary>계산 기준</summary>
          <div class="hist-mdd-detail">수익률 MDD는 현금흐름 보정 기준입니다. 감소액은 최대 낙폭일 평가금액과 보정 수익률로 환산한 값이며 실제 고점·저점 평가금액 차이가 아닙니다.${Number.isFinite(portfolioMddTroughEval) && portfolioMdd.troughDate ? ` 최대 낙폭일 평가금액: ${_fmtKrw(portfolioMddTroughEval)}.` : ''}</div>
        </details>
      </div>
    </div>
    ${hasBench ? `<details class="hist-benchmark-details">
      <summary class="hist-benchmark-toggle"><span>비교지수 분석</span><span class="hist-benchmark-count">${benchLines.length}개 지수</span><span class="hist-benchmark-summary-note">수익률 · 낙폭 · 원천</span></summary>
      <div class="hist-benchmark-card-grid">
      ${benchLines.map(line => {
        const last = line.pts[line.pts.length - 1];
        const delta = last ? (last.idx - 100) : 0;
        return `<article class="hist-benchmark-card" style="--hist-accent:${line.color}">
          <div class="hist-benchmark-top">
            <span class="hist-benchmark-name"><i class="hist-benchmark-swatch ${line.dash ? 'is-dashed' : ''}"></i>${_escapeHtml(line.displayType)}</span>
          </div>
          <div class="hist-benchmark-stats">
            <strong class="hist-benchmark-change">${(delta >= 0 ? '+' : '') + delta.toFixed(1)}%</strong>
            <span class="hist-benchmark-risk">MDD <b>${line.mdd.pct.toFixed(1)}%</b></span>
          </div>
          <div class="hist-benchmark-period">${line.mdd?.troughDate ? `${_fmtHistDateCompact(line.mdd.peakDate)} → ${_fmtHistDateCompact(line.mdd.troughDate)}` : '기간 내 하락 없음'}</div>
          <details class="hist-benchmark-source">
            <summary>종가·원천</summary>
            <div class="hist-benchmark-source-body">
              <div>조회값 <b>${line.latestPrice ? line.latestPrice.toLocaleString("ko-KR",{maximumFractionDigits:4}) : '미확보'}</b></div>
              <div>기준일 <b>${_escapeHtml(line.latestDate || '날짜 미확인')}</b></div>
              <div>원천 ${_escapeHtml(line.sourceLabel)}</div>
            </div>
          </details>
        </article>`;
      }).join('')}
      </div>
    </details>` : ''}`;
}

function _drawHistoryTable(wrap, snapshots) {
  const fmt = _fmtKrw;
  const recent = snapshots.filter(_isVerifiedHistoryPoint).reverse().slice(0, 10);
  const valid = snapshots
    .map(snapshot => ({ snapshot, evalAmt: parseFloat(snapshot.evalAmt || snapshot.total || snapshot.eval || 0) }))
    .filter(item => Number.isFinite(item.evalAmt) && _isVerifiedHistoryPoint(item.snapshot));
  const highest = valid.reduce((best, item) => !best || item.evalAmt > best.evalAmt ? item : best, null);
  const lowest = valid.reduce((best, item) => !best || item.evalAmt < best.evalAmt ? item : best, null);

  const extremeCard = (label, item, color) => {
    const costAmt = item ? Number(item.snapshot.costAmt ?? item.snapshot.cost) : NaN;
    const returnPct = item && Number.isFinite(costAmt) && costAmt > 0
      ? (item.evalAmt - costAmt) / costAmt * 100
      : NaN;
    const metric = (metricLabel, value, valueColor = 'var(--text)') => `<div class="hist-extreme-metric"><span>${metricLabel}</span><b style="color:${valueColor}">${value}</b></div>`;
    return `<article class="hist-extreme-card">
      <span class="hist-extreme-title">${label}</span>
      <strong class="hist-extreme-primary" style="color:${color}">${item ? fmt(item.evalAmt) : '-'}</strong>
      <span class="hist-extreme-date">${item ? _fmtHistDateCompact(item.snapshot.date || '') : '데이터 없음'}</span>
      <details class="hist-extreme-details">
        <summary>수익률·상세 보기</summary>
        <div class="hist-extreme-values">
          ${metric('매입원가', Number.isFinite(costAmt) ? fmt(costAmt) : '-')}
          ${metric('수익률', Number.isFinite(returnPct) ? `${returnPct >= 0 ? '+' : ''}${returnPct.toFixed(1)}%` : '-', Number.isFinite(returnPct) ? (returnPct >= 0 ? 'var(--green)' : 'var(--red)') : 'var(--muted)')}
        </div>
      </details>
    </article>`;
  };
  const diagnostics = _buildHistoryDiagnostics(snapshots);
  __histState.debugByDate = diagnostics;
  let html = `
    <div class="hist-extreme-heading">기간 최고·최저 평가금액 <span title="평가금액은 입출금을 포함합니다. 위 MDD의 현금흐름 보정 수익률 고점·저점과 다를 수 있습니다.">ⓘ</span></div>
    <div class="hist-extreme-grid">
      ${extremeCard('최고 평가액', highest, 'var(--green)')}
      ${extremeCard('최저 평가액', lowest, 'var(--blue-lt)')}
    </div>
    <div style="font-size:.72rem;font-weight:700;color:var(--muted);margin-bottom:6px">최근 스냅샷 (최대 10일 · 일별 기준)</div>
    <div style="overflow-x:auto">
    <table style="width:100%;border-collapse:collapse;font-size:.72rem;font-variant-numeric:tabular-nums">
      <thead>
        <tr style="border-bottom:1px solid var(--border);color:var(--muted)">
          <th style="text-align:left;padding:4px 6px;font-weight:600">날짜</th>
          <th style="text-align:right;padding:4px 6px;font-weight:600">평가금액</th>
          <th style="text-align:right;padding:4px 6px;font-weight:600">매입원가(거래기준)</th>
          <th style="text-align:right;padding:4px 6px;font-weight:600">손익</th>
          <th style="text-align:right;padding:4px 6px;font-weight:600">수익률</th>
        </tr>
      </thead>
      <tbody>`;
  recent.forEach(s => {
    const ev   = parseFloat(s.evalAmt || s.total || s.eval || 0);
    const co   = parseFloat(s.costAmt || s.cost || 0);
    const pnl  = ev - co;
    const pct  = co > 0 ? (pnl / co * 100).toFixed(1) : '-';
    const c    = pnl >= 0 ? 'var(--green)' : 'var(--red)';
    html += `<tr style="border-bottom:1px solid var(--c-black-12)">
      <td style="padding:5px 6px;color:var(--muted);white-space:nowrap">${_fmtHistDateCompact(s.date || '')}</td>
      <td style="padding:5px 6px;text-align:right;color:var(--text)">${fmt(ev)}</td>
      <td style="padding:5px 6px;text-align:right;color:var(--muted)">${fmt(co)}</td>
      <td style="padding:5px 6px;text-align:right;color:${c}">${pSign(pnl)}${fmt(pnl)}</td>
      <td style="padding:5px 6px;text-align:right;color:${c}">${pct !== '-' ? pSign(pnl) + pct + '%' : '-'}</td>
    </tr>`;
  });
  html += `</tbody></table></div><div id="histDebugPanel" style="margin-top:8px"></div>`;
  wrap.innerHTML = html;
  _renderHistDebugPanel(__histState.debugDate || '');
}

function _buildHistoryDiagnostics(snapshots) {
  const out = {};
  if (!Array.isArray(snapshots) || snapshots.length < 2) return out;
  // 앞·현재·뒤가 빠르게 원래 수준으로 돌아오는 경우를 고정 금액 임계치와 별도로 찾습니다.
  // 이는 GAS 원자료 진단을 요청할 후보일 뿐 오류 확정 판정에는 사용하지 않습니다.
  for (let i = 1; i < snapshots.length - 1; i++) {
    const prev = snapshots[i - 1], cur = snapshots[i], next = snapshots[i + 1];
    const value = item => Number(item.evalAmt || item.total || item.eval || 0);
    const cost = item => Number(item.costAmt || item.cost || 0);
    const baseline = Math.max(1, Math.abs(value(prev)));
    const departure = Math.abs(value(cur) - value(prev));
    const recovery = Math.abs(value(next) - value(prev));
    const costMovement = Math.max(Math.abs(cost(cur) - cost(prev)), Math.abs(cost(next) - cost(cur)));
    const trades = (typeof rawTrades === 'undefined' ? [] : rawTrades).filter(trade => {
      const date = _normalizeHistDate(trade.date || trade.tradeDate || '');
      return date >= prev.date && date <= next.date && /^(BUY|SELL|매수|매도)$/i.test(String(trade.type || trade.side || ''));
    });
    const tradeAmount = trades.reduce((sum, trade) => sum + Math.abs(Number(trade.amount || trade.total || (Number(trade.qty) * Number(trade.price)) || 0)), 0);
    const countPrev = Number(prev.itemCount || prev.holdingCount || prev.count || 0);
    const countCur = Number(cur.itemCount || cur.holdingCount || cur.count || 0);
    const countNext = Number(next.itemCount || next.holdingCount || next.count || 0);
    const countAnomaly = countPrev && countNext && countCur && countCur !== countPrev && countPrev === countNext;
    const sharpDeparture = departure / baseline >= 0.12;
    const immediateRecovery = recovery <= Math.max(baseline * 0.06, departure * 0.3);
    const unexplained = tradeAmount < departure * 0.35 && costMovement < departure * 0.35;
    if (sharpDeparture && immediateRecovery && unexplained) {
      out[cur.date] = { level: 'warn', kind: 'TRANSIENT_V', note: `일시적 V자 이탈 후보 (평가 ${_fmtKrw(value(cur) - value(prev))})`,
        prevDate: prev.date, nextDate: next.date, departure, recovery, costMovement, tradeAmount, countAnomaly };
    }
  }
  for (let i = 1; i < snapshots.length; i++) {
    const cur = snapshots[i], prev = snapshots[i - 1];
    const curEval = parseFloat(cur.evalAmt || cur.total || cur.eval || 0);
    const curCost = parseFloat(cur.costAmt || cur.cost || 0);
    const prevEval = parseFloat(prev.evalAmt || prev.total || prev.eval || 0);
    const prevCost = parseFloat(prev.costAmt || prev.cost || 0);
    const curQty = parseFloat(cur.qty || 0);
    const prevQty = parseFloat(prev.qty || 0);
    const dEval = curEval - prevEval;
    const dCost = curCost - prevCost;
    const absEval = Math.abs(dEval);
    const absCost = Math.abs(dCost);
    const prevEvalAbs = Math.max(1, Math.abs(prevEval));
    const evalJumpPct = absEval / prevEvalAbs;
    if (evalJumpPct >= 0.6 && absCost <= Math.max(100000000, prevCost * 0.1)) {
      out[cur.date] = out[cur.date] || {
        level: 'warn',
        note: `중복집계 의심 (평가 ${dEval>=0?'+':''}${_fmtKrw(dEval)}, 원가 ${dCost>=0?'+':''}${_fmtKrw(dCost)})`,
        curEval, prevEval, curCost, prevCost, curQty, prevQty, dEval, dCost, evalJumpPct,
      };
    } else if (absEval >= 500000000 && absCost <= Math.max(100000000, absEval * 0.12)) {
      out[cur.date] = out[cur.date] || {
        level: 'warn',
        note: `가격 영향 큼 (평가 ${dEval>=0?'+':''}${_fmtKrw(dEval)}, 원가 ${dCost>=0?'+':''}${_fmtKrw(dCost)})`,
        curEval, prevEval, curCost, prevCost, curQty, prevQty, dEval, dCost, evalJumpPct,
      };
    } else if (absCost >= 300000000) {
      out[cur.date] = {
        level: 'info',
        note: `매수/매도 영향 (원가 ${dCost>=0?'+':''}${_fmtKrw(dCost)})`,
        curEval, prevEval, curCost, prevCost, curQty, prevQty, dEval, dCost, evalJumpPct,
      };
    }
  }
  return out;
}

function _toggleHistDebug(date) {
  __histState.debugDate = (__histState.debugDate === date) ? '' : date;
  _renderHistDebugPanel(__histState.debugDate);
}

function _renderHistDebugPanel(date) {
  const panel = $el('histDebugPanel');
  if (!panel) return;
  const d = (__histState.debugByDate || {})[date];
  if (!date || !d) {
    panel.innerHTML = '';
    return;
  }
  const tone = d.level === 'warn' ? 'var(--amber)' : 'var(--muted)';
  panel.innerHTML = `
    <div style="border:1px solid var(--border);border-radius:10px;background:var(--s2);padding:10px 12px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div style="font-size:.72rem;font-weight:700;color:${tone}">🧪 ${_fmtHistDateCompact(date)} 디버그</div>
        <button data-action="toggle-hist-debug" data-date="${date}" style="border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:.7rem">닫기</button>
      </div>
      <div style="font-size:.66rem;color:var(--text);line-height:1.7">
        <div>• 진단: <span style="color:${tone}">${d.note}</span></div>
        <div>• 평가금액: ${_fmtKrw(d.prevEval)} → ${_fmtKrw(d.curEval)} (${d.dEval>=0?'+':''}${_fmtKrw(d.dEval)})</div>
        <div>• 매입원가: ${_fmtKrw(d.prevCost)} → ${_fmtKrw(d.curCost)} (${d.dCost>=0?'+':''}${_fmtKrw(d.dCost)})</div>
        <div>• 수량: ${(d.prevQty||0).toLocaleString()} → ${(d.curQty||0).toLocaleString()}</div>
        <div>• 평가단가(역산): ${d.prevQty>0 ? Math.round(d.prevEval/d.prevQty).toLocaleString() : '-'} → ${d.curQty>0 ? Math.round(d.curEval/d.curQty).toLocaleString() : '-'}</div>
        <div>• 평가 변동률(직전 대비): ${(d.evalJumpPct*100).toFixed(1)}%</div>
      </div>
    </div>`;
}

// GAS overallStatus covers multiple independent concerns. A completed
// PRICE + FUND close must remain visible even if a later NAV publication or
// another subsystem produces a warning. This does not certify a final NAV.
function _describePortfolioCloseStatus(a) {
  const close = a?.portfolioClose || {};
  const run = a?.closeRun || {};
  const attempt = a?.fundAttempt || {};
  const date = run.runDate;
  const exactDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const completed = exactDate && run.state === 'COMPLETE' && run.stage === 'COMPLETE'
    && close.runDate === date && close.priceDate === date
    && close.priceOk === true && close.fundOk === true
    && a.priceCloseState === 'COMPLETE' && a.fundCloseState === 'DONE'
    && attempt.state === 'DONE' && attempt.date === date
    && a.snapshotStale === false && a.portfolioCloseRunStale === false
    && a.snapshotLastDate === date && a.priceHistoryLastDate === date
    && a.expectedSnapshotDate === date
    && !a.portfolioCloseLastError && !a.fundLastError
    && (!Array.isArray(close.errors) || close.errors.length === 0)
    && Array.isArray(a.pendingKrxCloseDates) && a.pendingKrxCloseDates.length === 0
    // A missing Writer/deferred-work field is UNKNOWN, not a verified
    // clean state. Only explicit safety evidence can justify "마감 완료".
    && a.tradeLedgerWriteUnverified === false
    && Object.prototype.hasOwnProperty.call(a, 'pendingTradeSnapshotRebuildFrom')
    && (a.pendingTradeSnapshotRebuildFrom === ''
      || a.pendingTradeSnapshotRebuildFrom === '-'
      || a.pendingTradeSnapshotRebuildFrom === null)
    && Number.isSafeInteger(a.tradeSnapshotDeferredCount)
    && a.tradeSnapshotDeferredCount === 0;
  if (!completed || !['NORMAL', 'WARNING'].includes(a.overallStatus)) return null;
  const fundWarning = typeof a.fundLastWarning === 'string'
    ? a.fundLastWarning : '';
  if (a.overallStatus === 'NORMAL' && !fundWarning) {
    return {label: '마감 완료', color: 'var(--green-lt)', detail: '', navPending: false};
  }
  const navPending = a.overallStatus === 'WARNING' && fundWarning
    && /F0000[12]/.test(fundWarning)
    && /NAV 미확보|기준가격.*미확보|미공표|부분 완료/.test(fundWarning)
    && !/Snapshot 보호 충돌|스냅샷.*충돌|오류|실패/.test(fundWarning);
  return {
    label: navPending ? '마감 완료 · NAV 확인' : '마감 완료 · 경고 확인',
    color: 'var(--amber)',
    detail: navPending
      ? '가격·Snapshot 및 마감 실행 완료. 펀드의 최종 NAV 공표·수집은 별도 확인이 필요합니다.'
      : '마감 실행은 완료됐지만 별도 운영 경고를 확인해야 합니다.',
    navPending: !!navPending
  };
}

// Share the bounded read across clicks and replacements of the external
// connection pane. This is pending work only, not a cache of resolved status.
let _automationStatusInFlight = null;

async function loadAutomationStatusFromGsheet() {
  const body = document.getElementById('automationStatusBody');
  const badge = document.getElementById('automationStatusBadge');
  if (!body || !badge) return;
  const targetUrl = String(GSHEET_API_URL || '').trim();
  if (!targetUrl) {
    badge.textContent = '연동 필요';
    badge.style.color = 'var(--amber)';
    body.innerHTML = '<div style="color:var(--muted)">Apps Script 웹앱을 먼저 연결하세요.</div>';
    return;
  }
  const generation = getGsheetConnectionGeneration();
  if(typeof _operatingProjectionRoute734==='function'&&_operatingProjectionRoute734(targetUrl)){
    // The authenticated display receipt proves stored valuation only. It must
    // not invent a successful scheduled run or retry an obsolete legacy API.
    if(typeof _refreshOperatingDisplay734==='function')await _refreshOperatingDisplay734();
    if(!isGsheetConnectionCurrent(targetUrl,generation)||document.getElementById('automationStatusBody')!==body)return;
    const view=typeof _operatingDisplayStatus734==='function'?_operatingDisplayStatus734(targetUrl,generation):null;
    badge.textContent=view?.operatingStatus?'정규 제어 확인':view?'저장 평가 확인':'조회 확인 필요';badge.style.color=view?'var(--green-lt)':'var(--amber)';
    body.replaceChildren();
    const status=document.createElement('div');status.textContent=view?view.date+' 저장 평가 · '+view.count+'종목 · 세대 '+view.generation:'검증된 저장 평가가 아직 없습니다.';body.append(status);
    const note=document.createElement('div');note.textContent=view?.operatingStatus?'정규 제어 확인: '+view.operatingStatus.checkedAt+' · 운영 예약 8개. 실제 금융 저장·발행 성공과는 별도입니다.':'정규 실행·공동 발행·백업의 실제 영수증은 별도 운영 확인이 필요합니다. 이전 저장소 상태를 최신 운영 실패로 표시하지 않습니다.';body.append(note);
    return;
  }
  const isCurrentPane = () => isGsheetConnectionCurrent(targetUrl, generation)
    && document.getElementById('automationStatusBody') === body
    && document.getElementById('automationStatusBadge') === badge;
  let flight = _automationStatusInFlight;
  if (!flight || flight.targetUrl !== targetUrl || flight.generation !== generation) {
    flight = { targetUrl, generation, panes: new WeakMap() };
    const startedFlight = flight;
    _automationStatusInFlight = startedFlight;
    startedFlight.promise = requestGsheetActionJson('getAutomationStatus', {}, {
      targetUrl, timeoutMs: 60000, retry: 0, preserveError: true
    }).finally(() => {
      if (_automationStatusInFlight === startedFlight) _automationStatusInFlight = null;
    });
  }
  if (flight.panes.get(body) === badge) return;
  flight.panes.set(body, badge);
  badge.textContent = '조회 중';
  badge.style.color = 'var(--amber)';
  body.innerHTML = '<div style="color:var(--muted)">자동화 상태를 조회하고 있습니다. 최대 60초 정도 걸릴 수 있습니다.</div>';
  try {
    const data = await flight.promise;
    if (!isCurrentPane()) return;
    if (!data || data.status !== 'ok' || !data.automation) throw new Error(data?.message || '자동화 상태 응답 오류');
    const a = data.automation;
    const close = a.portfolioClose || {};
    const closeRun = a.closeRun || {};
    const fundAttempt = a.fundAttempt || {};
    const fundTimedOut = fundAttempt.state === 'TIMEOUT_SUSPECTED';
    const incomplete = closeRun.state === 'INCOMPLETE' || a.overallStatus === 'INCOMPLETE';
    const statusMap = {
      NORMAL: ['정상', 'var(--green-lt)'],
      WARNING: ['경고', 'var(--amber)'],
      ERROR: ['오류', 'var(--red-lt)'],
      NEVER_RUN: ['미실행', 'var(--muted)'],
      INCOMPLETE: ['실행 중단·미완료', 'var(--red-lt)']
    };
    const mapped = statusMap[a.overallStatus] || [a.overallStatus || '미확인', 'var(--muted)'];
    const closeDisplay = _describePortfolioCloseStatus(a);
    badge.textContent = closeDisplay?.label || mapped[0];
    badge.style.color = closeDisplay?.color || mapped[1];
    const closeTrigger = a.trigger?.hasDuplicateCloseTriggers
      ? `중복 ${Number(a.trigger?.closeCount || 0)}개`
      : (a.trigger?.hasClose ? '정상' : '없음');
    const priceState = a.krxPublication?.waiting ? 'KRX 공시 대기' : incomplete ? '이번 실행 미확정' : (close.priceOk === true ? '성공' : (close.priceOk === false ? '실패' : '미실행'));
    const fundState = incomplete ? '이번 실행 미확정' : (close.fundOk === true ? '성공' : (close.fundOk === false ? '실패' : '미실행'));
    const errorText = a.portfolioCloseLastError || a.fundLastError || (Array.isArray(close.errors) && close.errors.length ? close.errors.join(' | ') : '');
    const isNeverRun = a.overallStatus === 'NEVER_RUN';
    const closeStageInfo = incomplete ? ` · 단계 ${_escapeHtml(closeRun.stage || '미상')} · 단계 시각 ${_escapeHtml(closeRun.stageAt || '-')}` : '';
    const currentCloseStarted = incomplete ? _escapeHtml(closeRun.startedAt || '-') : _escapeHtml(close.finishedAt || close.startedAt || '아직 없음');
    const fundStartMs = Number(fundAttempt.startedAtMs || 0);
    const fundStartTime = Number.isFinite(fundStartMs) && fundStartMs > 0
      ? new Date(fundStartMs).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '-';
    const fundAttemptWarning = fundTimedOut
      ? '펀드 실행 완료 기록 없음 · 타임아웃 의심 · 시작 ' + _escapeHtml(fundStartTime)
        + ' · 대상일 ' + _escapeHtml(fundAttempt.date || '-')
      : '';
    const referenceErrorOnly = isNeverRun && !a.portfolioCloseLastError && !!a.fundLastError;
    body.innerHTML = `
      ${closeDisplay?.detail ? `<div class="gsheet-copy gsheet-alert" style="color:var(--amber)">${_escapeHtml(closeDisplay.detail)} · 원본 전체 상태: ${_escapeHtml(a.overallStatus || '미확인')}</div>` : ''}
      ${a.krxPublication?.waiting ? `<div class="gsheet-copy gsheet-alert" style="color:var(--amber)">KRX ${_escapeHtml(a.krxPublication.tradeDate || '')} 종가 공시 대기 · ${_escapeHtml(a.krxPublication.availableAfter || '')} 이후 공개 · 08:45 자동 재조회</div>` : ''}
      <div class="gsheet-automation-grid">
        <div><span class="gsheet-metric-label">GAS 버전</span><br><b>${_escapeHtml(a.gasVersion || data.gasVersion || '-')}</b></div>
        <div><span class="gsheet-metric-label">19시 통합 트리거</span><br><b style="color:${a.trigger?.hasClose && !a.trigger?.hasDuplicateCloseTriggers ? 'var(--green-lt)' : 'var(--red-lt)'}">${closeTrigger}</b></div>
        <div><span class="gsheet-metric-label">기존 분리 트리거</span><br><b style="color:${a.trigger?.hasLegacySplitTriggers ? 'var(--red-lt)' : 'var(--green-lt)'}">${a.trigger?.hasLegacySplitTriggers ? '남아 있음' : '없음'}</b></div>
        <div><span class="gsheet-metric-label">${incomplete ? '미완료 실행 시작' : '마지막 통합 실행'}</span><br><b>${currentCloseStarted}${closeStageInfo}</b></div>
        <div><span class="gsheet-metric-label">일반 종목</span><br><b>${priceState}${!incomplete && close.priceDate ? ' · ' + _escapeHtml(close.priceDate) : ''}${!incomplete && Number.isFinite(Number(close.priceRows)) && close.priceRows ? ' · ' + Number(close.priceRows) + '행' : ''}</b></div>
        <div><span class="gsheet-metric-label">펀드</span><br><b>${fundState}${incomplete ? '' : (close.fundLastDate ? ' · ' + _escapeHtml(close.fundLastDate) : (a.fundLastDate ? ' · ' + _escapeHtml(a.fundLastDate) : ''))}</b></div>
        <div><span class="gsheet-metric-label">펀드 실행 진단</span><br><b style="color:${fundTimedOut ? 'var(--amber)' : 'var(--muted)'}">${fundAttemptWarning || _escapeHtml(fundAttempt.state || '최근 시도 없음')}</b></div>
        <div><span class="gsheet-metric-label">Snapshot 최근일</span><br><b>${_escapeHtml(a.snapshotLastDate || '-')}</b></div>
        <div><span class="gsheet-metric-label">전체 가격이력 최근일 (NAV 포함)</span><br><b>${_escapeHtml(a.priceHistoryLastDate || '-')}</b></div>
        <div><span class="gsheet-metric-label">공식 KRX 종가 최근일</span><br><b>${_escapeHtml(a.officialKrxPriceHistoryLastDate || '확인되지 않음')}</b></div>
        <div><span class="gsheet-metric-label">조회 시각</span><br><b>${_escapeHtml(a.checkedAt || '-')}</b></div>
      </div>
      <div class="gsheet-copy gsheet-subsection" style="color:${errorText ? (referenceErrorOnly ? 'var(--amber)' : 'var(--red-lt)') : 'var(--muted)'};white-space:pre-wrap">
        ${incomplete
          ? ('미완료 실행: ' + _escapeHtml(closeRun.startedAt || '-') + ' / 단계 ' + _escapeHtml(closeRun.stage || '미상') + (errorText ? ' · 이전 오류(참고): ' + _escapeHtml(errorText) : ' · 완료 기록이 없어 확인 필요'))
          : errorText
          ? ((referenceErrorOnly ? '이전 펀드 오류(참고): ' : '최근 오류: ') + _escapeHtml(errorText))
          : (fundTimedOut ? '최근 경고: ' + fundAttemptWarning
          : (a.portfolioCloseRunStale
              ? '최근 경고: 통합 마감 실행 지연 · 기대 실행일 ' + _escapeHtml(a.expectedPortfolioCloseRunDate || '-')
              : (a.fundLastWarning ? '최근 경고: ' + _escapeHtml(a.fundLastWarning) : '최근 오류 없음')))}
      </div>`;
  } catch (error) {
    if (!isCurrentPane()) return;
    badge.textContent = '조회 실패';
    badge.style.color = 'var(--red-lt)';
    body.innerHTML = '<div style="color:var(--red-lt)">자동화 상태 조회 실패: ' + _escapeHtml(error?.message || String(error)) + '</div>';
  }
}

// ════════════════════════════════════════════════════════════════
//  renderGsheetView — 구글시트 연동 설정 탭
// ════════════════════════════════════════════════════════════════
// PC-local ledger/receipt diagnostics are intentionally read-only:
// no token, GAS URL, trade row, receipt ID or source payload is displayed.
function _portfolioLocalReceiptSummary() {
  const dirty = typeof _getPortfolioRemoteDirty === 'function'
    ? _getPortfolioRemoteDirty() : null;
  const target = typeof GSHEET_API_URL === 'string' ? GSHEET_API_URL : '';
  const records = typeof _readPortfolioRecoveryReceipts === 'function'
    ? (_readPortfolioRecoveryReceipts()?.[target] || {}) : {};
  const receipts = Object.values(records).filter(r => r && typeof r === 'object');
  const failure = typeof getGsheetSettingsLoadFailure === 'function'
    ? String(getGsheetSettingsLoadFailure() || '') : '';
  // Failure codes and stage labels only; never pass through arbitrary data.
  const reason = failure.match(/(SYNC_RECEIPT_[A-Z_]+|PORTFOLIO_SYNC_FAILED|LEGACY_SAVE_UNCONFIRMED|HOLDINGS_SAVE_TIMEOUT|TRADES_SAVE_TIMEOUT|MASTER_VALIDATION_FAILED)/g);
  return {
    pending: !!dirty,
    trades: Array.isArray(dirty?.trades) ? dirty.trades.length : 0,
    holdings: Array.isArray(dirty?.holdings) ? dirty.holdings.length : 0,
    needsLegacyReview: dirty?.legacyUntracked === true,
    receiptProtocol: dirty?.receiptProtocol === 1,
    attempted: receipts.filter(r => r.attempted === true).length,
    unconfirmed: receipts.filter(r => r.attempted === true && r.completed !== true).length,
    reason: reason?.join(' / ') || (failure ? '복원 단계 오류 · 상세코드 없음' : '없음')
  };
}

// Only diagnose a stable PARTIAL receipt. Never settle it or touch the local
// recovery journal even if the ledger matches: the derived state is separate.
async function _readPartialPortfolioTradeReceiptLedger_(record, target, generation, withProof=false) {
  const unavailable = 'PC·서버 거래원장 대조 미확인';
  try {
    const kind = record?.action;
    if (!['syncTrades','syncTradesV2'].includes(kind)
        || !target || !record?.id || typeof record.params?.data !== 'string'
        || typeof _tradeV2BrowserCanonical !== 'function'
        || typeof _tradeV2BrowserSha256 !== 'function'
        || typeof isGsheetConnectionCurrent !== 'function'
        || typeof _getPortfolioRemoteDirty !== 'function'
        || typeof _readPortfolioRecoveryReceipts !== 'function') return unavailable;
    const opts = {targetUrl:target, generation, timeoutMs:20000, retry:0, preserveError:true};
    const readDirty = () => _getPortfolioRemoteDirty();
    const readRecord = () => Object.values(_readPortfolioRecoveryReceipts()?.[target] || {})
      .find(r => r?.action === kind && r.id === record.id);
    const dirty = readDirty();
    const savedRecord = JSON.stringify(record);
    if (!dirty || dirty.target !== target || !dirty.epoch || !Array.isArray(dirty.trades)
        || JSON.stringify(readRecord()) !== savedRecord) return unavailable;
    const savedDirty = JSON.stringify(dirty);
    const stable = () => isGsheetConnectionCurrent(target, generation)
      && JSON.stringify(readDirty()) === savedDirty && JSON.stringify(readRecord()) === savedRecord;
    if (!stable()) return unavailable;
    const idOK = id => /^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(id);
    const canonical = (rows, requireIds) => {
      if (!Array.isArray(rows) || !rows.length) throw Error('LEDGER_SHAPE');
      const seen = new Set();
      return rows.slice().sort((a,b) => String(a?.date || '').localeCompare(String(b?.date || '')))
        .map(t => {
          if (!t || typeof t !== 'object' || typeof t.date !== 'string'
              || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)
              || !Number.isFinite(Date.parse(t.date+'T00:00Z'))
              || new Date(t.date+'T00:00Z').toISOString().slice(0,10) !== t.date
              || typeof t.tradeType !== 'string' || !t.tradeType || !String(t.name || '').trim()
              || t.qty == null || t.qty === '' || t.price == null || t.price === '')
            throw Error('LEDGER_ROW');
          const row = _tradeV2BrowserCanonical(t);
          if (requireIds && (!idOK(row[0]) || seen.has(row[0]))) throw Error('LEDGER_IDS');
          if (requireIds) seen.add(row[0]);
          return row;
        });
    };
    const requireLocalIds = kind === 'syncTradesV2';
    if (requireLocalIds && record.params.tradeLedgerProtocolVersion !== '2') return unavailable;
    const compareProjection = rows => requireLocalIds ? rows : rows.map(r => r.slice(1));
    const intended = JSON.stringify(compareProjection(canonical(JSON.parse(record.params.data), requireLocalIds)));
    const pc = JSON.stringify(compareProjection(canonical(dirty.trades, requireLocalIds)));
    // A subsequent local edit is not attributable to the earlier receipt.
    if (pc !== intended) return 'PC 사본이 당시 전송 내용과 달라 대조 보류';
    const ledger = async () => {
      if (!stable()) throw Error('CONNECTION_OR_LOCAL_CHANGED');
      const s = await requestGsheetActionJson('getTrades', {}, {...opts,timeoutMs:60000});
      if (!stable() || s?.status !== 'ok' || s.tradeLedgerProtocolVersion !== 2
          || !/^[a-f0-9]{64}$/.test(String(s.ledgerRevision || ''))) throw Error('UNVERIFIED_LEDGER');
      const data = canonical(s.trades, true);
      if (await _tradeV2BrowserSha256(data) !== s.ledgerRevision || !stable()) throw Error('LEDGER_CHANGED');
      return {reviewed:JSON.stringify(compareProjection(data)), revision:s.ledgerRevision};
    };
    const first = await ledger();
    const proof = await requestGsheetFormJson('getPortfolioSyncReceipt', {
      ...record.params, kind, operationId:record.id
    }, opts);
    if (!stable() || proof?.status !== 'ok' || proof.operationId !== record.id || proof.kind !== kind
        || proof.receiptState !== 'PARTIAL') return unavailable;
    const second = await ledger();
    if (!stable() || first.revision !== second.revision || first.reviewed !== second.reviewed) return unavailable;
    if (second.reviewed !== intended) return 'PC 사본과 서버 거래 내용 다름 · 재저장하지 않음';
    if (withProof) {
      const ledgerTypes = new Map();
      for (const row of JSON.parse(pc)) {
        const code = row[requireLocalIds ? 5 : 4];
        if (!ledgerTypes.has(code)) ledgerTypes.set(code,new Set());
        ledgerTypes.get(code).add(String(row[requireLocalIds ? 8 : 7] || '').trim().toUpperCase());
      }
      const storedValueKind = code => {
        // The GAS price-history contract stores total valuation for these
        // internal fund codes, not per-unit price or fund NAV.
        if (['F00001','F00002','F00003'].includes(code)) return 'fund';
        const types = [...ledgerTypes.get(code)];
        const isFund = type => /^(?:펀드|TDF|FUND|MUTUAL[ _-]?FUND)$/.test(type);
        if (types.length && types.every(isFund)) return 'fund';
        if (types.some(isFund) || /^F\d{5}$/.test(code)) return 'unknown';
        return 'unit';
      };
      const codes = [...new Set((Array.isArray(dirty.holdings) ? dirty.holdings : [])
        .map(row => _tradeV2NormalizeCode(row?.code))
        .filter(code => /^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(code) && ledgerTypes.has(code)))].sort();
      return {ok:true, codes, storedValueKind, stable, verifyAfterPrice:async () => {
        const currentLedger = await ledger();
        return stable() && currentLedger.revision === second.revision
          && currentLedger.reviewed === intended;
      }};
    }
    return requireLocalIds
      ? 'PC·서버 거래원장 일치 · 후속 처리 완료는 별도 확인'
      : 'PC·서버 거래 내용 일치(구형 기록: 거래 ID 대조 제외) · 후속 처리 완료는 별도 확인';
  } catch (_) {
    return unavailable;
  }
}

let _partialStoredPricePreviewBusy = false;
async function previewPartialPortfolioStoredPricesReadOnly() {
  if (_partialStoredPricePreviewBusy) return;
  const status = document.getElementById('portfolioPartialStoredPriceStatus');
  if (!status) return;
  const target = String(GSHEET_API_URL || '').trim();
  const generation = typeof getGsheetConnectionGeneration === 'function'
    ? getGsheetConnectionGeneration() : null;
  const stillVisible = () => document.getElementById('portfolioPartialStoredPriceStatus') === status;
  const say = message => { if (stillVisible()) status.textContent = message; };
  const current = () => !!target && generation != null && stillVisible()
    && typeof isGsheetConnectionCurrent === 'function' && isGsheetConnectionCurrent(target, generation);
  _partialStoredPricePreviewBusy = true;
  try {
    say('⏳ 원장 일치 재확인 후 서버 저장값을 읽는 중…');
    if (!current() || typeof _readPortfolioRecoveryReceipts !== 'function') {
      say('⚠️ 연결을 확인할 수 없어 저장값을 표시하지 않았습니다.');
      return;
    }
    const records = Object.values(_readPortfolioRecoveryReceipts()?.[target] || {})
      .filter(r => r?.attempted === true && r.completed !== true);
    const record = records[0];
    if (records.length !== 1 || !record?.id || !['syncTrades','syncTradesV2'].includes(record.action)) {
      say('⚠️ 단일 거래원장 저장 기록을 확인할 수 없어 저장값을 표시하지 않았습니다.');
      return;
    }
    const opts = {targetUrl:target, generation, timeoutMs:20000, retry:0, preserveError:true};
    const receipt = await requestGsheetFormJson('getPortfolioSyncReceipt', {
      ...record.params, kind:record.action, operationId:record.id
    }, opts);
    if (!current() || receipt?.status !== 'ok' || receipt.kind !== record.action
        || receipt.operationId !== record.id || receipt.receiptState !== 'PARTIAL') {
      say('⚠️ 일부 완료 상태를 확인할 수 없어 저장값을 표시하지 않았습니다.');
      return;
    }
    const proof = await _readPartialPortfolioTradeReceiptLedger_(record, target, generation, true);
    if (!current() || proof?.ok !== true || !proof.stable() || !proof.codes.length) {
      say('⚠️ 원장 일치 또는 확인 가능한 보유 종목코드를 다시 확인하지 못했습니다.');
      return;
    }
    const kst = new Date(Date.now()+9*3600000);
    const to = kst.toISOString().slice(0,10);
    const from = new Date(kst.getTime()-6*86400000).toISOString().slice(0,10);
    const codes = proof.codes.slice(0,40);
    const prices = await requestGsheetActionJson('getPriceHistory', {
      from,to,codes:codes.join(',')
    }, {...opts,timeoutMs:30000});
    if (!current() || !proof.stable() || prices?.status !== 'ok' || !prices.prices
        || typeof prices.prices !== 'object' || Array.isArray(prices.prices)) {
      say('⚠️ 서버 저장값의 읽기 결과를 확인하지 못했습니다.');
      return;
    }
    const confirm = await requestGsheetFormJson('getPortfolioSyncReceipt', {
      ...record.params, kind:record.action, operationId:record.id
    }, opts);
    if (!current() || !proof.stable() || confirm?.status !== 'ok' || confirm.kind !== record.action
        || confirm.operationId !== record.id || confirm.receiptState !== 'PARTIAL'
        || !await proof.verifyAfterPrice() || !current() || !proof.stable()) {
      say('⚠️ 조회 중 원장이나 저장 상태가 바뀌어 저장값을 표시하지 않았습니다.');
      return;
    }
    const format = new Intl.NumberFormat('ko-KR',{maximumFractionDigits:8});
    const groups = {unit:[],fund:[]};
    let unclassified = 0;
    for (const code of codes) {
      const kind = proof.storedValueKind(code);
      if (kind !== 'unit' && kind !== 'fund') { unclassified++; continue; }
      if (!Object.hasOwn(prices.prices,code)) continue;
      const rows = prices.prices[code];
      if (!Array.isArray(rows) || !rows.length || rows.length > 7) continue;
      const safe = rows.every(r => typeof r?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
        && r.date >= from && r.date <= to && Number.isFinite(Date.parse(r.date+'T00:00Z'))
        && new Date(r.date+'T00:00Z').toISOString().slice(0,10) === r.date
        && typeof r.price === 'number' && Number.isFinite(r.price) && r.price > 0);
      if (!safe || new Set(rows.map(r=>r.date)).size !== rows.length) continue;
      const last = rows.slice().sort((a,b)=>b.date.localeCompare(a.date))[0];
      groups[kind].push(code + ' · ' + format.format(last.price) + ' · 저장일 ' + last.date);
    }
    if (!current() || !proof.stable()) return;
    const count = groups.unit.length + groups.fund.length;
    const hidden = unclassified ? ' · 분류 미확인 '+unclassified+'건 제외' : '';
    if (!count) {
      say('⚠️ 최근 7일에 표시 가능한 서버 저장값이 없습니다.'+hidden);
      return;
    }
    say('✅ 서버 저장값 '+count+'/'+codes.length+'건'
      +(proof.codes.length>codes.length?' · 최대 40종목 표시':'')+hidden
      +' · 저장된 값 그대로 표시(실시간·환산·평가 재계산 아님) · 저장 차단 유지');
    for (const [key,title] of [['unit','일반 종목 · 저장 단가'],['fund','펀드 · 저장 총 평가액(NAV 아님)']]) {
      if (!groups[key].length) continue;
      const heading = document.createElement('strong');
      heading.textContent = title;
      status.appendChild(heading);
      const list = document.createElement('ul');
      for (const row of groups[key]) {
        const li = document.createElement('li');
        li.textContent = row;
        list.appendChild(li);
      }
      status.appendChild(list);
    }
  } catch (_) {
    say('⚠️ 서버 저장값을 확인하지 못했습니다. 원본·저장 상태는 바꾸지 않았습니다.');
  } finally { _partialStoredPricePreviewBusy = false; }
}

async function diagnosePortfolioReceiptsReadOnly() {
  const status = document.getElementById('portfolioReceiptDiagnosis');
  if (!status) return;
  const target = String(GSHEET_API_URL || '').trim();
  const generation = typeof getGsheetConnectionGeneration === 'function'
    ? getGsheetConnectionGeneration() : 0;
  const dirty = typeof _getPortfolioRemoteDirty === 'function'
    ? _getPortfolioRemoteDirty() : null;
  const records = typeof _readPortfolioRecoveryReceipts === 'function'
    ? (_readPortfolioRecoveryReceipts()?.[target] || {}) : {};
  const pending = Object.values(records).filter(r =>
    r?.attempted === true && (
      r.completed !== true || (dirty && r.scope === dirty.receiptScope)
    ) && ['syncHoldings','syncTrades','syncTradesV2'].includes(r.action)
      && typeof r.id === 'string' && r.id.length > 0 && r.params
  );
  if (!target || !pending.length) {
    status.textContent = dirty
      ? 'PC에 미동기화 자료가 있으나 서버 저장 기록을 확인할 수 없습니다. 자동 삭제·재전송하지 않습니다.'
      : '확인이 필요한 저장 기록이 없습니다.';
    return;
  }
  status.textContent = '서버 저장 결과를 읽기 전용으로 확인 중...';
  const result = [];
  for (const record of pending.slice(0, 5)) {
    if (typeof isGsheetConnectionCurrent === 'function'
        && !isGsheetConnectionCurrent(target, generation)) {
      status.textContent = '연결이 변경되어 조회를 중단했습니다.';
      return;
    }
    try {
      // GAS getPortfolioSyncReceipt is a READ-ONLY receipt inquiry although
      // the authenticated transport uses POST. Do not invoke a sync action.
      const response = await requestGsheetFormJson('getPortfolioSyncReceipt', {
        ...(record.params || {}), kind:record.action, operationId:record.id, includePartialReason:'1'
      }, {targetUrl:target, generation, timeoutMs:15000, retry:0, preserveError:true});
      if (typeof isGsheetConnectionCurrent === 'function'
          && !isGsheetConnectionCurrent(target, generation)) return;
      const identityOk = response?.operationId === record.id
        && response?.kind === record.action;
      const state = response?.status === 'ok' && (identityOk || response.receiptState === 'BUSY')
        ? String(response.receiptState || 'UNAVAILABLE') : 'UNAVAILABLE';
      // Keep internal action/status codes for the GAS protocol, but show
      // plain Korean on the PC screen. FAILED is only a recorded failure:
      // the server ledger may still match and requires separate verification.
      const actionLabel = {
        syncHoldings:'보유자료 저장',
        syncTrades:'거래원장 저장',
        syncTradesV2:'거래원장 저장'
      }[record.action] || '저장 요청';
      const statusLabel = {
        COMPLETE:'완료 확인', NOT_FOUND:'서버 기록 없음',
        FAILED:'실패 기록(자료 대조 필요)', PARTIAL:'일부 완료',
        BUSY:'처리 중', CHANGED:'서버 자료 변경 감지',
        UNKNOWN:'상태 확인 불가', CONFLICT:'저장 기록 충돌',
        UNAVAILABLE:'조회 결과 확인 불가'
      }[state] || '조회 결과 확인 불가';
      const partialDetail = state === 'PARTIAL' && ['syncTrades','syncTradesV2'].includes(record.action)
        ? await _readPartialPortfolioTradeReceiptLedger_(record, target, generation) : '';
      if (typeof isGsheetConnectionCurrent === 'function'
          && !isGsheetConnectionCurrent(target, generation)) {
        status.textContent = '연결이 변경되어 조회를 중단했습니다.';
        return;
      }
      const reasons = {
        LEDGER_WRITE_UNVERIFIED:'서버 원장 저장 검증 대기',
        SNAPSHOT_REBUILD_PENDING:'스냅샷 재계산 대기',
        SNAPSHOT_DATES_DEFERRED:'재계산 보류 날짜 있음',
        COMPLETION_PROOF_MISSING:'재계산 완료 기록 미확인',
        COMPLETION_PROOF_NOT_CURRENT:'현재 저장 요청에 해당하는 완료 기록 미확인',
        COMPLETION_FINGERPRINT_UNVERIFIED:'완료 기록과 현재 원장 일치 미확인',
        FOLLOWUP_CHECK_UNAVAILABLE:'서버 후속 상태 확인 불가'
      };
      const reason = state === 'PARTIAL' && identityOk && Object.hasOwn(reasons,response?.partialReason)
        ? reasons[response.partialReason] : '';
      result.push(actionLabel + ': ' + statusLabel
        + (reason ? ' · ' + reason : '') + (partialDetail ? ' (' + partialDetail + ')' : ''));
    } catch (_) {
      result.push((record.action === 'syncHoldings' ? '보유자료 저장' : '거래원장 저장') + ': 서버 조회 오류');
    }
  }
  // A status-only report: never display receipt IDs, payloads, target URL or tokens.
  status.textContent = result.join(' · ') + ' · 거래·보유 원본 변경 없음';
}

let _pcFailedTradeReceiptRepairBusy=false;
let _pcFailedTradeReceiptRepairStatus='PC·서버 거래원장과 보유자료가 일치할 때만 PC의 실패 기록을 안전하게 정리합니다.';
async function reconcileFailedTradeReceiptFromUI() {
  if(_pcFailedTradeReceiptRepairBusy||typeof _tradeRepairBusy!=='undefined'&&_tradeRepairBusy)return;
  const target=String(GSHEET_API_URL||'').trim();
  const generation=typeof getGsheetConnectionGeneration==='function'
    ?getGsheetConnectionGeneration():null;
  const statusText=text=>{
    _pcFailedTradeReceiptRepairStatus=text;
    const el=document.getElementById('portfolioFailedReceiptRepairStatus');
    if(el)el.textContent=text;
  };
  _pcFailedTradeReceiptRepairBusy=true;
  const button=document.getElementById('btn-reconcile-failed-v2-receipt');
  if(button)button.disabled=true;
  statusText('서버 저장 기록과 PC·서버 전체 거래원장을 두 번 비교 중 · 원본 변경 없음...');
  try{
    const result=await _reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
      targetUrl:target
    });
    if(typeof isGsheetConnectionCurrent==='function'
        &&!isGsheetConnectionCurrent(target,generation)) {
      statusText('연결 변경 감지 · 복구 결과 적용 중단');
      return;
    }
    if(!result.ok) {
      const reasons={
        DIRTY_JOURNAL_FORMAT_UNVERIFIED:'복구사본 형식이 검증되지 않아 원본을 보존했습니다.',
        DIRTY_SNAPSHOT_DIFFERS_FROM_PC_OR_RECEIPT:'복구사본·PC·기존 저장요청의 내용이 달라 원본을 보존했습니다.',
        PENDING_TRADE_DELETE_INTENT:'미확인 거래 삭제 이력이 있어 자동 복구를 중단했습니다.',
        SERVER_TRADES_TIMEOUT:'서버 거래원장 읽기가 제한시간 내 완료되지 않았습니다. 원본을 보존했습니다.',
        SERVER_TRADES_NETWORK_UNVERIFIED:'서버 거래원장 조회 중 네트워크 오류가 발생했습니다. 원본을 보존했습니다.',
        SERVER_TRADES_AUTH_REJECTED:'서버 거래원장 조회 인증이 거부됐습니다. 원본을 보존했습니다.',
        SERVER_TRADES_RESPONSE_UNVERIFIED:'서버 거래원장 응답이 정상 상태가 아닙니다. 원본을 보존했습니다.',
        SERVER_TRADES_SCHEMA_UNVERIFIED:'서버 거래원장 V2 형식·리비전 정보가 확인되지 않았습니다. 원본을 보존했습니다.',
        SERVER_TRADES_CANONICAL_UNVERIFIED:'서버 거래행의 형식 또는 식별자 검증에 실패했습니다. 원본을 보존했습니다.',
        SERVER_TRADES_HASH_MISMATCH:'서버 거래원장 응답과 서버 리비전의 해시가 일치하지 않습니다. 원본을 보존했습니다.',
        SERVER_AND_PC_HOLDINGS_DIFFER:'서버 보유수량·매입원가와 PC 복구사본이 달라 원본을 보존했습니다.',
        SERVER_AND_PC_FUND_SETTINGS_DIFFER:'펀드 설정이 달라 자동 복구를 중단했습니다.',
        SERVER_HOLDINGS_UNVERIFIED:'서버 보유현황을 확인할 수 없어 자동 복구를 중단했습니다.',
        SERVER_FUND_SETTINGS_UNVERIFIED:'서버 펀드 설정을 확인할 수 없어 자동 복구를 중단했습니다.',
        LOCAL_SYNC_BUSY:'다른 저장 작업이 진행 중이므로 안전 복구를 중단했습니다.',
        SERVER_AND_PC_LEDGER_DIFFER:'PC 저장요청과 서버 거래원장 내용이 다릅니다. 원본을 보존하고 복구를 중단했습니다.',
        LOCAL_UNSENT_CHANGE_DIFFERS_FROM_FAILED_RECEIPT:'PC 거래 내용이 이전 실패 요청과 다릅니다. 원본을 보존했습니다.',
        SERVER_RECEIPT_NOT_STABLE_FAILED:'서버의 저장 실패 기록이 조회 중 변경됐습니다.'
      };
      const code=String(result.code||'UNKNOWN').replace(/[^A-Z0-9_]/g,'');
      statusText((reasons[code]||'안전 복구 전 검증이 완료되지 않았습니다.')
        +' ['+code+'] · 서버 금융자료 변경 없음');
      return;
    }
    statusText('서버·PC 거래 '+result.serverCount+
      '건 일치 · 기존 실패 기록 백업 및 PC 완료표시 저장됨 · 가격/원장 복원 확인 중...');
    // The full PC ledger was proven equal to the remote ledger twice.
    // Authoritative reload is safe and must not upload a stale local ledger.
    const restored=typeof loadSettings==='function'
      ?await loadSettings(undefined,{forcePortfolioRestore:true}):false;
    if(!restored){
      statusText('서버·PC 전체 거래 일치, PC의 실패 기록 안전 정리 완료. '
        +'다른 설정 복원 문제가 남았습니다. 삭제·강제 재전송하지 마세요.');
      return;
    }
    if(typeof recomputeRows==='function')recomputeRows();
    if(typeof renderSummary==='function')renderSummary();
    if(typeof renderView==='function')renderView(true);
    statusText('PC의 실패 기록 정리 및 GAS 거래·보유·가격 복원 완료. '
      +'서버 거래원장 변경 없음 · 실제 시세 표시를 확인하세요.');
    if(typeof showToast==='function')
      showToast('PC 거래원장 일치 검증 · 저장 기록 정리 완료','ok',5000);
  }catch(ignore){
    statusText('검증 또는 복원 과정 중 오류 발생 · 서버 데이터는 변경하지 않았습니다. '
      +'PC 로컬 기록을 삭제하지 마세요.');
  }finally{
    _pcFailedTradeReceiptRepairBusy=false;
    const current=document.getElementById('btn-reconcile-failed-v2-receipt');
    if(current)current.disabled=false;
  }
}

async function reviewFailedTradeDeltaFromUI(apply=false) {
  if(typeof _repairFailedTradeV2Delta!=='function')return;
  const panel=document.getElementById('portfolioTradeDelta');
  const result=panel?.querySelector('[role="status"]');
  const save=panel?.querySelector('[data-status-action="portfolio-delta-apply"]');
  const preview=panel?.querySelector('[data-status-action="portfolio-delta-preview"]');
  if(!result||!save||!preview||_tradeRepairBusy||_pcFailedTradeReceiptRepairBusy)return;
  if(apply&&!_tradeRepairPreview)return;
  save.hidden=true;save.style.display='none';preview.disabled=true;
  result.textContent=apply?'승인된 변경을 다시 대조하는 중…':'서버 원장과 PC 변경을 읽기 전용으로 비교하는 중…';
  try {
    const out=await _repairFailedTradeV2Delta(apply);
    if(!out.ok){
      result.textContent=out.submitted
        ?'저장 완료를 확인하지 못했습니다 ['+out.code+']. 다시 누르지 말고 서버 저장 결과를 확인하세요.'
        :'대조 조건을 충족하지 않아 저장하지 않았습니다 ['+out.code+']. PC 원본을 보존했습니다.';
      return;
    }
    if(apply){
      result.textContent='거래원장 '+out.count+'건 서버 재조회 확인 · 신규 '+out.adds
        +'건, 변경 '+out.updates+'건. 보유자료·설정은 직접 저장하지 않았습니다.';
      return;
    }
    result.textContent='미리보기: 신규 '+out.adds+'건 · 변경 '+out.updates+'건 · 삭제 0건. 아직 저장하지 않았습니다.';
    const list=document.createElement('ul');
    for(const x of out.changes){
      const item=document.createElement('li');
      item.textContent=(x.type==='update'?'변경 ':'신규 ')
        +x.date+' · '+x.acct+' · '+x.name+' ('+x.code+') · '+x.side+' · '+x.qty+' × '+x.price
        +(x.changes.length?' · '+x.changes.map(v=>v.key+': '+(v.before===''?'없음':v.before)
          +' → '+(v.after===''?'없음':v.after)).join(' / '):'');
      list.appendChild(item);
    }
    result.appendChild(list);
    save.hidden=false;save.style.removeProperty('display');
  } finally {preview.disabled=false;}
}

function renderGsheetView(area) {
  const currentUrl = GSHEET_API_URL || '';
  const isLinked = !!currentUrl;
  const publicDataKey = window.GAS_API_KEY_STATUS?.publicDataApiKeyConfigured ? 'configured' : '';
  const krxAuthKey = window.GAS_API_KEY_STATUS?.krxAuthKeyConfigured ? 'configured' : '';
  const krxDiag = window.__PF_KRX_SOURCE_CHECK?.url === currentUrl
    ? window.__PF_KRX_SOURCE_CHECK : null;
  const krxProbeDate = typeof getDefaultKrxProbeDate === 'function'
    ? getDefaultKrxProbeDate() : '';
  const accessTokenConfigured = typeof getGsheetAccessToken === 'function' && !!getGsheetAccessToken();
  const serverAuthEnabled = !!window.GAS_API_KEY_STATUS?.requestAuthenticationEnabled;
  const legacyPending = typeof _pendingLegacyJournal === 'function' && !!_pendingLegacyJournal();
  const restored = typeof _gsBootRestored !== 'undefined' && _gsBootRestored === true && !_gsPortfolioRestoreRequired;

  area.innerHTML = `
    <div class="gsheet-settings">
      <h2 class="gsheet-page-title">외부연동</h2>

      <!-- 연동 상태 카드 -->
      <div class="gsheet-card gsheet-connection" data-tone="${restored ? 'success' : isLinked ? 'warning' : 'neutral'}">
        <div class="gsheet-card-heading">
          <div>
            <h3 class="gsheet-card-title">${isLinked ? (restored ? '연동·복원 완료' : 'URL 저장됨 · 전체 복원 미완료') : '연동 안됨'}</h3>
            <div class="gsheet-copy gsheet-url">${isLinked ? currentUrl.slice(0, 60) + (currentUrl.length > 60 ? '…' : '') : '구글 Apps Script 웹앱 URL을 입력하세요'}</div>
          </div>
          ${isLinked ? `<button id="btn-clear-gsheet-url" class="btn-del-sm gsheet-action-danger">해제</button>` : ''}
        </div>
      </div>

      <!-- 자동화 상태 -->
      <div class="gsheet-card">
        <div class="gsheet-card-heading">
          <div>
            <h3 class="gsheet-card-title">⏱️ 자동화 상태</h3>
            <div class="gsheet-copy">19시 통합 마감과 최근 운영 결과를 읽기 전용으로 확인합니다.</div>
          </div>
          <div class="gsheet-actions">
            <span id="automationStatusBadge" class="gsheet-badge">미확인</span>
            <button data-status-action="automation-refresh" class="btn-purple-sm">새로고침</button>
          </div>
        </div>
        <div id="automationStatusBody" class="gsheet-copy gsheet-status">상태 조회 전입니다.</div>
      </div>

      <!-- PC financial restore diagnostic, distinct from GAS automation status. -->
      ${isLinked ? (() => {
        const d = _portfolioLocalReceiptSummary();
        return `<div class="gsheet-card">
          <h3 class="gsheet-card-title">PC 거래·보유 복원 진단 · 읽기 전용</h3>
          <div class="gsheet-copy">자동화 상태와 별개로, 이 기기의 미전송 기록과 서버 저장 요청 결과를 확인합니다.</div>
          <div class="gsheet-copy gsheet-facts">복원 상태: <b>${restored ? '완료' : '미완료'}</b> · ${restored ? '진단' : '저장 확인 오류'}: <b>${d.reason}</b></div>
          <div class="gsheet-copy gsheet-facts">복구사본 보존: <b>${d.pending ? '있음' : '없음'}</b> · 거래원장 전체 <b>${d.trades}</b>건 · 보유자료 <b>${d.holdings}</b>건 · 저장 시도 <b>${d.attempted}</b>건 · 완료 미확인 <b>${d.unconfirmed}</b>건</div>
          <div class="gsheet-copy">${d.needsLegacyReview ? '구버전 기록은 별도 대조가 필요합니다. ' : ''}서버 요청의 완료 여부를 조회하는 버튼입니다. 거래 원장 자체나 평가 재계산은 별도로 확인합니다.</div>
          <button data-status-action="portfolio-receipt-readonly" class="btn-purple-sm">서버 저장 결과 확인 · 읽기 전용</button>
          <div id="portfolioReceiptDiagnosis" role="status" class="gsheet-copy">조회 전입니다.</div>
          ${!restored && d.pending && d.unconfirmed === 1 ? `<div class="gsheet-subsection">
            <div class="gsheet-copy">PC·서버 원장이 일치할 때만 저장값을 표시합니다. 일반 종목 단가와 펀드 총 평가액을 구분하며, 실시간 조회·평가 재계산·저장은 하지 않습니다.</div>
            <button type="button" data-status-action="portfolio-partial-stored-prices" class="btn-purple-sm">서버 저장값 보기 · 읽기 전용</button>
            <div id="portfolioPartialStoredPriceStatus" role="status" class="gsheet-copy">조회 전입니다.</div>
          </div>` : ''}
          <div class="gsheet-subsection">
            <div class="gsheet-copy">PC와 서버의 거래·보유·펀드 설정이 모두 같을 때만 이 PC의 실패 표시를 정리합니다. 서버 원장은 바꾸지 않습니다.</div>
            <button id="btn-reconcile-failed-v2-receipt" data-status-action="portfolio-receipt-reconcile" class="btn-purple-sm">PC·서버 자료 대조 후 안전 복원</button>
            <div id="portfolioFailedReceiptRepairStatus" role="status" class="gsheet-copy">${typeof _escapeHtml==='function'?_escapeHtml(_pcFailedTradeReceiptRepairStatus):'준비됨'}</div>
          </div>
          ${d.pending && d.receiptProtocol && d.unconfirmed === 1
            && typeof _repairFailedTradeV2Delta === 'function' ? `<div id="portfolioTradeDelta" class="gsheet-subsection">
            <h3 class="gsheet-card-title">미동기화 거래 저장 · 별도 확인</h3>
            <div class="gsheet-copy">실패 뒤 추가·수정한 거래가 있다면 미리보기로 차이를 확인하세요. 그다음 저장 버튼을 눌러야 서버에 반영됩니다.</div>
            <button type="button" data-status-action="portfolio-delta-preview" class="btn-purple-sm">거래 변경 미리보기 · 읽기 전용</button>
            <button type="button" data-status-action="portfolio-delta-apply" class="btn-purple-sm gsheet-action-primary" style="display:none" hidden>확인한 거래 변경만 저장</button>
            <div role="status" class="gsheet-copy">미리보기 전입니다.</div>
          </div>` : ''}
        </div>`;
      })() : ''}

      <!-- Recovery tools are not routine toolbar commands. Opening this panel alone does not fetch NAV. -->
      ${isLinked ? `<div class="gsheet-card">
        <h3 class="gsheet-card-title">펀드 NAV 복구</h3>
        <div class="gsheet-copy">자동 갱신이 기본입니다. 공식 NAV 수동 입력·엑셀 업로드, 과거 평가 누락이나 좌수 오류를 정정할 때만 사용합니다.</div>
        <button id="btn-open-fund-nav-recovery" type="button" class="btn-purple-sm">펀드 NAV 복구</button>
      </div>` : ''}

      <!-- Minimal lookup performance collector, disabled until consent. -->
      ${window.PortfolioPerfTelemetry?.renderSettingsHtml?.() || ''}

      <!-- URL 입력 -->
      <div class="gsheet-card">
        <h3 class="gsheet-card-title">Apps Script 웹앱 URL</h3>
        <div class="gsheet-actions">
          <input id="gsheetUrlInput" type="text"
            value="${currentUrl.replace(/"/g,'&quot;')}"
            placeholder="https://script.google.com/macros/s/..."
            class="gsheet-field"
          />
          <button id="btn-save-gsheet-url" class="btn-purple-sm gsheet-action-primary">저장 · 연결 테스트</button>
        </div>
        <div id="gsheetTestResult" class="gsheet-copy">${(()=>{try{const s=localStorage.getItem('pf_gsheet_test_result');if(s){const p=JSON.parse(s);return `<span style="color:${p.color||'var(--muted)'}">${p.msg||''}</span>`;}}catch(e){}return '';})()}</div>
      </div>

      <!-- GAS 요청 접근 토큰 -->
      <div class="gsheet-card">
        <div class="gsheet-card-heading">
          <div>
            <h3 class="gsheet-card-title">🛡️ GAS 요청 접근 토큰</h3>
            <div class="gsheet-copy">GAS의 Script Properties에 설정한 access_token과 같은 값을 이 브라우저에 저장합니다.</div>
          </div>
          <span class="gsheet-badge" style="color:${accessTokenConfigured ? 'var(--green-lt)' : 'var(--amber)'}">${serverAuthEnabled ? (accessTokenConfigured ? '서버 인증 켜짐 · 브라우저 토큰 있음' : '서버 인증 켜짐 · 토큰 필요') : (accessTokenConfigured ? '브라우저 토큰 있음' : '선택 설정')}</span>
        </div>
        <div class="gsheet-actions">
          <input id="gsheetAccessTokenInput" type="password" value="" autocomplete="off" placeholder="24자 이상의 GAS access_token"
            class="gsheet-field"/>
          <button id="btn-save-gsheet-access-token" class="btn-purple-sm gsheet-action-primary">저장 · 검증</button>
          ${accessTokenConfigured ? '<button id="btn-clear-gsheet-access-token" class="btn-del-sm gsheet-action-danger">브라우저 토큰 삭제</button>' : ''}
        </div>
        <div id="gsheetAccessTokenStatus" class="gsheet-copy">${serverAuthEnabled ? 'GAS 요청 인증이 활성화되어 있습니다.' : 'GAS에서 access_token을 설정하기 전에는 기존 호환 모드입니다.'} 토큰 원문은 화면에 다시 표시하지 않습니다.</div>
      </div>


      ${legacyPending ? `<div class="gsheet-card" data-tone="warning">
        <h3 class="gsheet-card-title">미확인 모바일 거래·보유 기록</h3>
        <p class="gsheet-copy">이전 버전에서 저장 완료가 확인되지 않은 로컬 자료입니다. 자동 재전송·삭제하지 않습니다. 반드시 백업 후 서버와 읽기 전용 대조하세요.</p>
        <div class="gsheet-actions">
          <button id="btn-export-legacy-journal" class="btn-purple-sm">원본 기록 백업</button>
          <button id="btn-diagnose-legacy-journal" class="btn-purple-sm">서버 원장 대조</button>
          <button id="btn-archive-legacy-journal" class="btn-ghost-sm">완전 일치 시 보류 해제</button>
        </div><p id="legacyJournalStatus" role="status" class="gsheet-copy gsheet-status" style="color:var(--amber);white-space:pre-line">${typeof _legacyReviewStatus === 'string' && typeof _escapeHtml === 'function' ? _escapeHtml(_legacyReviewStatus) : ''}</p>
      </div>` : ''}

      <!-- 공공데이터포털 API 키 입력 -->
      <div class="gsheet-card">
        <div class="gsheet-card-heading">
          <div>
            <h3 class="gsheet-card-title">🧾 공공데이터포털 API 인증키</h3>
            <div class="gsheet-copy">KRX상장종목정보(종목코드)와 주식배당정보 조회에 사용됩니다.</div>
          </div>
          <span id="publicDataConfiguredBadge" class="gsheet-badge" style="color:${publicDataKey ? 'var(--green-lt)' : 'var(--amber)'}">${publicDataKey ? '키 저장됨 (GAS)' : '키 미설정 (GAS)'}</span>
        </div>
        <div class="gsheet-actions">
          <input id="publicDataKeyInput" type="password" value="" placeholder="공공데이터포털 Encoding 인증키"
            class="gsheet-field"
          />
          <button id="btn-save-public-data-key" class="btn-purple-sm gsheet-action-primary">키 저장·교체</button>
           ${publicDataKey ? '<button id="btn-clear-public-data-key" class="btn-del-sm gsheet-action-danger">GAS 키 삭제</button>' : ''}
        </div>
        <div id="publicDataKeyStatus" class="gsheet-copy">${publicDataKey ? '키 저장됨 · 배당·종목 조회 성공 여부는 별도입니다.' : '키 미설정 · 공식 종목명·배당 자동조회가 제한될 수 있습니다.'} 빈 입력으로는 삭제되지 않습니다.</div>
      </div>

      <!-- KRX AUTH_KEY 입력 -->
      <div class="gsheet-card">
        <div class="gsheet-card-heading">
          <div>
            <h3 class="gsheet-card-title">🔑 KRX Open API AUTH_KEY</h3>
            <div class="gsheet-copy">GAS Script Properties에 저장되며 공식 종가·지수·시장 자료 조회에 사용됩니다. GitHub Actions 키와 별도입니다.</div>
          </div>
          <span id="krxConfiguredBadge" class="gsheet-badge" style="color:${krxAuthKey ? 'var(--green-lt)' : 'var(--amber)'}">${krxAuthKey ? '키 저장됨 (GAS)' : '키 미설정 (GAS)'}</span>
        </div>
        <div class="gsheet-actions">
          <input id="krxAuthKeyInput" type="password" value="" placeholder="KRX Open API AUTH_KEY"
            class="gsheet-field"
          />
          <button id="btn-save-krx-auth-key" class="btn-purple-sm gsheet-action-primary">키 저장·교체</button>
           ${krxAuthKey ? '<button id="btn-clear-krx-auth-key" class="btn-del-sm gsheet-action-danger">GAS 키 삭제</button>' : ''}
        </div>
        <div id="krxAuthKeyStatus" class="gsheet-copy">${krxAuthKey ? '키 저장됨 · 아래에서 공식 조회를 확인할 수 있습니다.' : 'GAS 키 미설정 · 공식 KRX API 조회가 제한될 수 있습니다.'} 빈 입력으로는 삭제되지 않습니다.</div>
         <div class="gsheet-actions">
           <input id="krxProbeDate" type="date" value="${krxProbeDate}" aria-label="KRX 공식 조회 검증 거래일"
             class="gsheet-field"/>
           <button id="btn-diagnose-krx" class="btn-purple-sm">GAS KRX 실제 조회</button>
         </div>
         <div id="krxSourceStatus" role="status" class="gsheet-copy">${krxDiag ? (krxDiag.verified ? '실제 조회 성공' : '실제 조회 미확인') + ' · 마지막 확인 ' + krxDiag.checkedAt + ' KST · 거래일 ' + krxDiag.sourceDate : '실제 조회: 미확인 · 마지막 확인: 없음 · 원천: GAS → KRX 공식 API'}</div>
         <div class="gsheet-copy">휴장일·미게시 거래일은 조회되지 않을 수 있습니다. GitHub Secrets와 분리 관리하며 <a href="https://github.com/cyyoung111-dev/portfolio/actions/workflows/optional-krx-gas-smoke.yml" target="_blank" rel="noopener noreferrer">GitHub KRX 독립 테스트</a>는 별도로 확인합니다.</div>
      </div>

      <div class="gsheet-card">
        <h3 class="gsheet-card-title">NH PLUG 국내·미국 현재가·종가</h3>
        <div id="nhConfigStatus" class="gsheet-copy">${window.GAS_API_KEY_STATUS?.nh?.enabled ? 'NH GAS 설정됨 · 실제 현재가·종가 표본은 연결상태 확인 필요' : 'NH GAS 운영 설정 미확인 · 연결상태 확인 필요'}</div>
        <div class="gsheet-actions">
          <input id="nhAppKeyInput" class="gsheet-field" type="password" autocomplete="new-password" placeholder="NH App Key" />
          <input id="nhAppSecretInput" class="gsheet-field" type="password" autocomplete="new-password" placeholder="NH App Secret" />
          <button id="btn-diagnose-nh" class="btn-purple-sm">NH PLUG 연결상태 확인</button>
          <button id="btn-save-nh-config" class="btn-purple-sm gsheet-action-primary">NH 연결 및 전환</button>
        </div>
      </div>
      <!-- 안내 -->
      <div class="gsheet-card">
        <h3 class="gsheet-card-title">📋 연동 방법</h3>
        <div class="gsheet-copy gsheet-steps">
          <div><span style="color:var(--c-purple-45);font-weight:700">①</span> Google Drive에서 새 스프레드시트 생성</div>
          <div><span style="color:var(--c-purple-45);font-weight:700">②</span> 확장 프로그램 → Apps Script 열기</div>
          <div><span style="color:var(--c-purple-45);font-weight:700">③</span> <code class="gsheet-inline-code">apps_script.gs</code> 코드를 붙여넣기 후 저장</div>
          <div><span style="color:var(--c-purple-45);font-weight:700">④</span> 배포 → 새 배포 → 웹앱 선택 → 액세스: <b style="color:var(--text)">모든 사용자</b></div>
          <div><span style="color:var(--c-purple-45);font-weight:700">⑤</span> 생성된 웹앱 URL을 위 입력창에 붙여넣고 <b style="color:var(--text)">저장 · 연결 테스트</b></div>
        </div>
      </div>

    </div>`;
  if (isLinked) Promise.resolve().then(() => loadAutomationStatusFromGsheet());
}

// ════════════════════════════════════════════════════════════════
//  renderStocksView — 기초정보 탭 (계좌·종목·섹터 관리)
// ════════════════════════════════════════════════════════════════
function renderStocksView(area) {
  area.innerHTML = `
    <div style="padding:12px 0 8px;display:flex;flex-direction:column;gap:20px">

      ${renderTabSyncPanel('stocks')}

      <!-- ── 계좌 관리 ── -->
      <div style="background:var(--s2);border:1px solid var(--border);border-radius:12px;padding:14px 16px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <div style="font-size:var(--type-body);font-weight:650;color:var(--text)">🏦 계좌 관리</div>
          <div style="display:flex;gap:6px;align-items:center">
            <button id="btn-acct-add" class="btn-purple-sm">➕ 계좌 추가</button>
          </div>
        </div>
        <div id="acctMgmtMsg" style="font-size:.70rem;min-height:1.2em;margin-bottom:4px"></div>
        <!-- 계좌 추가 폼 -->
        <div id="acctMgmtNewWrap" style="display:none;background:rgba(251,191,36,.06);border:1px solid rgba(251,191,36,.3);border-radius:8px;padding:12px;margin-bottom:10px">
          <div style="font-size:.68rem;color:var(--amber);font-weight:700;margin-bottom:8px">➕ 새 계좌 추가</div>
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px">
            <input id="acctMgmtNewInput" type="text" placeholder="계좌명 입력"
              style="flex:1;background:var(--s1);border:1px solid rgba(251,191,36,.4);border-radius:var(--ui-command-radius,var(--radius-control));padding:6px 10px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))" />
          </div>
          <!-- ★ [계좌별 taxType] 신규 계좌 구분 선택 -->
          <div style="font-size:.65rem;color:var(--muted);margin-bottom:5px">구분 (세금/계좌 유형)</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px" id="acctNewTaxGroup">
            ${['일반','ISA','IRP','연금'].map(tx =>
              `<button type="button" data-acct-new-tax="${tx}"
                class="btn-toggle-purple-sm">${tx}</button>`
            ).join('')}
          </div>
          <input type="hidden" id="acctMgmtNewTaxType" value=""/>
          <div style="font-size:.65rem;color:var(--muted);margin-bottom:5px">증권사</div>
          <select id="acctMgmtNewBrokerCode" class="account-broker-select">
            ${BROKER_CODES.map(code => `<option value="${code}"${code === 'UNCLASSIFIED' ? ' selected' : ''}>${_escapeHtml(BROKER_LABELS[code])}</option>`).join('')}
          </select>
          <div style="font-size:.65rem;color:var(--muted);margin-bottom:6px">색상 선택</div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
            <div id="acctNewColorPreview" style="width:18px;height:18px;border-radius:50%;flex-shrink:0;border:2px solid var(--border)"></div>
            <div id="acctNewColorDots" class="flex-wrap-gap4"></div>
          </div>
          <input type="hidden" id="acctMgmtNewColor" />
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button id="btn-acct-confirm" class="btn-purple-sm">✅ 추가</button>
            <button id="btn-acct-cancel" class="btn-cancel-sm">✕ 취소</button>
          </div>
        </div>
        <div id="acctMgmtList"></div>
      </div>

      <!-- ── 종목 관리 ── -->
      <div style="background:var(--s2);border:1px solid var(--border);border-radius:12px;padding:14px 16px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <div style="font-size:var(--type-body);font-weight:650;color:var(--text)">📋 종목 관리</div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <button id="btn-sm-add" class="btn-purple-sm">➕ 종목 추가</button>
            <label class="btn-ghost-sm" style="cursor:pointer">
              📂 xlsx/csv 업로드
              <input id="smCsvFileInput" type="file" accept=".xlsx,.csv" style="display:none"/>
            </label>
            <button id="btn-sm-template" class="btn-ghost-sm">⬇️ 양식</button>
          </div>
        </div>
        <div id="smMgmtMsg" style="font-size:.70rem;min-height:1.2em;margin-bottom:4px"></div>
        <!-- 종목 추가 폼 -->
        <div id="smMgmtNewWrap" style="display:none;background:var(--c-purple-06);border:1px solid var(--c-purple-30);border-radius:8px;padding:12px;margin-bottom:10px">
          <div style="font-size:.68rem;color:var(--c-purple-45);font-weight:700;margin-bottom:8px">➕ 새 종목 추가</div>
          <div style="display:grid;grid-template-columns:1fr 100px;gap:6px;margin-bottom:8px">
            <input id="smMgmtNewName" type="text" placeholder="종목명"
              style="background:var(--s1);border:1px solid var(--c-purple-30);border-radius:var(--ui-command-radius,var(--radius-control));padding:6px 10px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))" />
            <input id="smMgmtNewCode" type="text" placeholder="종목코드" maxlength="6"
              style="background:var(--s1);border:1px solid var(--c-purple-30);border-radius:var(--ui-command-radius,var(--radius-control));padding:6px 10px;color:var(--text);font-size:var(--ui-field-font,var(--type-body));text-align:center" />
          </div>
          <div style="font-size:.65rem;color:var(--muted);font-weight:700;margin-bottom:4px">유형 <span style="font-weight:400">(자산 종류)</span></div>
          <div id="smTypeGroup" class="flex-wrap-gap3" style="margin-bottom:10px"></div>
          <input type="hidden" id="smMgmtNewType" value="주식"/>
          <div style="font-size:.65rem;color:var(--muted);font-weight:700;margin-bottom:4px">섹터</div>
          <div id="smSecGroup" class="flex-wrap-gap3" style="margin-bottom:10px"></div>
          <input type="hidden" id="smMgmtNewSec" value="기타"/>
          <div style="font-size:.65rem;color:var(--muted);font-weight:700;margin-bottom:4px">통화 <span style="font-weight:400">(해외주식은 해당 통화 선택)</span></div>
          <div id="smCurGroup" class="flex-wrap-gap3" style="margin-bottom:10px"></div>
          <input type="hidden" id="smMgmtNewCur" value="KRW"/>
          <div style="font-size:.65rem;color:var(--muted);font-weight:700;margin-bottom:4px">시장 구분 <span style="font-weight:400">(세금 계산 기준)</span></div>
          <div id="smMarketGroup" class="flex-wrap-gap3" style="margin-bottom:10px"></div>
          <input type="hidden" id="smMgmtNewMarket" value=""/>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button id="btn-sm-confirm" class="btn-purple-sm">✅ 추가</button>
            <button id="btn-sm-cancel" class="btn-cancel-sm">✕ 취소</button>
          </div>
        </div>
        <div id="stockMgmtSort"></div>
        <div id="stockMgmtBody" style="max-height:420px;overflow-y:auto"></div>
      </div>

      <!-- ── 섹터 관리 ── -->
      <div style="background:var(--s2);border:1px solid var(--border);border-radius:12px;padding:14px 16px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <div style="font-size:var(--type-body);font-weight:650;color:var(--text)">📂 섹터 관리</div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <button id="btn-sec-add" class="btn-purple-sm">➕ 섹터 추가</button>
            <label class="btn-ghost-sm" style="cursor:pointer">
              📂 xlsx/csv 업로드
              <input id="secCsvFileInput" type="file" accept=".xlsx,.csv" style="display:none"/>
            </label>
            <button id="btn-sec-template" class="btn-ghost-sm">⬇️ 양식</button>
          </div>
        </div>
        <div id="secMgmtMsg" style="font-size:.70rem;min-height:1.2em;margin-bottom:4px"></div>
        <!-- 섹터 추가 폼 -->
        <div id="secMgmtNewWrap" style="display:none;background:var(--c-purple-06);border:1px solid var(--c-purple-30);border-radius:8px;padding:12px;margin-bottom:10px">
          <div style="font-size:.68rem;color:var(--c-purple-45);font-weight:700;margin-bottom:8px">➕ 새 섹터 추가</div>
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px">
            <input id="secMgmtNewName" type="text" placeholder="섹터명 입력"
              style="flex:1;background:var(--s1);border:1px solid var(--c-purple-30);border-radius:var(--ui-command-radius,var(--radius-control));padding:6px 10px;color:var(--text);font-size:var(--ui-field-font,var(--type-body))" />
          </div>
          <div style="font-size:.65rem;color:var(--muted);margin-bottom:6px">색상 선택</div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
            <div id="secNewColorPreview" style="width:18px;height:18px;border-radius:50%;flex-shrink:0;border:2px solid var(--border)"></div>
            <div id="secNewColorDots" class="flex-wrap-gap4"></div>
          </div>
          <input type="hidden" id="secMgmtNewColor" />
          <div style="display:flex;gap:6px">
            <button id="btn-sec-confirm" class="btn-purple-sm">✅ 추가</button>
            <button id="btn-sec-cancel" class="btn-cancel-sm">✕ 취소</button>
          </div>
        </div>
        <div id="sectorMgmtBody"></div>
      </div>

    </div>`;

  // 각 관리 UI 초기화
  buildAcctMgmt();
  buildStockMgmt();
  buildSectorMgmt();

  // Empty stock management is not proof that the remote master has no rows.
  // Retry only a read-only getCodeList; never sync a zero-stock local state.
  if (!EDITABLE_PRICES.length && GSHEET_API_URL
      && typeof recoverMissingStockMasterReadOnly === 'function') {
    const msg = $el('smMgmtMsg');
    if (msg) msg.textContent = '서버 종목코드 읽기 전용 복원 확인 중...';
    // Opening this view during the initial remote bootstrap must not create
    // a second, competing code-list restore or leave a stale "temporary"
    // warning after the full Settings restore later succeeds.
    const pendingBootstrap = typeof _gsBootPromise !== 'undefined' ? _gsBootPromise : null;
    void (async () => {
      if (pendingBootstrap) {
        try { await pendingBootstrap; } catch (_) {}
      }
      if (!$el('stockMgmtBody') || !$el('sectorMgmtBody')) return null;
      if (EDITABLE_PRICES.length > 0) {
        buildStockMgmt();
        buildSectorMgmt();
        const currentMsg = $el('smMgmtMsg');
        if (currentMsg && _gsBootRestored && !_gsPortfolioRestoreRequired) {
          currentMsg.textContent = '전체 설정 복원 완료 · 종목코드 ' + EDITABLE_PRICES.length + '개 확인';
          currentMsg.style.color = 'var(--green-lt)';
        }
        return null;
      }
      return recoverMissingStockMasterReadOnly();
    })().then(count => {
      // The user may have left this view while the asynchronous fetch ran.
      if (count === null || !$el('stockMgmtBody') || !$el('sectorMgmtBody')) return;
      const currentMsg = $el('smMgmtMsg');
      if (count > 0 && EDITABLE_PRICES.length > 0) {
        // Sector, asset-type and currency derived rows were calculated from
        // the empty initial master. Invalidate those calculations too.
        try {
          if (typeof _mgmtRefresh === 'function') _mgmtRefresh();
          else if (typeof recomputeRows === 'function') recomputeRows();
        } catch (error) {
          console.warn('[stock master read-only recovery] derived rows refresh failed:', error);
        }
        buildStockMgmt();
        buildSectorMgmt();
        if (currentMsg) {
          const fullRestoreDone = typeof _gsBootRestored !== 'undefined'
            && _gsBootRestored && !_gsPortfolioRestoreRequired;
          currentMsg.textContent = fullRestoreDone
            ? '서버 종목코드 ' + count + '개 복원 완료 · 거래/보유 원장은 변경하지 않았습니다.'
            : '서버 종목코드 ' + count + '개 읽기 전용 복원 · 전체 설정 복원 미완료'
                + (typeof getGsheetSettingsLoadFailure === 'function' && getGsheetSettingsLoadFailure()
                    ? ' (' + getGsheetSettingsLoadFailure() + ')' : '')
                + ' · 종목 목록 자체의 오류가 아닙니다 · 전체 설정 복원 미완료: 변경·저장하지 말고 연결 상태를 확인하세요.';
          currentMsg.style.color = fullRestoreDone ? 'var(--green-lt)' : 'var(--amber)';
        }
      } else if (currentMsg) {
        currentMsg.textContent = _gsPortfolioRestoreRequired
          ? '전체 거래·보유 복원이 미완료되어 기초정보 적용을 보류했습니다.'
          : '서버 종목코드 조회가 실패했습니다. 저장·초기화하지 말고 연결 상태를 확인하세요.';
      }
    }).catch(() => {
      const currentMsg = $el('smMgmtMsg');
      if (currentMsg) currentMsg.textContent = '서버 기초정보 조회 실패 · 원본 데이터 변경 없음';
    });
  }
}
