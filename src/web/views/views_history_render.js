// ════════════════════════════════════════════════════════════════
//  views_history_render.js — 히스토리 뷰 초기 렌더/이벤트 결선
// ════════════════════════════════════════════════════════════════
function renderHistoryView(area) {
  const managed=typeof _operatingManaged734_==='function'&&_operatingManaged734_();
  area.innerHTML = `
    <div class="hist-view">
      <div class="hist-view-header">
        <div class="hist-view-title"><svg class="ui-label-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 19V5M3 19h18"/><path d="m6 15 5-5 4 3 5-7"/></svg>손익 그래프</div>
        <div class="hist-controls">
          <div class="hist-mode-controls">
            <button id="histModeDay" type="button" aria-pressed="false">일별</button>
            <button id="histModeWeek" type="button" aria-pressed="false">주간</button>
            <button id="histModeMonth" type="button" aria-pressed="false">월간</button>
          </div>
          <input id="histStartMonth" type="month" title="직접 지정할 시작 연월 (선택)"
            class="hist-month-input" aria-label="시작 연월" />
          <select id="histRangeSelect"
            class="hist-range-select">
            <option value="90">3개월</option>
            <option value="180">6개월</option>
            <option value="365" selected>1년</option>
            <option value="730">2년</option>
            <option value="0">전체</option>
            <option value="custom">시작월 지정</option>
          </select>
          <details class="hist-filter-details">
            <summary>비교지수 선택 · <span id="histBenchmarkCount">${_getHistBenchmarks().length}개</span></summary>
          <div id="histBenchmarkMulti" class="hist-benchmark-options" title="비교지수(복수선택) · 선택 기간 수익률과 MDD 표시">
            ${HIST_BENCHMARK_TYPES.map(code => `<button type="button" class="hist-bench-btn" data-history-action="benchmark" data-bench="${code}">${_escapeHtml(formatBenchmarkLabel(code))}</button>`).join('')}
            <button type="button" id="histBenchClear" class="hist-bench-btn hist-bench-btn-clear" data-history-action="benchmark" data-bench="CLEAR">해제</button>
          </div>
          </details>
          <button type="button" id="btn-history-query" class="btn-ghost-sm hist-query-btn" data-history-action="query" aria-label="손익 그래프 조회">
            <svg class="hist-query-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 10-2.34 5.66"/><path d="M20 4v7h-7"/></svg>
            <span>조회</span>
          </button>
          ${managed?'':`<details class="hist-filter-details hist-admin-details"><summary>고급 관리</summary>
            <button type="button" id="btn-history-full-repair" class="btn-ghost-sm" data-history-action="full-repair" title="연결된 GAS의 가격이력으로 구글시트 스냅샷 시트를 다시 작성합니다. 로컬 데이터만 변경하는 기능이 아닙니다.">기존 Snapshot 유지보수</button>
          </details>`}
        </div>
      </div>
      <p class="hist-context-note">비교지수는 선택 기간 변화율과 MDD(고점 대비 최대 하락률)를 함께 표시합니다.</p>
      <div id="histStatusMsg" class="hist-status" aria-live="polite"></div>
      <div id="histFullRepairStatus" aria-live="polite"></div>
      <div id="histCoveragePanel"></div>
      <details class="hist-detail-panel"><summary>특정일 손익 조회</summary><div class="hist-detail-panel-body">
        <label for="histDetailDate" class="hist-detail-label">특정일 손익</label>
        <input id="histDetailDate" type="date" title="조회할 원자료 평가 날짜"
          class="hist-detail-date-input" aria-label="특정일 평가 날짜" />
        <span class="hist-detail-help">${managed?'운영 저장 요약과 잠정 평가를 구분합니다.':'상단 기준일과 무관하게 거래·가격·NAV·환율 원자료로 평가합니다.'}</span>
      </div></details>
      <div id="histDateDetail"></div>
      <div id="histChartWrap" style="width:100%;overflow-x:auto"></div>
      <div id="histTableWrap" style="margin-top:18px"></div>
    </div>`;
  _initHistState();
  _applyHistModeUI(_getHistMode());
  _renderHistBenchmarkButtons();
  // With the default 1-year preset, the manual month must stay blank.
  // A previous successful custom view is restored independently below.
  if (!_restoreSuccessfulHistoryView()) _setHistoryStatus($el('histStatusMsg'), 'query_ready');
  $el('histChartWrap')?.addEventListener('change', _historyAttributionToggle);
  $el('histChartWrap')?.addEventListener('change', _historyAttributionDateChanged);
  $el('histRangeSelect')?.addEventListener('change', _onHistoryRangeChange);
  $el('histStartMonth')?.addEventListener('change', _onHistoryStartMonthChange);
  $el('histDetailDate')?.addEventListener('change', async () => {
    __histState.detailDate = String($el('histDetailDate')?.value || '');
    _renderHistoryDateDetail(__histState.snapshots || []);
    await _loadHistoryDateItems(__histState.detailDate);
  });
  $el('histCoveragePanel')?.addEventListener('click', e => {
    if (e.target?.closest?.('[data-history-action="repair-gaps"]')) repairHistorySnapshotGaps();
  });
}
