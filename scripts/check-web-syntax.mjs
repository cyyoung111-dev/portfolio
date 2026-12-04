import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const repoRoot = process.cwd();
const webRoot = path.join(repoRoot, 'src/web');

function collectJs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectJs(full, out);
    else if (ent.isFile() && ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const files = collectJs(webRoot).sort();
if (files.length === 0) {
  console.error('❌ No JS files found under src/web');
  process.exit(1);
}

let failed = false;
for (const file of files) {
  try {
    execFileSync('node', ['--check', file], { stdio: 'ignore' });
  } catch {
    failed = true;
    const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
    console.error(`❌ Syntax check failed: ${rel}`);
  }
}

if (failed) {
  process.exit(1);
}

const dividendSource = fs.readFileSync(path.join(webRoot, 'features/dividend/mgmt_div.js'), 'utf8');
if (!dividendSource.includes('await loadDividendSettings()')
    || !dividendSource.includes("String(data?.source || '').toUpperCase() === 'SEIBRO'")
    || !dividendSource.includes('_getLegacyDividendFetchItems()')
    || !dividendSource.includes("'refreshEtfDividends'")
    || !dividendSource.includes('await _refreshSeibroEtfDividends(false)')
    || !dividendSource.includes('await _refreshSeibroEtfDividends(true)')) {
  console.error('❌ 배당 탭은 GAS의 SEIBro ETF 이력을 먼저 복원하고 기존 API 덮어쓰기를 차단해야 합니다.');
  process.exit(1);
}

const dividendViewSource = fs.readFileSync(path.join(webRoot, 'views/views_div_asset.js'), 'utf8');
if (!dividendViewSource.includes('_formatDividendChartManwon(v)')
    || !dividendViewSource.includes('_sortDividendMatrixRows(divRows)')
    || !dividendViewSource.includes("renderGroup('주식', groups.stocks")
    || !dividendViewSource.includes("renderGroup('ETF', groups.etfs")
    || !dividendViewSource.includes('Number(b.annualDiv || 0) - Number(a.annualDiv || 0)')) {
  console.error('❌ 배당 그래프 만원 표기 또는 주식/ETF 그룹별 연간금액 내림차순 표시가 누락됐습니다.');
  process.exit(1);
}

const historyBenchmarkSource = fs.readFileSync(path.join(webRoot, 'views/views_history_benchmark.js'), 'utf8');
if (!historyBenchmarkSource.includes("'getBenchmarks'")
    || !historyBenchmarkSource.includes("benchmarks: types.join(',')")
    || !historyBenchmarkSource.includes('{ timeoutMs: 45000, retry: 0 }')) {
  console.error('❌ 손익 그래프 비교지수는 단일 GAS 요청으로 일괄 조회해야 합니다.');
  process.exit(1);
}

const tabSyncSource = fs.readFileSync(path.join(webRoot, 'features/settings/settings_tabsync.js'), 'utf8');
const baseCssSource = fs.readFileSync(path.join(webRoot, 'styles/base.css'), 'utf8');
const dividendCssSource = fs.readFileSync(path.join(webRoot, 'styles/pages/dividend.css'), 'utf8');
const indexSource = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');
const themeSource = fs.readFileSync(path.join(webRoot, 'shared/theme.js'), 'utf8');
const tabSettingsSource = fs.readFileSync(path.join(webRoot, 'views/views_system_tabsettings.js'), 'utf8');
const historyRenderSource = fs.readFileSync(path.join(webRoot, 'views/views_history_render.js'), 'utf8');
const historyPipelineSource = fs.readFileSync(path.join(webRoot, 'views/views_history_pipeline.js'), 'utf8');
const historyStateSource = fs.readFileSync(path.join(webRoot, 'views/views_history_state.js'), 'utf8');
const historyUtilsSource = fs.readFileSync(path.join(webRoot, 'views/views_history_utils.js'), 'utf8');
const portfolioSource = fs.readFileSync(path.join(webRoot, 'views/views_portfolio.js'), 'utf8');
const planSource = fs.readdirSync(path.join(webRoot, 'views')).filter(name => /^views_plan(?:_[a-z]+)?\.js$/.test(name)).map(name => fs.readFileSync(path.join(webRoot, 'views', name), 'utf8')).join('\n');
const systemSource = fs.readFileSync(path.join(webRoot, 'views/views_system.js'), 'utf8');
if (!dividendSource.includes("_setDividendLinkState('syncing'")
    || !dividendSource.includes('_refreshSeibroEtfDividends(true)')
    || !dividendViewSource.includes('id="dividendLinkStatus"')
    || !dividendViewSource.includes('📥 외부 배당 조회·저장')
    || !dividendViewSource.includes('☁️ 서버 저장본 불러오기')
    || !dividendViewSource.includes('화면 배당 데이터 최근 갱신')
    || !tabSyncSource.includes("heading: '배당 저장본', action: '서버 저장본 불러오기'")
    || !tabSyncSource.includes('const loaded = await loadDividendSettings()')) {
  console.error('❌ 배당 갱신 시각 또는 외부 갱신/GAS 복원 상태의 역할 구분이 누락됐습니다.');
  process.exit(1);
}

if (!historyRenderSource.includes('id="histDetailDate"')
    || !historyRenderSource.includes('상단 기준일과 무관하게 거래·가격·NAV·환율 원자료로 평가합니다.')
    || !historyPipelineSource.includes('function _renderHistoryDateDetail(')
    || !historyPipelineSource.includes('평가 가능한 원자료 손익이 없습니다.')) {
  console.error('❌ 특정일 손익 스냅샷 조회 UI 또는 데이터 없음 안내가 누락됐습니다.');
  process.exit(1);
}

if (!historyPipelineSource.includes("_historyRequestJson('getHistorySourceDetail'")
    || !historyPipelineSource.includes('<th>종목코드</th>')
    || !historyPipelineSource.includes('<th class="num">매입단가</th>')
    || !historyPipelineSource.includes('<th class="num">평가단가</th>')
    || !historyPipelineSource.includes('<th class="num">수익률</th>')) {
  console.error('❌ 특정일 손익의 종목별 코드·매입/평가단가·수익률 상세 표가 누락됐습니다.');
  process.exit(1);
}

if (!historyPipelineSource.includes('dates: [date]')
    || !historyPipelineSource.includes('화면에서 사유 확인')
    || !historyPipelineSource.includes('repairInProgress = false')) {
  console.error('❌ 누락 스냅샷은 날짜별로 복구하고 실패 사유와 버튼 상태를 화면에 남겨야 합니다.');
  process.exit(1);
}

const historyChartSource = fs.readFileSync(path.join(webRoot, 'views/views_history.js'), 'utf8');
if (!historyChartSource.includes('const portfolioDelta =')
    || !historyChartSource.includes('나의 손익 변화')
    || !historyChartSource.includes('현금흐름 반영 MDD 구간:')
    || !historyChartSource.includes('_buildCashflowAdjustedReturnIndex(')) {
  console.error('❌ 나의 손익 변화율과 MDD를 비교지수와 같은 형식으로 표시해야 합니다.');
  process.exit(1);
}
if (!historyRenderSource.includes('id="histModeDay"')
    || !historyPipelineSource.includes('_selectHistorySnapshots(snapshots, mode)')
    || !historyUtilsSource.includes("if (mode === 'day')")
    || !historyUtilsSource.includes("if (mode === 'week')")
    || !historyUtilsSource.includes("if (mode === 'month')")
    || !historyChartSource.includes('slice(0, 10)')
    || !historyChartSource.includes("extremeCard('최고 평가액'")
    || !historyChartSource.includes("extremeCard('최저 평가액'")
    || !historyChartSource.includes('hist-extreme-grid')
    || !historyChartSource.includes('hist-extreme-details')
    || !historyChartSource.includes('최근 스냅샷 (최대 10일 · 일별 기준)')) {
  console.error('❌ 일별 손익 그래프와 평가금액 고점·저점 및 최근 10일 스냅샷 표시가 누락됐습니다.');
  process.exit(1);
}
const eventDelegationSource = fs.readFileSync(path.join(webRoot, 'app/event_delegation.js'), 'utf8');
if (!historyRenderSource.includes('data-history-action="benchmark"')
    || !eventDelegationSource.includes("action === 'benchmark'")
    || !eventDelegationSource.includes('_toggleHistBenchmark(type)')
    || !historyPipelineSource.includes('requestId !== __histState.loadRequestId')) {
  console.error('❌ 비교지수 복수선택 위임 또는 연속 선택 요청의 최신 결과 보호가 누락됐습니다.');
  process.exit(1);
}
if (!historyRenderSource.includes('id="btn-history-query"')
    || historyRenderSource.includes('id="btn-history-refresh"')
    || historyRenderSource.includes('addEventListener(\'change\', loadHistoryChart)')
    || !historyRenderSource.includes("'query_ready'")
    || !historyRenderSource.includes('data-history-action="query"')
    || historyRenderSource.includes("$el('btn-history-query')?.addEventListener('click', loadHistoryChart)")
    || !eventDelegationSource.includes("action === 'query'")
    || !eventDelegationSource.includes("if (typeof loadHistoryChart === 'function') loadHistoryChart();")
    || !historyStateSource.includes('function _invalidateHistoryLoad()')
    || !historyStateSource.includes("queryBtn.removeAttribute('aria-busy')")
    || historyStateSource.includes('_applyHistModeUI(_getHistMode());\n  loadHistoryChart();')
    || historyPipelineSource.includes('if (__histState.detailDate) await _loadHistoryDateItems')) {
  console.error('❌ 손익 그래프는 조건 변경이 아닌 조회 버튼으로만 요청하고 특정일 상세 요청과 분리해야 합니다.');
  process.exit(1);
}
if (!historyPipelineSource.includes("label.textContent = '조회 중'")
    || !historyPipelineSource.includes("step: 1, total: 2")
    || !historyPipelineSource.includes('step: 2')
    || !historyPipelineSource.includes("label.textContent = '조회'")
    || !historyPipelineSource.includes("queryBtn.setAttribute('aria-busy', 'true')")) {
  console.error('❌ 손익 조회 버튼의 실행 연결 또는 단계별 진행 상태 표시가 누락됐습니다.');
  process.exit(1);
}
if (!historyPipelineSource.includes('portfolioSnapshots: portfolioRangeSnapshots')
    || !historyPipelineSource.includes('snapshot.date >= graphStartDate')
    || !historyPipelineSource.includes('snapshot.date <= graphEndDate')) {
  console.error('❌ 포트폴리오 MDD는 그래프 시작·종료 사이의 일별 스냅샷을 유지해야 합니다.');
  process.exit(1);
}
if (historyPipelineSource.indexOf('const resultHtml = repairResult') > historyPipelineSource.indexOf('if (!missing.length)')) {
  console.error('❌ 누락이 모두 복구된 뒤에도 성공 결과를 표시해야 합니다.');
  process.exit(1);
}

const historyUtilsContext = { fmtDateDot: value => String(value || '') };
vm.runInNewContext(`${historyUtilsSource}\n` +
  `globalThis.__dateKey = _histDateKey; globalThis.__normalizeHistDate = _normalizeHistDate; globalThis.__returnIndex = _buildCashflowAdjustedReturnIndex;`, historyUtilsContext);
if (historyUtilsContext.__dateKey('2026.06.19') !== '2026-06-19'
    || historyUtilsContext.__dateKey('2026-06-19') !== '2026-06-19'
    || historyUtilsContext.__dateKey('2026/6/19') !== '2026-06-19'
    || historyUtilsContext.__dateKey('2026.6.19') !== '2026-06-19'
    || historyUtilsContext.__dateKey('2026-06-19T16:00:00') !== '2026-06-19'
    || historyUtilsContext.__dateKey('2026/02/30') !== ''
    || historyUtilsContext.__dateKey('2026-02-31') !== ''
    || historyUtilsContext.__dateKey('2026-13-01') !== '') {
  console.error('❌ 과거 거래일/조회 날짜의 ISO 정규화·실제 달력 유효성 검사 실패');
  process.exit(1);
}
// History Snapshot display dates must match canonical trade day across PC
// and Android, not browser-local Date parsing or invalid calendar rollover.
for (const [input, expected] of [
  ['2026/1/2', '2026-01-02'],
  ['2026.1.2', '2026-01-02'],
  ['2026-01-02', '2026-01-02'],
  ['2026-02-28', '2026-02-28'],
  ['2026/02/30', ''],
  ['2026-02-30', ''],
  ['2026.2.30', ''],
  ['2026-13-01', ''],
  ['2026-04-31', ''],
  ['2026-11-04T15:50:00Z', '2026-11-04'],
  ['not-a-date', '']
]) {
  if (historyUtilsContext.__normalizeHistDate(input) !== expected) {
    console.error('❌ 스냅샷/거래일 표기가 달력·ISO 규칙과 불일치:', input);
    process.exit(1);
  }
}
const kstDate = new Date('2026-11-04T15:50:00Z');
const dayBeforeKst = new Date('2026-11-04T14:50:00Z');
if (historyUtilsContext.__normalizeHistDate(kstDate) !== '2026-11-05'
    || historyUtilsContext.__normalizeHistDate(dayBeforeKst) !== '2026-11-04'
    || historyUtilsContext.__normalizeHistDate(new Date('invalid')) !== '') {
  console.error('❌ Date 객체 조회는 PC·모바일 기기시간대가 아닌 KST 기준으로 정규화해야 합니다.');
  process.exit(1);
}
const cashflowAdjusted = historyUtilsContext.__returnIndex([
  { date: '2026-01-01', evalAmt: 200 },
  { date: '2026-01-02', evalAmt: 1100 },
], [{ date: '2026-01-02', tradeType: 'buy', qty: 1, price: 900 }]);
if (cashflowAdjusted.length !== 2 || Math.abs(cashflowAdjusted[1].returnIndex - 100) > 1e-9) {
  console.error('❌ 추가 매수 현금흐름이 포트폴리오 수익률로 계산됐습니다.');
  process.exit(1);
}

// Before the ISO bulk-import fix, transactions could contain slash or
// non-padded dates. Missing the buy date would falsely show 450% gain.
for (const legacyDate of ['2026/1/2', '2026.1.2', '2026-1-2']) {
  const legacyIndex = historyUtilsContext.__returnIndex([
    { date: '2026-01-01', evalAmt: 200 },
    { date: '2026-01-02', evalAmt: 1100 },
  ], [{ date: legacyDate, tradeType: 'buy', qty: 1, price: 900 }]);
  if (legacyIndex.length !== 2 || Math.abs(legacyIndex[1].returnIndex - 100) > 1e-9) {
    console.error('❌ 과거 날짜 형식의 추가 매수를 수익으로 잘못 계산했습니다:', legacyDate);
    process.exit(1);
  }
}
const planCashflowRenderCount = (planSource.match(/panel\('overview', _buildPlanCashflowOverview\(\)\)/g) || []).length;
if (portfolioSource.includes('function _buildPortfolioDividendSummary()')
    || portfolioSource.includes('포트폴리오 배당·은퇴 현황')
    || portfolioSource.includes('주담대 상환스케줄')
    || !portfolioSource.includes('data-view-section="acct"')
    || planCashflowRenderCount !== 1
    || (planSource.match(/data-plan-section="cashflow"/g) || []).length !== 1
    || !planSource.includes('area.replaceChildren(template.content)')
    || planSource.includes('function _removeDuplicatePlanSections(area)')
    || !planSource.includes('function _buildPlanCashflowOverview()')
    || !planSource.includes('포트폴리오 배당·은퇴 현황')
    || !planSource.includes('주담대 상환스케줄')
    || !planSource.includes('class="plan-subtabs"')
    || !planSource.includes('배당 생활비 충당률은 상단')
    || !planSource.includes("book_append_sheet(wb, ws6, '배당 현황')")
    || !planSource.includes("book_append_sheet(wb, ws7, '은퇴 계획')")
    || !planSource.includes('data-plan-action="open-property"')) {
  console.error('❌ 계좌별 요약 제거 또는 투자계획의 단일 배당·은퇴·주담대 현황 구성이 잘못됐습니다.');
  process.exit(1);
}

if (!systemSource.includes('area.dataset.renderedView === currentView')
    || !systemSource.includes('area.dataset.renderedView = currentView')) {
  console.error('❌ 탭 캐시가 현재 DOM의 뷰 소유권을 확인하거나 기록하지 않습니다.');
  process.exit(1);
}

if (!tabSettingsSource.includes('function _moveTabOrderItem(')
    || !tabSettingsSource.includes("body.onclick = function(event)")
    || !tabSettingsSource.includes("event.stopPropagation()")
    || !tabSettingsSource.includes("if (action === 'move') moveTab")) {
  console.error('❌ 탭 순서 화살표는 설정 패널 내부 클릭 처리와 순서 이동 헬퍼를 사용해야 합니다.');
  process.exit(1);
}

if (!indexSource.includes('id="settingsTabBtn_tab"')
    || !indexSource.includes('id="settingsTabBtn_theme"')
    || !indexSource.includes('id="settingsTabBtn_font"')
    || !indexSource.includes('id="settingsPanel_font"')
    || !indexSource.includes('id="fontSettingsBody"')
    || !themeSource.includes("const panels = ['tab', 'theme', 'font']")
    || !themeSource.includes("if (tab === 'font')")
    || /\$\{_buildFontSelectorHTML\(\)\}/.test(themeSource.slice(themeSource.indexOf('function _buildThemeSelectorHTML'), themeSource.indexOf('function _renderThemeButtons')))) {
  console.error('❌ 설정은 탭 순서·테마·글꼴의 독립된 세 패널로 표시되어야 합니다.');
  process.exit(1);
}

if (!dividendViewSource.includes('class="div-link-panel"')
    || !dividendViewSource.includes('class="div-link-actions"')
    || !dividendViewSource.includes('class="div-month-chart-scroll"')
    || !dividendCssSource.includes('@media(max-width:600px)')
    || !dividendCssSource.includes('.div-month-chart{min-width:620px}')
    || !dividendCssSource.includes('.div-link-actions{width:100%;display:grid!important;grid-template-columns:1fr 1fr')) {
  console.error('❌ 배당 탭 모바일 버튼 배치 또는 월별 그래프 가로 스크롤 최적화가 누락됐습니다.');
  process.exit(1);
}

console.log(`✅ Syntax check passed (${files.length} files)`);

// Run actual tab-sync handlers with stubs only. The UI must tell users which
// direction each operation runs in without issuing an additional remote call.
{
  const { default: assert } = await import('node:assert/strict');
  const calls = [];
  const settingReads = [];
  const context = vm.createContext({
    GSHEET_API_URL: 'https://example.invalid', TAB_SYNC_STATUS: {}, TAB_SYNC_BUSY: {},
    TAB_SYNC_STATUS_KEY: 'test', _gsBootRestored: true, _gsPortfolioRestoreRequired: false,
    rawTrades: [{}], rawHoldings: [{}], EDITABLE_PRICES: [{}], currentView: 'other',
    $el: () => null, lsSave() {},
    showToast: (message, type) => calls.push([message, type]),
    loadDividendSettings: async () => (calls.push('read-dividend'), true),
    loadSettings: async (_, opts) => (settingReads.push(opts?.forcePortfolioRestore), true),
    persistRealEstateSettings: async () => (calls.push('write-property'), true),
    saveSettings: async () => (calls.push('write-settings'), true),
    syncCodesToGsheet: async () => (calls.push('write-codes'), { status: 'ok' }),
    syncHoldingsToGsheet: async () => (calls.push('write-holdings'), { status: 'ok' }),
    syncTradesToGsheet: async () => (calls.push('write-trades'), { status: 'ok' })
  });
  vm.runInContext(tabSyncSource, context);
  for (const [tab, text] of [
    ['div', '서버 저장본 불러오기'], ['trades', '서버 거래원장 불러오기'],
    ['asset', '부동산 설정 서버에 저장'], ['stocks', '종목·보유 동기화']
  ]) {
    assert.ok(context.renderTabSyncPanel(tab).includes('>' + text + '</button>'));
  }
  await context.manualSyncByTab('div');
  await context.manualSyncByTab('trades');
  await context.manualSyncByTab('asset');
  // Replace only the legacy connection verification with an isolated fixture.
  context._manualStockSyncV2ReadGuard = async () => true;
  await context.manualSyncByTab('stocks');
  assert.deepEqual(calls, [
    'read-dividend', ['배당 서버 저장본 반영 확인', 'ok'],
    ['서버 원장 반영 확인 · 거래 1건 · 보유 1건', 'ok'],
    'write-property', ['부동산 설정 서버 저장 확인', 'ok'],
    'write-settings', 'write-codes', 'write-holdings', 'write-trades',
    ['종목·보유 및 거래 서버 저장 확인', 'ok']
  ]);
  assert.deepEqual(settingReads, [true]);
  context._gsBootRestored = false;
  await context.manualSyncByTab('stocks');
  assert.deepEqual(settingReads, [true, true]);
  assert.deepEqual(calls.at(-1), ['서버 포트폴리오 불러오기 확인', 'ok']);
  context.persistRealEstateSettings = async () => false;
  context._gsBootRestored = true;
  await context.manualSyncByTab('asset');
  assert.deepEqual(calls.at(-1), ['부동산 설정 서버에 저장 미확인', 'error']);
  const priceEditorSource = fs.readFileSync(path.join(webRoot, 'features/management/mgmt_editor.js'), 'utf8');
  const applyPrices = priceEditorSource.slice(priceEditorSource.indexOf('async function applyPrices()'));
  assert.match(applyPrices, /'서버 저장 확인 중' : '서버 미연동'/);
  assert.doesNotMatch(applyPrices, /저장 완료|업데이트 완료/);
  assert.match(priceEditorSource.slice(0, priceEditorSource.indexOf('async function applyPrices()')), /가격 서버 저장 확인/);
  console.log('PASS: tab-sync direction, single success toast, unconfirmed write and local/remote price wording');
}
