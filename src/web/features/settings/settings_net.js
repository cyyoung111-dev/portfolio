// ════════════════════════════════════════════════════════════════
//  settings_net.js — 설정 네트워크 유틸
//  의존: settings.js(상단 공용 상태), core_storage.js
// ════════════════════════════════════════════════════════════════

// Issue #734: the legacy GitHub Pages client and the owner-only GAS runtime
// deliberately have different protocols. Navigate to the authenticated GAS
// screen rather than exporting a credential, embedding a private deployment,
// or interpreting a failed legacy response as the latest valuation.
(function initOwnerOperatingReadMode() {
  if (typeof window === 'undefined' || typeof document === 'undefined' ||
      typeof document.getElementById !== 'function') return;
  const panel = document.getElementById('owner-operating-panel');
  if (!panel) return;
  const get = id => document.getElementById(id);
  const key = 'portfolio_owner_operating_read_v1';
  const empty = { url: '', enabled: false };
  function canonicalUrl(value) {
    try {
      const url = new URL(String(value || '').trim());
      if (url.origin !== 'https://script.google.com' || url.username || url.password ||
          !/^\/macros\/s\/[A-Za-z0-9_-]{20,180}\/exec$/.test(url.pathname) ||
          url.hash || (url.search !== '' && url.search !== '?view=portfolio')) return '';
      return url.origin + url.pathname + '?view=portfolio';
    } catch (_) { return ''; }
  }
  function readConfig() {
    try {
      const value = JSON.parse(window.localStorage.getItem(key) || 'null');
      const url = canonicalUrl(value?.url);
      return url ? {url, enabled: value?.enabled === true} : {...empty};
    } catch (_) { return {...empty}; }
  }
  let config = readConfig();
  // Freeze the mode for this page lifetime. A device can finish an in-flight
  // legacy operation before reloading; never auto-reload or interrupt a write.
  const activeAtStart = config.enabled;
  window.PortfolioOwnerReadMode = Object.freeze({isActive: () => activeAtStart});
  const details = get('owner-operating-details'), input = get('owner-operating-url'),
    open = get('owner-operating-open'), status = get('owner-operating-status'),
    save = get('owner-operating-save'), legacy = get('owner-operating-legacy'),
    apply = get('owner-operating-apply');
  if (!details || !input || !open || !status || !save || !legacy || !apply) return;
  if (activeAtStart) {
    document.body.setAttribute('data-owner-operating-read', '1');
    const old = document.querySelector('body > .wrap');
    if (old) old.inert = true;
  }
  details.open = activeAtStart || !!config.url;
  input.value = config.url;
  function render(message) {
    if (config.url) open.setAttribute('href', config.url);
    else open.removeAttribute('href');
    open.hidden = !config.url;
    legacy.hidden = !config.enabled && !activeAtStart;
    apply.hidden = config.enabled === activeAtStart;
    const mode = activeAtStart ? '이 기기: 독립 운영 조회 모드 (기존 자동 동기화 중지).' :
      '이 기기: 기존 포트폴리오 화면. 독립 운영 평가와 기존 시트 조회는 별도입니다.';
    const pending = config.enabled === activeAtStart ? '' : ' 새로고침 후 모드 적용.';
    const offline = window.navigator?.onLine === false ? ' 오프라인: 서버 평가를 확인할 수 없습니다.' : '';
    status.textContent = (message ? message + ' ' : '') + mode + pending + offline;
  }
  function persist(next) {
    try {
      const raw = JSON.stringify(next);
      window.localStorage.setItem(key, raw);
      if (window.localStorage.getItem(key) !== raw) throw Error('readback');
      config = next;
      render('이 기기에만 설정했습니다. Google 연결 및 최신 기준일은 운영 화면에서 확인하세요.');
    } catch (_) { render('이 기기 설정을 저장할 수 없습니다. 기존 모드를 유지합니다.'); }
  }
  save.addEventListener('click', () => {
    const url = canonicalUrl(input.value);
    if (!url) { render('주소 형식 오류: 승인된 script.google.com/macros/s/…/exec 주소만 입력하세요.'); return; }
    persist({url, enabled:true});
    if (config.url === url) input.value = config.url;
  });
  legacy.addEventListener('click', () => {
    if (config.url) persist({url:config.url, enabled:false});
  });
  // Normal explicit link to the existing owner-only page. No fetch or token
  // handoff from the public PWA. Connection and server freshness are NOT
  // inferred from a locally valid link.
  window.addEventListener?.('online', () => render());
  window.addEventListener?.('offline', () => render());
  render();
})();

// Local, bounded, privacy-safe timing diagnostics. No URL, token, holdings,
// codes or financial values are recorded or sent to a server.
function _recordLookupPerf(stage, elapsedMs, result = 'ok') {
  if (typeof window === 'undefined' || !Number.isFinite(elapsedMs)) return;
  const samples = Array.isArray(window.__PF_LOOKUP_TIMES)
    ? window.__PF_LOOKUP_TIMES : (window.__PF_LOOKUP_TIMES = []);
  const entry = {
    stage: String(stage || 'unknown').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 48),
    ms: Math.max(0, Math.round(elapsedMs)),
    result: result === 'ok' ? 'ok' : 'error'
  };
  samples.push(entry);
  if (samples.length > 60) samples.splice(0, samples.length - 60);
  // No financial service impact: reporter is optional, separately consented.
  try { window.PortfolioPerfTelemetry?.record(entry); } catch (_) {}
  if (window.__pfPerfMode === true) console.info('[portfolio-lookup-timing]', entry);
}

// AbortSignal.timeout 미지원 브라우저 대응
function fetchWithTimeout(url, ms, options, readBody) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), ms);
  const response = fetch(url, { ...options, signal: ctrl.signal });
  return (typeof readBody === 'function' ? response.then(readBody) : response)
    .finally(() => clearTimeout(tid));
}

function buildGsheetActionUrl(action, params, targetUrl) {
  const baseUrl = String(targetUrl || GSHEET_API_URL || '').trim();
  if (!baseUrl || !action) return '';
  const q = new URLSearchParams();
  q.set('action', action);
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return;
    q.set(k, String(v));
  });
  return `${baseUrl}?${q.toString()}`;
}

async function requestJsonWithPolicy(url, opts) {
  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true)
    return { status:'error', errorCode:'OWNER_OPERATING_READ_ONLY', message:'독립 운영 조회 모드에서 기존 GAS 요청을 보내지 않습니다.' };
  if (!url) return null;
  const o = opts || {};
  const timeoutMs = Number.isFinite(o.timeoutMs) ? Math.max(1000, o.timeoutMs) : 15000;
  const retry = Number.isFinite(o.retry) ? Math.max(0, o.retry) : 0;
  const delayMs = Number.isFinite(o.delayMs) ? Math.max(0, o.delayMs) : 180;
  const fetchOptions = o.fetchOptions || {};
  let lastError = null;
  const startedAt = Date.now();
  for (let i = 0; i <= retry; i++) {
    try {
      const parse = async res => {
        if (!res.ok) {
          const error = new Error(`HTTP ${res.status}`);
          error.errorCode = res.status === 401 ? 'HTTP_401'
            : res.status === 403 ? 'HTTP_403'
            : res.status === 429 ? 'HTTP_429' : 'SERVER_ERROR';
          throw error;
        }
        try { return await res.json(); } catch (error) {
          if (error.name !== 'AbortError') error.errorCode = 'INVALID_RESPONSE';
          throw error;
        }
      };
      const body = o.waitForBody === true
        ? await fetchWithTimeout(url, timeoutMs, fetchOptions, parse)
        : await parse(await fetchWithTimeout(url, timeoutMs, fetchOptions));
      _recordLookupPerf('network.' + (o.action || 'unknown'), Date.now() - startedAt,
        body?.status === 'error' ? 'error' : 'ok');
      if (o.targetUrl && body?.legacyReadOnly===true) _issue734LegacyReadTargets_.add(o.targetUrl);
      // Keep this fence for the lifetime of the page. Reload after owner rollback.
      return body;
    } catch (error) {
      lastError = error;
      // Retrying authentication denials or a rate-limit response after only
      // 180ms duplicates GAS requests without fixing the underlying cause.
      // Keep the existing retry policy for transient timeouts/5xx failures.
      if (['HTTP_401', 'HTTP_403', 'HTTP_429'].includes(error?.errorCode)) break;
      if (i < retry) await new Promise(r => setTimeout(r, delayMs));
    }
  }
  _recordLookupPerf('network.' + (o.action || 'unknown'), Date.now() - startedAt, 'error');
  if (o.preserveError) {
    const errorCode = lastError?.name === 'AbortError' ? 'CLIENT_TIMEOUT' : (lastError?.errorCode || 'SERVER_ERROR');
    const reason = errorCode === 'CLIENT_TIMEOUT' ? `요청 timeout (${timeoutMs}ms)` : `${errorCode === 'INVALID_RESPONSE' ? '응답 파싱' : '네트워크/서버'} 오류`;
    return { status: 'error', errorCode, message: reason, elapsedMs: Date.now() - startedAt, action: o.action || '' };
  }
  return null;
}

const _issue734LegacyReadTargets_ = new Set();
function _issue734LegacyReadPolicy_(p,method){
  if(!p||typeof p.action!=="string")return false;
  if(p.action==="getPortfolioSyncReceipt")return method==="POST"&&p.kind==="syncTradesV2"&&String(p.tradeLedgerProtocolVersion)==="2";
  if(p.action==="getPrices")return typeof p.codes==="string"&&p.codes.trim()!==""&&(p.persist===undefined||p.persist===""||p.persist==="0");
  return ["getBootstrap","getSettings","getCodeList","getCodeListReadOnly","getTrades","getHoldings","getPriceHistory","getHistory","getHistoryDetail","getHistorySource","getHistorySourceDetail","getExchangeRateHistory","getDividendSettings","getRealEstateSettings","getFundUnits"].indexOf(p.action)>=0;
}
async function requestGsheetActionJson(action, params, opts) {
  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true)
    return { status:'error', errorCode:'OWNER_OPERATING_READ_ONLY', message:'독립 운영 조회 모드에서 기존 GAS 요청을 보내지 않습니다.' };
  const o = opts || {};
  const targetUrl = String(o.targetUrl || GSHEET_API_URL || '').trim();
  if (_issue734LegacyReadTargets_.has(targetUrl) && !_issue734LegacyReadPolicy_({...params,action}, (getGsheetAccessToken()?'POST':'GET'))) return {status:'error',errorCode:'LEGACY_READ_ONLY',message:'기존 저장소 읽기 전용',legacyReadOnly:true};
  const accessToken = String(lsGet('gsheet_access_token', '') || '').trim();
  if (accessToken) return requestGsheetFormJson(action, params, { ...o, targetUrl });
  const url = buildGsheetActionUrl(action, params, targetUrl);
  return requestJsonWithPolicy(url, { ...o, action, targetUrl });
}

async function requestGsheetFormJson(action, params, opts) {
  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true)
    return { status:'error', errorCode:'OWNER_OPERATING_READ_ONLY', message:'독립 운영 조회 모드에서 기존 GAS 요청을 보내지 않습니다.' };
  const o = opts || {};
  const targetUrl = String(o.targetUrl || GSHEET_API_URL || '').trim();
  if (_issue734LegacyReadTargets_.has(targetUrl) && !_issue734LegacyReadPolicy_({...params,action}, "POST")) return {status:'error',errorCode:'LEGACY_READ_ONLY',message:'기존 저장소 읽기 전용',legacyReadOnly:true};
  if (!targetUrl || !action) return null;
  const form = new URLSearchParams();
  form.set('action', action);
  // A candidate token must be verified with a read-only GAS action BEFORE
  // replacing the browser's current credential. Never log or persist probes.
  const accessToken = Object.prototype.hasOwnProperty.call(o, 'accessTokenOverride')
    ? String(o.accessTokenOverride || '').trim()
    : getGsheetAccessToken();
  if (accessToken) form.set('accessToken', accessToken);
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return;
    form.set(k, String(v));
  });
  const fetchOptions = {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    ...(o.fetchOptions || {}),
  };
  return requestJsonWithPolicy(targetUrl, { ...o, action, fetchOptions, targetUrl });
}

function saveGsheetUrl(url) {
  const normalized = String(url || '').trim();
  if (normalized !== String(GSHEET_API_URL || '').trim()) {
    GSHEET_CONNECTION_GENERATION += 1;
    _gsPortfolioRestoreRequired = true;
    _gsBootRestored = false;
    if (typeof _gsCodeMasterSourceIdentity !== 'undefined') _gsCodeMasterSourceIdentity = '';
    _gsBootPromise = null;
  }
  GSHEET_API_URL = normalized;
  lsSave(GSHEET_KEY, GSHEET_API_URL);
}

function getGsheetAccessToken() {
  return String(lsGet('gsheet_access_token', '') || '').trim();
}

function saveGsheetAccessToken(token) {
  const normalized = String(token || '').trim();
  const previous = getGsheetAccessToken();
  if (normalized === previous) return normalized;
  if (normalized) lsSave('gsheet_access_token', normalized);
  else lsRemove('gsheet_access_token');
  // Credentials are part of connection identity. Invalidate in-flight reads
  // and require authoritative Settings + trades + holdings revalidation before
  // price polling or any financial write is permitted on this device.
  GSHEET_CONNECTION_GENERATION += 1;
  _gsPortfolioRestoreRequired = !!String(GSHEET_API_URL || '').trim();
  _gsBootRestored = false;
  _gsCodeMasterSourceIdentity = '';
  _gsBootPromise = null;
  _gsSettingsLoadFailure = null;
  return normalized;
}
