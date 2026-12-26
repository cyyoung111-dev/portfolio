// ════════════════════════════════════════════════════════════════
//  app_bootstrap.js — 앱 초기화 진입점
//  의존: data.js, views_system.js, settings.js, src/web/app/event_delegation.js
//  ★ 반드시 모든 JS 파일 중 맨 마지막에 로드되어야 함
// ════════════════════════════════════════════════════════════════

window.PortfolioApp = window.PortfolioApp || {};
Object.assign(window.PortfolioApp, {
  views: Object.freeze({ renderPlan: renderPlanView, switch: switchView }),
  services: Object.freeze({ requestGsheetActionJson, requestGsheetFormJson }),
  calculations: Object.freeze({ plan: window.PlanCalculations }),
  storage: Object.freeze({ createBackup: getPortfolioBackupState, ensureAccounts: ensureAccountsMaster }),
});

const MARKET_BRIEFING_RUNTIME_SCRIPTS = Object.freeze([
  'domain/market/market_briefing_master.js?v=20260929-11',
  'domain/market/market_briefing_provider_normalizer.js?v=20260929-10',
  'domain/market/market_briefing_adapters.js?v=20260929-2',
  'domain/market/market_briefing_kis_wire.js?v=20260929-2',
  'domain/market/market_briefing_kis_ingest.js?v=20260929-2',
  'domain/market/market_briefing_snapshot_store.js?v=20260921-1',
  'domain/market/market_briefing_operational_gate.js?v=20261027-3',
  'domain/market/market_briefing_runtime_store.js?v=20260921-1',
  'domain/market/market_briefing_provider_collector.js?v=20261027-3',
  'domain/market/market_briefing_runtime.js?v=20261003-1',
]);

function loadMarketBriefingRuntime() {
  if (window.MarketBriefingRuntime) return Promise.resolve(window.MarketBriefingRuntime);
  return MARKET_BRIEFING_RUNTIME_SCRIPTS.reduce((chain, src) => chain.then(() => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`market briefing script load failed: ${src}`));
    document.head.appendChild(script);
  })), Promise.resolve()).then(() => {
    if (!window.MarketBriefingRuntime) throw new Error('MarketBriefingRuntime unavailable after load');
    window.PortfolioApp.marketBriefing = window.MarketBriefingRuntime;
    return window.MarketBriefingRuntime;
  });
}

document.addEventListener('DOMContentLoaded', function() {
  if (window.PortfolioOwnerReadMode?.isActive() === true) return;
  const dateInput = $el('quickDateInput');
  if (dateInput) dateInput.value = getDateStr(0);
  if(typeof _operatingManaged734_==='function'&&_operatingManaged734_()){
    _setOperatingDisplayLabels734(); buildTabBar(); recomputeRows(); renderSummary(); switchView('acct');
    if(typeof registerGlobalEventDelegation==='function')registerGlobalEventDelegation();
    return; // No legacy code migration, market publication or loan persistence.
  }
  syncAcctOrder();
  if (typeof ensureAccountsMaster === 'function') ensureAccountsMaster();
  buildTabBar();
  switchView('acct');

  loadMarketBriefingRuntime().then((runtime) => {
    if (typeof requestGsheetActionJson !== 'function') return;
    const tradingDate = typeof getDateStr === 'function' ? getDateStr(0) : new Date().toISOString().slice(0, 10);
    const checkpoint = window.MarketBriefingMaster.currentCheckpoint();
    const collectOptions = { from: typeof getDateStr === 'function' ? getDateStr(7) : tradingDate, checkpoint };
    const sync = typeof requestGsheetFormJson === 'function' && typeof runtime.syncServerMaster === 'function'
      ? runtime.syncServerMaster(requestGsheetActionJson, requestGsheetFormJson, tradingDate, collectOptions)
      : runtime.collectExistingProvider(requestGsheetActionJson, tradingDate, collectOptions);
    sync.then(() => {
      if (typeof requestGsheetFormJson !== 'function' || typeof runtime.releaseAndPersist !== 'function') return null;
      if (!window.MarketBriefingOperationalGate.REQUIRED_BY_CHECKPOINT[checkpoint]) return null;
      const decision = runtime.readiness(tradingDate, checkpoint);
      if (!decision.publishable) return null;
      const seriesIds = window.MarketBriefingOperationalGate.seriesForCheckpoint(checkpoint);
      return runtime.releaseAndPersist(requestGsheetFormJson, tradingDate, checkpoint, seriesIds)
        .catch((error) => console.warn('[market-briefing] snapshot release unavailable', error));
    }).catch((error) => console.warn('[market-briefing] provider/server sync unavailable', error));
  }).catch((error) => console.warn('[market-briefing] runtime unavailable', error));

  if (typeof syncLoanFromSchedule === 'function') syncLoanFromSchedule();
  setInterval(() => {
    if (typeof syncLoanFromSchedule !== 'function') return;
    const changed = syncLoanFromSchedule();
    if (changed && typeof persistRealEstateSettings === 'function') persistRealEstateSettings(true);
    if (changed) { try { refreshAll(); } catch(e) {} }
  }, 60 * 60 * 1000);
  if (typeof registerGlobalEventDelegation === 'function') registerGlobalEventDelegation();
});
