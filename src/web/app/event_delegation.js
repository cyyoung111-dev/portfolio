// ════════════════════════════════════════════════════════════════
//  app_event_delegation.js — 전역 이벤트 위임 모듈
//  의존: mgmt_*, settings_sync.js
// ════════════════════════════════════════════════════════════════

function _toggleToolbarUtilities() {
  const button = $el('btn-toolbar-more');
  if (!button) return;
  const expanded = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(expanded));
  button.textContent = expanded ? '관리 도구 접기' : '관리 도구 더보기';
}

function _toggleAssetSummary() {
  const button = $el('btn-asset-summary-more');
  if (!button) return;
  const expanded = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(expanded));
  button.textContent = expanded ? '주담대·부동산 접기' : '주담대·부동산 펼치기';
}

function registerGlobalEventDelegation() {
  const clickHandlers = {
    // action bar / fixed tab
    quickFetchBtn:          () => typeof quickFetchByDate === 'function' && quickFetchByDate(),
    quickPriceBtn:          () => typeof refreshCurrentPricesOnly === 'function' && refreshCurrentPricesOnly(),
    'btn-toolbar-more':     _toggleToolbarUtilities,
    'btn-asset-summary-more': _toggleAssetSummary,
    'btn-export-data':      () => typeof exportData === 'function' && exportData(),
    'btn-trigger-import':   () => { const input = $el('importFileInput'); if (input) input.click(); },
    'btn-open-reset-dialog':() => typeof openResetDialog === 'function' && openResetDialog(),
    'fixed-btn-stocks':     () => typeof switchView === 'function' && switchView('stocks'),
    'fixed-btn-gsheet':     () => typeof switchView === 'function' && switchView('gsheet'),
    'btn-open-tab-settings':() => typeof openTabSettings === 'function' && openTabSettings(),

    // settings modal
    'btn-close-tab-settings-top':    () => typeof closeTabSettings === 'function' && closeTabSettings(),
    'btn-close-tab-settings-footer': () => typeof closeTabSettings === 'function' && closeTabSettings(),
    // ★ [버그수정] 기본값 버튼이 아예 연결돼 있지 않아 눌러도 반응 없었음
    settingsTabBtn_tab:              () => typeof switchSettingsTab === 'function' && switchSettingsTab('tab'),
    settingsTabBtn_theme:            () => typeof switchSettingsTab === 'function' && switchSettingsTab('theme'),
    settingsTabBtn_font:             () => typeof switchSettingsTab === 'function' && switchSettingsTab('font'),
    settingsResetBtn:                () => typeof resetTabOrder === 'function' && resetTabOrder(),

    // editors
    'btn-close-realestate-editor-top':    () => typeof closeRealEstateEditor === 'function' && closeRealEstateEditor(),
    'btn-close-realestate-editor-footer': () => typeof closeRealEstateEditor === 'function' && closeRealEstateEditor(),
    'btn-apply-realestate':               () => typeof applyRealEstate === 'function' && applyRealEstate(),
    'btn-close-price-editor-top':         () => typeof closeEditor === 'function' && closeEditor(),
    'btn-close-price-editor-footer':      () => typeof closeEditor === 'function' && closeEditor(),
    'btn-close-loan-editor-top':          () => typeof closeLoanEditor === 'function' && closeLoanEditor(),
    'btn-close-loan-editor-footer':       () => typeof closeLoanEditor === 'function' && closeLoanEditor(),
    'btn-apply-loan':                     () => typeof applyLoan === 'function' && applyLoan(),

    // history / gsheet
    'btn-open-fund-nav-recovery': () => typeof openFundUnitsEditor === 'function' && openFundUnitsEditor(),
    histModeDay:           () => typeof _setHistMode === 'function' && _setHistMode('day'),
    histModeWeek:          () => typeof _setHistMode === 'function' && _setHistMode('week'),
    histModeMonth:         () => typeof _setHistMode === 'function' && _setHistMode('month'),
    'btn-clear-gsheet-url':() => typeof clearGsheetUrl === 'function' && clearGsheetUrl(),
    'btn-save-gsheet-url': () => typeof saveGsheetUrlFromUI === 'function' && saveGsheetUrlFromUI(),
    'btn-save-public-data-key': () => typeof savePublicDataApiKeyFromUI === 'function' && savePublicDataApiKeyFromUI(),
    'btn-clear-public-data-key': () => typeof clearPublicDataApiKeyFromUI === 'function' && clearPublicDataApiKeyFromUI(),
    'btn-save-krx-auth-key': () => typeof saveKrxAuthKeyFromUI === 'function' && saveKrxAuthKeyFromUI(),
    'btn-clear-krx-auth-key': () => typeof clearKrxAuthKeyFromUI === 'function' && clearKrxAuthKeyFromUI(),
    'btn-diagnose-krx': () => typeof diagnoseKrxSourceFromUI === 'function' && diagnoseKrxSourceFromUI(),
    'btn-diagnose-nh': () => typeof diagnoseNhFromUI === 'function' && diagnoseNhFromUI(),
    'btn-save-nh-config': () => typeof saveNhConfigFromUI === 'function' && saveNhConfigFromUI(),
    'btn-save-gsheet-access-token': () => typeof saveGsheetAccessTokenFromUI === 'function' && saveGsheetAccessTokenFromUI(),
    'btn-clear-gsheet-access-token': () => typeof clearGsheetAccessTokenFromUI === 'function' && clearGsheetAccessTokenFromUI(),
    'btn-export-legacy-journal': () => typeof exportLegacyJournalBackup === 'function' && exportLegacyJournalBackup(),
    'btn-diagnose-legacy-journal': () => typeof diagnoseLegacyJournal === 'function' && diagnoseLegacyJournal(),
    'btn-archive-legacy-journal': () => typeof archiveMatchedLegacyJournal === 'function' && archiveMatchedLegacyJournal(),

    // management
    'btn-acct-add':        () => typeof acctMgmtAddNew === 'function' && acctMgmtAddNew(),
    'btn-acct-confirm':    () => typeof acctMgmtConfirm === 'function' && acctMgmtConfirm(),
    'btn-acct-cancel':     () => typeof acctMgmtCancel === 'function' && acctMgmtCancel(),
    'btn-sm-add':          () => typeof smMgmtAddNew === 'function' && smMgmtAddNew(),
    'btn-sm-confirm':      () => typeof smMgmtConfirm === 'function' && smMgmtConfirm(),
    'btn-sm-cancel':       () => typeof smMgmtCancel === 'function' && smMgmtCancel(),
    'btn-sm-template':     () => typeof smCsvDownloadTemplate === 'function' && smCsvDownloadTemplate(),
    'btn-sec-add':         () => typeof secMgmtAddNew === 'function' && secMgmtAddNew(),
    'btn-sec-confirm':     () => typeof secMgmtConfirm === 'function' && secMgmtConfirm(),
    'btn-sec-cancel':      () => typeof secMgmtCancel === 'function' && secMgmtCancel(),
    'btn-sec-template':    () => typeof secCsvDownloadTemplate === 'function' && secCsvDownloadTemplate(),
  };

  const enterEscapeHandlers = {
    acctMgmtNewInput: (isEnter) => isEnter
      ? (typeof acctMgmtConfirm === 'function' && acctMgmtConfirm())
      : (typeof acctMgmtCancel  === 'function' && acctMgmtCancel()),
    smMgmtNewName: (isEnter) => isEnter
      ? (typeof smMgmtConfirm === 'function' && smMgmtConfirm())
      : (typeof smMgmtCancel  === 'function' && smMgmtCancel()),
    secMgmtNewName: (isEnter) => isEnter
      ? (typeof secMgmtConfirm === 'function' && secMgmtConfirm())
      : (typeof secMgmtCancel  === 'function' && secMgmtCancel()),
    gsheetUrlInput: (isEnter) => isEnter && typeof saveGsheetUrlFromUI === 'function' && saveGsheetUrlFromUI(),
    gsheetAccessTokenInput: (isEnter) => isEnter && typeof saveGsheetAccessTokenFromUI === 'function' && saveGsheetAccessTokenFromUI(),
  };

  // ── 클릭 위임
  document.addEventListener('click', function(e) {
    const fundAction = e.target.closest('[data-fund-action]');
    if (fundAction) {
      if (typeof handleFundUnitAction === 'function') handleFundUnitAction(fundAction.dataset.fundAction, fundAction.dataset.fundCode || '', fundAction.dataset.fundDate || '');
      return;
    }
    const btn = e.target.closest('button');

    // ── data-portfolio-action (views_portfolio.js)
    const portfolioAction = e.target.closest('[data-portfolio-action]');
    if (portfolioAction) {
      const action = portfolioAction.dataset.portfolioAction;
      if (action === 'acct-filter' && typeof setAcctFilter === 'function') setAcctFilter(portfolioAction.dataset.value || '전체');
      else if (action === 'acct-order-toggle' && typeof toggleAcctFilterOrderEditor === 'function') toggleAcctFilterOrderEditor();
      else if (action === 'acct-order-up' && typeof moveAcctFilterOrder === 'function') moveAcctFilterOrder(portfolioAction.dataset.value || '', -1);
      else if (action === 'acct-order-down' && typeof moveAcctFilterOrder === 'function') moveAcctFilterOrder(portfolioAction.dataset.value || '', 1);
      else if (action === 'acct-order-reset' && typeof resetAcctFilterOrder === 'function') resetAcctFilterOrder();
      else if (action === 'type-filter' && typeof setTypeFilter === 'function') setTypeFilter(portfolioAction.dataset.value || '전체');
      else if (action === 'open-dividend' && typeof switchView === 'function') switchView('div');
      else if (action === 'open-retirement' && typeof switchView === 'function') switchView('plan');
      else if (action === 'open-mortgage' && typeof switchView === 'function') switchView('asset');
      else if (action === 'merge-sort' && typeof setMergeSortKey === 'function') setMergeSortKey(portfolioAction.dataset.key || 'eval');
      else if (action === 'merge-detail') {
        if (e.target.closest('[data-portfolio-action="trade-group"]')) return;
        if (typeof toggleMergeDetail === 'function') toggleMergeDetail(portfolioAction.dataset.detailId || '');
      } else if (action === 'trade-group' && typeof goToTradeGroup === 'function') {
        e.stopPropagation();
        goToTradeGroup(portfolioAction.dataset.gname || '',portfolioAction.dataset.gcode||'');
      }
      return;
    }

    // ── data-theme-action (theme.js)
    const themeAction = e.target.closest('[data-theme-action]');
    if (themeAction) {
      const action = themeAction.dataset.themeAction;
      if (action === 'mode') { if (typeof setThemeMode === 'function') { setThemeMode(themeAction.dataset.mode || 'system'); if (typeof _queueThemeSettingsSync === 'function') _queueThemeSettingsSync(); } }
      else if (action === 'apply') { if (typeof applyTheme === 'function') { applyTheme(themeAction.dataset.themeKey || ''); if (typeof _queueThemeSettingsSync === 'function') _queueThemeSettingsSync(); } }
      else if (action === 'font') { if (typeof applyFont === 'function') { applyFont(themeAction.dataset.fontKey || 'pretendard'); if (typeof _queueThemeSettingsSync === 'function') _queueThemeSettingsSync(); } }
      else if (action === 'density') { if (typeof applyDensity === 'function') applyDensity(themeAction.dataset.densityKey || 'default'); }
      else if (action === 'font-size') { if (typeof applyFontSize === 'function') applyFontSize(themeAction.dataset.fontSize || '12'); }
      return;
    }

    // ── data-asset-action (views_asset.js)
    const assetAction = e.target.closest('[data-asset-action]');
    if (assetAction) {
      const action = assetAction.dataset.assetAction;
      if (action === 'loan-editor' && typeof openLoanEditor === 'function') openLoanEditor();
      else if (action === 'realestate-editor' && typeof openRealEstateEditor === 'function') openRealEstateEditor();
      return;
    }

    // ── data-div-action (views_div_asset.js)
    const divAction = e.target.closest('[data-div-action]');
    if (divAction) {
      const action = divAction.dataset.divAction;
      if (action === 'fetch' && typeof startDivFetch === 'function') startDivFetch();
      else if (action === 'save-public-key' && typeof savePublicDataApiKeyFromUI === 'function') savePublicDataApiKeyFromUI();
      else if (action === 'toggle-zero' && typeof _toggleDivHideZero === 'function') _toggleDivHideZero();
      else if (action === 'apply-other-income' && typeof _applyDivOtherIncome === 'function') _applyDivOtherIncome();
      else if (action === 'sum-other-income' && typeof _copyDivOtherIncomeSourceSum === 'function') _copyDivOtherIncomeSourceSum();
      else if (action === 'reload-tax-scenario' && typeof _reloadDivTaxRemoteFromUI === 'function') _reloadDivTaxRemoteFromUI();
      else if (action === 'filter-tax' && typeof _setDivTaxFilter === 'function') _setDivTaxFilter(divAction.dataset.divTax);
      else if (action === 'filter-month' && typeof _setDivMonthFilter === 'function') _setDivMonthFilter(divAction.dataset.divMonth);
      else if (action === 'manual-open' && typeof openDivManualEditor === 'function') openDivManualEditor(divAction.dataset.divName || '');
      else if (action === 'manual-close' && typeof closeDivManualEditor === 'function') closeDivManualEditor();
      else if (action === 'manual-save' && typeof saveDivManualEditor === 'function') saveDivManualEditor();
      else if (action === 'manual-event-add' && typeof addDivManualEventRow === 'function') addDivManualEventRow();
      else if (action === 'manual-event-remove' && typeof removeDivManualEventRow === 'function') removeDivManualEventRow(divAction);
      return;
    }

    const divFreq = e.target.closest('[data-div-freq]');
    if (divFreq) {
      if (typeof _dvPickFreq === 'function') _dvPickFreq(divFreq.dataset.divFreqKey || '', divFreq.dataset.divFreq || '-');
      return;
    }

    // ── data-schedule-action (views_asset_schedule_data.js)
    const scheduleAction = e.target.closest('[data-schedule-action]');
    if (scheduleAction) {
      const action = scheduleAction.dataset.scheduleAction;
      if (action === 'remove-re-value') { if (typeof removeReValue === 'function') removeReValue(parseInt(scheduleAction.dataset.index || '', 10)); }
      else if (action === 'download-template') { if (typeof downloadScheduleTemplate === 'function') downloadScheduleTemplate(); }
      else if (action === 'clear') { if (typeof clearSchedule === 'function') clearSchedule(); }
      else if (action === 'add-re-value') { if (typeof addReValue === 'function') addReValue(); }
      return;
    }

    // ── data-mig-action (mgmt_migration.js, 보유종목→거래이력 변환 팝업)
    // ★ [버그수정] 이 버튼들이 어디에도 연결돼 있지 않아 전혀 동작하지 않았음
    const migAction = e.target.closest('[data-mig-action]');
    if (migAction) {
      const action = migAction.dataset.migAction;
      if (action === 'close' && typeof closeMigration === 'function') closeMigration();
      else if (action === 'apply' && typeof applyMigration === 'function') applyMigration();
      return;
    }

    // ── data-system-action (views_system.js, 데이터 초기화 확인 절차)
    // ★ [버그수정] 이 버튼들이 어디에도 연결돼 있지 않아 초기화 팝업의 다음/취소/실행 버튼이 전혀 동작하지 않았음
    const systemAction = e.target.closest('[data-system-action]');
    if (systemAction) {
      const action = systemAction.dataset.systemAction;
      if (action === 'reset-next') {
        const wrap = document.getElementById('rst-confirm-wrap');
        if (wrap) { wrap.style.display = 'block'; document.getElementById('rst-confirm-input')?.focus(); }
      } else if (action === 'reset-cancel') {
        const ov = document.getElementById('resetOverlay');
        if (ov) ov.style.display = 'none';
      } else if (action === 'reset-apply' && typeof applyReset === 'function') {
        applyReset();
      }
      return;
    }

    // ── data-status-action (settings_fetch.js, 상태 라벨 안의 "연동 →" 링크)
    // ★ [버그수정] 이 링크가 어디에도 연결돼 있지 않아 눌러도 반응 없었음
    const statusAction = e.target.closest('[data-status-action]');
    if (statusAction) {
      const action = statusAction.dataset.statusAction;
      if (action === 'gsheet' && typeof switchView === 'function') switchView('gsheet');
      else if (action === 'automation-refresh' && typeof loadAutomationStatusFromGsheet === 'function') loadAutomationStatusFromGsheet();
      else if (action === 'portfolio-receipt-readonly' && typeof diagnosePortfolioReceiptsReadOnly === 'function') diagnosePortfolioReceiptsReadOnly();
      else if (action === 'portfolio-partial-stored-prices' && typeof previewPartialPortfolioStoredPricesReadOnly === 'function') previewPartialPortfolioStoredPricesReadOnly();
      else if (action === 'portfolio-receipt-reconcile' && typeof reconcileFailedTradeReceiptFromUI === 'function') reconcileFailedTradeReceiptFromUI();
      else if (action === 'portfolio-delta-preview' && typeof reviewFailedTradeDeltaFromUI === 'function') reviewFailedTradeDeltaFromUI(false);
      else if (action === 'portfolio-delta-apply' && typeof reviewFailedTradeDeltaFromUI === 'function') reviewFailedTradeDeltaFromUI(true);
      return;
    }

    const priceDetail = e.target.closest('[data-price-detail]');
    if (priceDetail) {
      if (typeof _priceLookupDetail === 'function') _priceLookupDetail(priceDetail.dataset.priceDetail || '');
      return;
    }

    // ── data-history-action (동적 손익 화면에서도 비교지수 복수선택 유지)
    const historyAction = e.target.closest('[data-history-action]');
    if (historyAction) {
      const action = historyAction.dataset.historyAction;
      if(typeof _operatingManaged734_==='function'&&_operatingManaged734_()&&['full-repair','repair-integrity','repair-gaps','open-fund-nav'].includes(action)){showToast('운영 조회 전용 화면에서는 원본 유지보수를 실행하지 않습니다.','warn');return;}
      if (action === 'query') {
        if (typeof loadHistoryChart === 'function') loadHistoryChart();
      } else if (action === 'full-repair') {
        if (typeof startFullHistorySnapshotRepair === 'function') startFullHistorySnapshotRepair();
      } else if (action === 'repair-integrity') {
        if (typeof repairHistoryIntegritySnapshots === 'function') repairHistoryIntegritySnapshots();
      } else if (action === 'benchmark') {
        const type = historyAction.dataset.bench || '';
        if (type === 'CLEAR' && typeof _setHistBenchmarks === 'function') _setHistBenchmarks([]);
        else if (type && typeof _toggleHistBenchmark === 'function') _toggleHistBenchmark(type);
        if (typeof _renderHistBenchmarkButtons === 'function') _renderHistBenchmarkButtons();
        if (typeof _invalidateHistoryLoad === 'function') _invalidateHistoryLoad();
      } else if (action === 'open-fund-nav') {
        if (typeof openFundUnitsEditor === 'function') openFundUnitsEditor();
        if (typeof handleFundNavImportTarget === 'function') handleFundNavImportTarget(historyAction.dataset.fundCode || 'F00002').then(() => {
          if (typeof handleFundNavManualInput === 'function') handleFundNavManualInput('date', historyAction.dataset.fundDate || '');
          if (typeof buildEditorUI === 'function') buildEditorUI();
        });
      } else if (action === 'marker-date') {
        const input = document.getElementById('histDetailDate');
        if (input) {
          input.value = historyAction.dataset.date || '';
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }

    // ── data-sm-new-type / data-sm-new-sector / data-sm-new-currency (mgmt_stock.js, 종목 추가 폼)
    const smNewType = e.target.closest('[data-sm-new-type]');
    if (smNewType) { if (typeof _smRenderTypeButtons === 'function') _smRenderTypeButtons(smNewType.dataset.smNewType || '주식'); return; }
    const smNewSector = e.target.closest('[data-sm-new-sector]');
    if (smNewSector) { if (typeof _smRenderSecButtons === 'function') _smRenderSecButtons(smNewSector.dataset.smNewSector || '기타'); return; }
    // ★ [환율 연동] 종목 추가 폼 통화 버튼
    const smNewCurrency = e.target.closest('[data-sm-new-currency]');
    if (smNewCurrency) { if (typeof _smRenderCurButtons === 'function') _smRenderCurButtons(smNewCurrency.dataset.smNewCurrency || 'KRW'); return; }
    const smNewMarket = e.target.closest('[data-sm-new-market]');
    if (smNewMarket) { if (typeof _smRenderMarketButtons === 'function') _smRenderMarketButtons(smNewMarket.dataset.smNewMarket || ''); return; }

    // ★ [계좌별 taxType] 신규 계좌 구분 버튼
    const acctNewTax = e.target.closest('[data-acct-new-tax]');
    if (acctNewTax) {
      const tx = acctNewTax.dataset.acctNewTax || '일반';
      const hidden = document.getElementById('acctMgmtNewTaxType');
      if (hidden) hidden.value = tx;
      document.querySelectorAll('#acctNewTaxGroup button').forEach(b => b.classList.toggle('active', b.dataset.acctNewTax === tx));
      return;
    }
    // ★ [계좌별 taxType] 계좌 수정 시 구분 버튼 (mgmt_acct.js의 acctEditTaxGroup)
    const acctTax = e.target.closest('[data-acct-tax]');
    if (acctTax) {
      const tx = acctTax.dataset.acctTax || '일반';
      const hidden = document.getElementById('acctEditTaxType');
      if (hidden) hidden.value = tx;
      document.querySelectorAll('#acctEditTaxGroup button').forEach(b => b.classList.toggle('active', b.dataset.acctTax === tx));
      return;
    }

    if (!btn) return;

    // 재동기화 버튼 (data-sync-tab 속성)
    const syncTab = btn.dataset.syncTab;
    if (syncTab) {
      e.preventDefault();
      if (typeof manualSyncByTab === 'function') manualSyncByTab(syncTab);
      return;
    }
    const action = btn.dataset.action;
    if (action === 'toggle-hist-debug') {
      const dt = btn.dataset.date || '';
      if (typeof _toggleHistDebug === 'function') _toggleHistDebug(dt);
      return;
    }

    const id = btn.id;
    if (!id) return;
    const run = clickHandlers[id];
    if (typeof run === 'function') run();
  });

  // ── 부동산 미리보기 input 위임
  document.addEventListener('input', function(e) {
    if (e.target.matches('[data-fund-nav-manual]') && typeof handleFundNavManualInput === 'function') {
      handleFundNavManualInput(e.target.dataset.fundNavManual, e.target.value);
      return;
    }
    if (e.target.matches('[data-fund-nav-paste]') && typeof handleFundNavPasteInput === 'function') {
      handleFundNavPasteInput(e.target.value);
      return;
    }
    if (e.target.matches('[data-fund-field]')) e.target.dataset.fundDirty = 'true';
    // ★ [통일] 금액 입력창 자동 콤마 서식 — 여러 파일에 흩어져 있던 동일 로직을 이 한 곳으로 통합
    //   (기존: views_asset_schedule_data.js, views_plan.js, mgmt_editor.js에 각각 따로 구현되어 있었음
    //    → 리스너 2개가 매 키 입력마다 같이 실행되며 타이핑 지연 + 처리 순서 불안정 문제 발생)
    if (e.target && e.target.dataset && e.target.dataset.format === 'number-comma') {
      const pos = e.target.selectionStart;
      const lenBefore = e.target.value.length;
      const raw = e.target.value.replace(/[^0-9]/g, '');
      e.target.value = raw ? Number(raw).toLocaleString() : '';
      const lenAfter = e.target.value.length;
      try {
        const newPos = Math.max(0, (pos || 0) + (lenAfter - lenBefore));
        e.target.setSelectionRange(newPos, newPos);
      } catch(err) {}
      return;
    }
    const id = e.target && e.target.id;
    if (!['re-value', 're-purchase', 're-tax', 're-interior', 're-etc'].includes(id)) return;
    if (typeof updateRePreview === 'function') updateRePreview();
  });

  document.addEventListener('change', function(e) {
    if (e.target?.matches?.('[data-usd-source-preview-file]')) {
      if (typeof _loadUsdSourcePreviewFromFile === 'function') _loadUsdSourcePreviewFromFile(e.target);
      return;
    }
    if (e.target.matches('[data-fund-nav-warning-ack]') && typeof handleFundNavWarningAck === 'function') {
      handleFundNavWarningAck(e.target.checked);
      return;
    }
    if (e.target.matches('[data-fund-nav-target]') && typeof handleFundNavImportTarget === 'function') {
      handleFundNavImportTarget(e.target.value);
      return;
    }
    if (e.target.matches('[data-fund-nav-file]') && typeof handleFundNavImportFile === 'function') {
      handleFundNavImportFile(e.target.files?.[0]);
    }
  });

  // ── 파일 input change 위임
  document.addEventListener('change', function(e) {
    if (e.target.matches('[data-fund-field]')) e.target.dataset.fundDirty = 'true';
    const inp = e.target;
    if (!inp) return;
    if (inp.id === 'importFileInput' && typeof importData === 'function') importData(inp);
    if (inp.id === 'smCsvFileInput'  && typeof smCsvImport  === 'function') smCsvImport(inp);
    if (inp.id === 'secCsvFileInput' && typeof secCsvImport === 'function') secCsvImport(inp);
    // ★ [통일] 상환스케줄 CSV 업로드 (views_asset_schedule_data.js에 흩어져 있던 것 통합)
    if (inp.dataset?.scheduleFile === 'upload' && typeof uploadScheduleCsv === 'function') uploadScheduleCsv(inp);

    // ── data-mig-action (마이그레이션 팝업의 개별 체크박스/날짜 입력)
    // ★ [버그수정] 전체선택(toggle-all)은 click으로 처리되지만, 개별 행 체크박스·날짜는 change로 처리해야 함
    const migAct = inp.dataset?.migAction;
    if (migAct === 'include') {
      const idx = parseInt(inp.dataset.migIdx || '', 10);
      if (typeof _migrationRows !== 'undefined' && _migrationRows[idx]) _migrationRows[idx].include = inp.checked;
    } else if (migAct === 'buy-date') {
      const idx = parseInt(inp.dataset.migIdx || '', 10);
      if (typeof _migrationRows !== 'undefined' && _migrationRows[idx]) _migrationRows[idx].buyDate = inp.value;
    } else if (migAct === 'toggle-all' && typeof migToggleAll === 'function') {
      migToggleAll(inp.checked);
    }
  });

  // ── keydown 위임 (Enter / Escape)
  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    const id = e.target && e.target.id;
    if (!id) return;
    const isEnter = e.key === 'Enter';
    const run = enterEscapeHandlers[id];
    if (typeof run === 'function') run(isEnter);
  });
}
