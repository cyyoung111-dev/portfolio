// ════════════════════════════════════════════════════════════════
//  settings_tabsync.js — 탭별 수동 재동기화 UI/동작
//  의존: settings.js(공유 상태/저장 함수)
// ════════════════════════════════════════════════════════════════

function _tabSyncLabels(tabId) {
  if (tabId === 'div') return { heading: '배당 저장본', action: '서버 저장본 불러오기' };
  if (tabId === 'trades') return { heading: '거래원장 복원', action: '서버 거래원장 불러오기' };
  if (tabId === 'asset') return { heading: '부동산 설정', action: '부동산 설정 서버에 저장' };
  return { heading: '포트폴리오 서버 동기화', action: '종목·보유 동기화', detail: '서버 복원이 필요한 경우 먼저 불러오고, 복원이 끝난 상태에서는 설정·종목·보유·거래를 서버에 저장합니다.' };
}

function _tabSyncText(tabId) {
  const info = TAB_SYNC_STATUS[tabId];
  const actionLabel = _tabSyncLabels(tabId).action;
  if (!GSHEET_API_URL) return { text: `${actionLabel}: 연동 설정 필요`, color: 'var(--muted)' };
  if (!info || !info.ts) return { text: `${actionLabel}: 실행 기록 없음`, color: 'var(--muted)' };
  const t = new Date(info.ts);
  const yyyy = t.getFullYear();
  const month = String(t.getMonth() + 1).padStart(2, '0');
  const day = String(t.getDate()).padStart(2, '0');
  const hh = String(t.getHours()).padStart(2, '0');
  const mm = String(t.getMinutes()).padStart(2, '0');
  const base = `${yyyy}.${month}.${day} ${hh}:${mm}`;
  if (info.state === 'ok') return { text: `✅ ${actionLabel}: 최근 성공 · ${base}`, color: 'var(--green)' };
  if (info.state === 'syncing') return { text: `⏳ ${actionLabel}: 실행 중...`, color: 'var(--amber)' };
  return { text: `⚠️ ${actionLabel}: 최근 실패 · ${base}`, color: 'var(--red-lt)' };
}

function renderTabSyncPanel(tabId) {
  const st = _tabSyncText(tabId);
  const labels = _tabSyncLabels(tabId);
  const disabled = !GSHEET_API_URL ? 'disabled' : '';
  return `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;padding:10px 12px;background:var(--s2);border:1px solid var(--border);border-radius:10px">
    <div style="display:flex;flex-direction:column;gap:2px">
      <div class="ui-status-heading" style="color:var(--text)">${labels.heading}</div>
      <span id="sync-badge-${tabId}" class="ui-status-text" style="color:${st.color}">${st.text}</span>
    </div>
    <button data-sync-tab="${tabId}" id="sync-btn-${tabId}" class="btn-purple-sm" ${labels.detail ? `title="${labels.detail}"` : ''} ${disabled}>${labels.action}</button>
  </div>`;
}

function _setTabSyncStatus(tabId, state, msg) {
  TAB_SYNC_STATUS[tabId] = { state, msg: msg || '', ts: Date.now() };
  lsSave(TAB_SYNC_STATUS_KEY, TAB_SYNC_STATUS);
  const badge = $el('sync-badge-' + tabId);
  if (badge) {
    const st = _tabSyncText(tabId);
    badge.textContent = msg || st.text;
    badge.style.color = st.color;
  }
}

// Read-only gate before the stock tab writes Settings/Codes/Holdings.
// Otherwise an older PC can overwrite these stores BEFORE syncTradesV2's
// final CAS rejects its stale trading ledger. This is a preflight, NOT an
// atomic cross-sheet transaction; the server-side trade CAS remains mandatory.
async function _manualStockSyncV2ReadGuard() {
  const targetUrl=String(GSHEET_API_URL||'').trim();
  const generation=typeof getGsheetConnectionGeneration==='function'
    ?getGsheetConnectionGeneration():null;
  if(!targetUrl||!Number.isInteger(generation))return false;
  const required=window._tradeLedgerV2RequiredTargets?.[targetUrl]===true;
  const baseline=typeof _tradeV2PinnedBaseline==='function'
    ?_tradeV2PinnedBaseline(targetUrl,generation):null;
  // Legacy connections preserve the existing manual sync behavior.
  if(!required&&!baseline)return true;
  if(!baseline||baseline.protocol!==2
      ||typeof isGsheetConnectionCurrent!=='function'
      ||typeof _tradeV2BrowserSha256!=='function'
      ||typeof _tradeV2BrowserCanonical!=='function')return false;
  try {
    const result=await requestGsheetActionJson('getTrades',{},{
      targetUrl,timeoutMs:60000,retry:0,preserveError:true
    });
    if(!isGsheetConnectionCurrent(targetUrl,generation)
        ||result?.status!=='ok'
        ||result.tradeLedgerProtocolVersion!==2
        ||result.ledgerRevision!==baseline.revision
        ||!Array.isArray(result.trades)
        ||result.trades.length!==baseline.trades.length
        ||result.trades.some(t=>
          !/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(String(t?.id||''))))
      return false;
    const canonicalDigest=rows=>_tradeV2BrowserSha256(
      rows.slice().sort((a,b)=>
        String(a.date||'').localeCompare(String(b.date||'')))
        .map(_tradeV2BrowserCanonical));
    const [remoteDigest,baselineDigest]=await Promise.all([
      canonicalDigest(result.trades),canonicalDigest(baseline.trades)
    ]);
    return isGsheetConnectionCurrent(targetUrl,generation)
      &&remoteDigest===baseline.revision
      &&baselineDigest===baseline.revision;
  } catch(ignore) {
    return false;
  }
}

async function manualSyncByTab(tabId) {
  if (TAB_SYNC_BUSY[tabId]) return;
  if (!GSHEET_API_URL) {
    _setTabSyncStatus(tabId, 'fail', '⚠️ 재동기화 설정 필요');
    showToast('재동기화 설정 후 사용해주세요', 'warn');
    return;
  }
  TAB_SYNC_BUSY[tabId] = true;
  const btn = $el('sync-btn-' + tabId);
  if (btn) btn.disabled = true;
  _setTabSyncStatus(tabId, 'syncing', '⏳ 동기화 중...');

  let ok = false;
  let blockedByStaleTradeV2 = false;
  let successLabel = { div: '배당 서버 저장본 반영 확인', asset: '부동산 설정 서버 저장 확인' }[tabId];
  try {
    if (tabId === 'div') {
      // 배당 탭 재동기화는 GAS의 마지막 정상 DIVDATA를 현재 브라우저로 다시 받습니다.
      // 외부 SEIBro/공공데이터/GF 강제 재조회는 별도의 "배당 데이터 갱신" 버튼이 담당합니다.
      if (typeof _setDividendLinkState === 'function') _setDividendLinkState('syncing', '⏳ GAS 저장 배당 데이터를 다시 받는 중...');
      const loaded = await loadDividendSettings();
      ok = !!loaded;
      if (ok && currentView === 'div') {
        const area = $el('view-area');
        if (area) renderDivView(area, true);
      }
    } else if (tabId === 'asset') {
      // An old local loan/real-estate cache must never be uploaded before
      // the connected workbook has been fully and safely restored.
      if (_gsBootRestored && !_gsPortfolioRestoreRequired) {
        const r1 = await persistRealEstateSettings(true);
        ok = !!r1;
      }
    } else if (tabId === 'trades') {
      // 거래 탭의 "재동기화"는 로컬→GAS 업로드가 아니라 GAS 원격 원장을 현재 브라우저로
      // 다시 받는 명시적 pull 동작입니다. 다른 기기의 최신 거래를 오래된 로컬 캐시가 덮지 않게 합니다.
      const loaded = await loadSettings(undefined, { forcePortfolioRestore: true });
      ok = !!loaded;
      if (ok) {
        try { refreshAll(); } catch(e) {}
        try { if (typeof renderView === 'function') renderView(); } catch(e) {}
        successLabel = `서버 원장 반영 확인 · 거래 ${rawTrades.length}건 · 보유 ${rawHoldings.length}건`;
      }
    } else {
      // A read-only emergency master may populate 40+ local codes even when
      // Settings/trades/holdings were never restored. Do NOT interpret it as
      // authority to sync the incomplete browser cache back to GAS.
      // When bootstrap failed, this button is an authoritative GAS -> local
      // restore retry, not a write. The forced path checks both remote ledgers.
      const needsRemoteRestore = !_gsBootRestored || _gsPortfolioRestoreRequired;
      successLabel = '서버 포트폴리오 불러오기 확인';
      if (needsRemoteRestore) {
        const loaded = await loadSettings(undefined, { forcePortfolioRestore: true });
        ok = !!loaded;
        if (ok) {
          try { refreshAll(); } catch(e) {}
          try { if (typeof buildStockMgmt === 'function') buildStockMgmt(); } catch(e) {}
          try { if (typeof buildSectorMgmt === 'function') buildSectorMgmt(); } catch(e) {}
          try { if (typeof buildAcctMgmt === 'function') buildAcctMgmt(); } catch(e) {}
        } else {
          const reason = typeof getGsheetSettingsLoadFailure === 'function'
            ? getGsheetSettingsLoadFailure() : '';
          _setTabSyncStatus(tabId, 'fail',
            '⚠️ 전체 GAS 복원 미완료 · ' + String(reason || '연결 진단 필요'));
        }
      } else {
      // 기존 정상 복원 상태의 동기화 동작은 유지합니다.
      const hasLocalData = EDITABLE_PRICES.length > 0 || rawTrades.length > 0;
      if (hasLocalData) {
        successLabel = '종목·보유 및 거래 서버 저장 확인';
        // 로컬 데이터 있음 → GAS에 업로드
        // A manual sync is complete only after ALL four writes succeed.
        // A partial trade/Snapshot rebuild must never display "completed".
        // Stop at the first failure so later stages cannot hide the error.
        const tradeGuardOk = await _manualStockSyncV2ReadGuard();
        blockedByStaleTradeV2 = !tradeGuardOk;
        const settingsSaved = tradeGuardOk ? await saveSettings(true) : false;
        const codesSaved = settingsSaved === true
          ? await syncCodesToGsheet() : null;
        const holdingsSaved = codesSaved?.status === 'ok'
          ? await syncHoldingsToGsheet({ reportEmptySkip: true }) : null;
        // A portfolio with all shares sold legitimately has no holdings
        // payload. Require the explicit guarded no-op, never a bare null
        // (which can also mean a network or write-preflight failure).
        const holdingsStepOk = holdingsSaved?.status === 'ok'
          || (holdingsSaved?.status === 'skipped'
            && holdingsSaved?.reason === 'EMPTY_HOLDINGS_PROTECTED'
            && Array.isArray(rawTrades) && rawTrades.length > 0);
        const tradesSaved = holdingsStepOk
          ? await syncTradesToGsheet() : null;
        ok = settingsSaved === true
          && codesSaved?.status === 'ok'
          && holdingsStepOk
          && tradesSaved?.status === 'ok'
          && tradesSaved?.saveState !== 'partial';
        if (ok) {
          try { refreshAll(); } catch(e) {}
          try { if (typeof buildStockMgmt  === 'function') buildStockMgmt();  } catch(e) {}
          try { if (typeof buildSectorMgmt === 'function') buildSectorMgmt(); } catch(e) {}
          try { if (typeof buildAcctMgmt   === 'function') buildAcctMgmt();   } catch(e) {}
        }
      } else {
        // 로컬 데이터 없음 (새 기기) → GAS에서 불러오기
        const loaded = await loadSettings();
        if (loaded) {
          try { refreshAll(); } catch(e) {}
          try { if (typeof buildStockMgmt  === 'function') buildStockMgmt();  } catch(e) {}
          try { if (typeof buildSectorMgmt === 'function') buildSectorMgmt(); } catch(e) {}
          try { if (typeof buildAcctMgmt   === 'function') buildAcctMgmt();   } catch(e) {}
          ok = true;
        }
      }
      }
    }
  } catch (e) {
    ok = false;
  } finally {
    TAB_SYNC_BUSY[tabId] = false;
    if (btn) btn.disabled = false;
  }

  if (ok) {
    _setTabSyncStatus(tabId, 'ok');
    if (tabId === 'div' && typeof _setDividendLinkState === 'function') _setDividendLinkState('ok', '✅ GAS 저장 배당 데이터를 현재 화면에 다시 반영했습니다.');
    showToast(successLabel, 'ok');
  } else {
    if (blockedByStaleTradeV2) {
      _setTabSyncStatus(tabId, 'fail',
        '⚠️ 거래원장 최신성 미확인 · 설정/보유 업로드 차단');
      showToast('서버 거래원장이 변경되었거나 조회에 실패했습니다. 거래 탭에서 원격 원장을 확인한 뒤 다시 동기화하세요.', 'warn', 7000);
      return;
    }
    // Preserve a stage-specific failure on stock-master recovery instead of
    // replacing it with the unhelpful generic failed-at timestamp.
    if (tabId !== 'stocks' || (_gsBootRestored && !_gsPortfolioRestoreRequired))
      _setTabSyncStatus(tabId, 'fail');
    if (tabId === 'div' && typeof _setDividendLinkState === 'function') _setDividendLinkState('fail', '❌ GAS 배당 데이터 다시 받기에 실패했습니다.');
    showToast(_tabSyncLabels(tabId).action + ' 미확인', 'error');
  }
}
