import {isolateGasBusinessLogic} from './gas-business-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';

const gas = isolateGasBusinessLogic(fs.readFileSync('src/gas/apps_script.gs', 'utf8'));
const web = fs.readFileSync('src/web/views/views_history_state.js', 'utf8');
const ui = fs.readFileSync('src/web/core/core_ui.js', 'utf8');
const history = fs.readFileSync('src/web/views/views_history.js', 'utf8');
const pipeline = fs.readFileSync('src/web/views/views_history_pipeline.js', 'utf8');
const html = fs.readFileSync('src/web/index.html', 'utf8');
const sync = fs.readFileSync('src/web/features/settings/settings_sync.js', 'utf8');
const portfolioData = fs.readFileSync('src/web/domain/portfolio/data.js', 'utf8');
const settings = fs.readFileSync('src/web/features/settings/settings.js', 'utf8');
const settingsFetch = fs.readFileSync('src/web/features/settings/settings_fetch.js', 'utf8');
const tabSync = fs.readFileSync('src/web/features/settings/settings_tabsync.js', 'utf8');
const tradesView = fs.readFileSync('src/web/views/views_trades.js', 'utf8');

function holdingsAtDate(rows, date) {
  const map = {};
  for (const row of rows) {
    const [rowDate, type, , name, code, rawQty, rawPrice, assetType, , rawRatio] = row;
    if (!rowDate || rowDate > date || !name) continue;
    const qty = Number(rawQty) || 0;
    const price = Number(rawPrice) || 0;
    const ratio = Number(rawRatio) || 0;
    map[name] ||= { name, code, qty: 0, costAmt: 0, assetType: assetType || '주식' };
    const position = map[name];
    if (type === 'buy') {
      position.qty += qty;
      position.costAmt += qty * price;
    } else if (type === 'sell') {
      const sold = Math.min(qty, position.qty);
      const avg = position.qty > 0 ? position.costAmt / position.qty : 0;
      position.qty -= sold;
      position.costAmt -= sold * avg;
    } else if (type === 'split' && ratio > 0) {
      position.qty *= ratio;
    } else if (type === 'reverse_split' && ratio > 0) {
      position.qty /= ratio;
    }
    if (position.qty < 0.0001) { position.qty = 0; position.costAmt = 0; }
  }
  return Object.fromEntries(Object.entries(map).filter(([, p]) => p.qty > 0.0001));
}

// 과거일 수량, 매도 후 과거 오염 방지, 전량매도 후 0, 분할·병합 원가 불변
const trades = [
  ['2026-01-02', 'buy', 'A', '삼성전자', '005930', 10, 100, '주식', '', ''],
  ['2026-01-05', 'split', 'A', '삼성전자', '005930', 10, 0, '주식', '', 2],
  ['2026-01-07', 'sell', 'A', '삼성전자', '005930', 5, 0, '주식', '', ''],
];
assert.equal(holdingsAtDate(trades, '2026-01-03').삼성전자.qty, 10);
assert.equal(holdingsAtDate(trades, '2026-01-06').삼성전자.qty, 20);
assert.equal(holdingsAtDate(trades, '2026-01-08').삼성전자.qty, 15);
assert.equal(holdingsAtDate(trades, '2026-01-08').삼성전자.costAmt, 750);
assert.deepEqual(holdingsAtDate([...trades, ['2026-01-09', 'sell', 'A', '삼성전자', '005930', 15, 0, '주식', '', '']], '2026-01-10'), {});
const reverse = holdingsAtDate([...trades, ['2026-01-09', 'reverse_split', 'A', '삼성전자', '005930', 15, 0, '주식', '', 3]], '2026-01-10').삼성전자;
assert.equal(reverse.qty, 5);
assert.equal(reverse.costAmt, 750);

// 과거 일반 종목 매수수량 정정은 같은 평가단가에서 평가금액까지 즉시 달라져야 합니다.
const originalPast = holdingsAtDate(trades, '2026-01-03').삼성전자;
const correctedPastTrades = trades.map(row => row[0] === '2026-01-02' && row[4] === '005930'
  ? [row[0], row[1], row[2], row[3], row[4], 12, row[6], row[7], row[8], row[9]] : row);
const correctedPast = holdingsAtDate(correctedPastTrades, '2026-01-03').삼성전자;
assert.equal(originalPast.qty, 10);
assert.equal(correctedPast.qty, 12,'과거 거래수량 정정 반영');
// 가격·환율이 확정되지 않으면 기존 Snapshot을 덮지 않는 정책 모델
function buildValue(position, close, fx = 1) {
  if (!(close > 0) || !(fx > 0)) return null;
  const evalAmt = Math.round(position.qty * close * fx);
  return { evalAmt, pnl: evalAmt - position.costAmt };
}
const position = { qty: 2, costAmt: 1000 };
assert.deepEqual(buildValue(originalPast, 700), { evalAmt: 7000, pnl: 6000 },'정정 전 과거 평가금액');
assert.deepEqual(buildValue(correctedPast, 700), { evalAmt: 8400, pnl: 7200 },'수량 10→12 정정 후 과거 평가금액 자동 재계산');
assert.equal(buildValue(position, 0), null);
assert.equal(buildValue(position, 100, 0), null);
assert.deepEqual(buildValue(position, 700), { evalAmt: 1400, pnl: 400 });

// 주말·휴장일 carry-forward와 미래 가격 차단 모델
const confirmed = [{ date: '2026-01-07', price: 700 }, { date: '2026-01-09', price: 720 }];
const carry = confirmed.filter(x => x.date < '2026-01-10').at(-1);
assert.equal(carry.price, 720);
assert.equal(confirmed.filter(x => x.date <= '2026-01-06').at(-1)?.price, undefined);

// 구현 계약: Snapshot은 원자료만 읽고, persist=false는 Snapshot 저장 경로를 타지 않는다.
assert.match(gas, /function _currentNonTradeSnapshotHoldingNames\(ss\)[\s\S]*assetType !== 'TDF'[\s\S]*assetType !== '펀드'[\s\S]*_readSettingsMap\(ss\)[\s\S]*settings\.EDITABLE_PRICES[\s\S]*settings\.fundDirect/,
  '현재 보유뿐 아니라 Settings master에 남은 과거 코드 없는 TDF/펀드도 거래원장 밖 비거래 보유로 식별');
assert.match(gas, /function _preserveCurrentNonTradeSnapshotRows\(existingRows, expectedRows, nonTradeNames\)[\s\S]*out\.push\(row\)/,
  '거래기반 Snapshot 재생성은 기존 비거래 직접펀드 행을 삭제하지 않고 보존');
assert.match(gas, /var currentNonTradeHoldingNames = _currentNonTradeSnapshotHoldingNames\(ss\)[\s\S]*rows = _preserveCurrentNonTradeSnapshotRows\(existing, rows, currentNonTradeHoldingNames\)/,
  '일별 재생성 경로에 비거래 직접펀드 보존을 적용');
assert.match(gas, /function rebuildDailySnapshots\(fromStr, toStr, options\)/);
assert.match(gas, /function _collectDailySnapshotDates\(ss, fromDate, toDate, options\)/);
assert.match(gas, /function _getHistoricalExchangeRates\(ss, currencies, dateStr\)/);
assert.match(gas, /function _getFundEvaluationAtDate\(ss, code, dateStr\)/);
assert.match(gas, /getRange\(2, 1, tradeSh\.getLastRow\(\) - 1, Math\.min\(11, tradeSh\.getLastColumn\(\)\)\)/);
assert.match(gas, /var ratio = parseFloat\(row\[9\]\) \|\| 0/);
assert.match(gas, /if \(throwOnError\) \{\s*var invalid = \[\]/);
assert.match(gas, /확정 원자료 부족으로 기존 Snapshot 보존/);
assert.match(gas, /_getFundEvaluationAtDate\(ss, fundCode, dateStr\)/);
assert.match(gas, /sourceMap\[fundCode\] = \{ src: fundValue\.carried \? 'FUND_NAV_CARRY@' \+ fundValue\.sourceDate : 'FUND_NAV'/);
assert.match(gas, /cachedPayload\.priceLookup\.snapshotCreated = persist && cachedLatestDate/);
const priceBody = gas.slice(gas.indexOf('function handleGetPricesCompat'), gas.indexOf('function _latestDateFromPriceDates'));
assert.doesNotMatch(priceBody, /persists*=s*false/);
assert.match(priceBody, /if \(persist && confirmedPersistDates\.length\) _rebuildSnapshotForDateFromHistory/);
assert.match(gas, /fetchYahooIndexSeries\(key, fromDate, toDate\)/);
assert.doesNotMatch(gas.slice(gas.indexOf('function rebuildDailySnapshots'), gas.indexOf('function _readSnapshotRowsByDate')), /GOOGLEFINANCE\s*\(/);
assert.doesNotMatch(gas.slice(gas.indexOf('function rebuildDailySnapshots'), gas.indexOf('function _readSnapshotRowsByDate')), /fetchExchangeRates\(/);

// 기존 원자료/스냅샷/펀드·배당 시트 보호와 대상 날짜 비교 후 upsert
assert.match(gas, /var existing = _readSnapshotRowsByDate\(ss, date\)/);
assert.match(gas, /var rewritePlan = _snapshotRewritePlan\(ss, date, rows, rebuildFundConfigs\)[\s\S]*rewritePlan\.unsafe\.length[\s\S]*!rewritePlan\.needsRewrite\) unchanged\+\+/);
assert.match(gas, /if \(!rows\.length\)[\s\S]*rewritePlan\.lifecycleRemovedRows > 0[\s\S]*writeSnapshotRows\(ss, date, rewritePlan\.raw, true, null, rebuildFundConfigs\)/, '빈 기대 결과에서도 0좌 lifecycle 제거를 위해 재작성');
assert.match(gas, /var lifecycleRows = _filterSnapshotRowsByFundLifecycle\(rawRows, repairFundConfigs, snapshotDate\)[\s\S]*lifecycleRemovedRows[\s\S]*expected\.length === 0[\s\S]*lifecycleRemovedRows === 0[\s\S]*writeSnapshotRows\(ss, snapshotDate, existing, true, null, repairFundConfigs\)/, '전체 정합성 복구도 expected 0일 때 lifecycle 제거 수행');
assert.match(gas, /catch \(error\) \{\s*\/\/ 원자료 부족/);
assert.match(gas, /function _getHistoricalExchangeRates[\s\S]*?header\[0\] !== '날짜' \|\| header\[1\] !== '통화' \|\| header\[2\] !== '환율'/);
assert.match(gas, /SHEET_ETF_DIVIDENDS/);
assert.match(gas, /FUND_NAV_SHEET, \[0, 4\]/);
assert.match(gas, /addSheetDates\(CONFIG\.SHEET_SNAPSHOT, \[0\]\)/,'기존 Snapshot도 과거 거래 변경 비교 대상에 포함');
assert.match(gas, /affectedFrom = _earliestChangedTradeDate\(previousRows, intendedRows\)/,'거래 추가·수정·삭제 최초 영향일 계산');
assert.match(gas, /rebuildDailySnapshots\(affectedFrom, affectedTo, \{ includeToday: explicitEmptyReset \}\)/,'최초 영향일부터 영향 종료일까지 공통 계산기로 갱신');
assert.match(gas, /function _hasSnapshotHoldingsAtDate\(ss, dateStr\)/,
  '빈 재계산 결과가 실제 무보유인지 거래원장에서 별도 판정');
assert.match(gas.match(/function _hasSnapshotHoldingsAtDate[\s\S]*?\n}/)?.[0] || '', /if \(!tradeSh\) return null;[\s\S]*if \(tradeSh\.getLastRow\(\) < 2\) return false;/,
  '시트 부재(null)와 헤더만 있는 빈 거래원장(false)을 구분');
assert.match(gas, /hasHoldings === true[\s\S]*확정 평가 원자료 부족으로 기존 Snapshot 보존/,
  '보유가 있는데 평가 rows가 비면 성공이 아니라 불완전 재생성으로 기록');
assert.match(gas, /hasHoldings === false[\s\S]*writeSnapshotRows\(ss, date, \[\], true, null, rebuildFundConfigs, true\)/,
  '전량매도 후 빈 포트폴리오는 기존 Snapshot을 명시적으로 비움');
assert.match(gas, /function writeSnapshotRows\(ss, dateStr, newRows, overwrite, manualKeys, lifecycleConfigs, allowEmptyOverwrite\)/,
  '빈 포트폴리오 덮어쓰기는 명시적 플래그에서만 허용');
assert.match(gas.match(/function handleSyncTrades[\s\S]*?\n}/)?.[0] || '', /saveState: 'partial'[\s\S]*followupRequired: true/,
  '거래원장 저장 후 Snapshot 재생성 실패는 partial 상태로 구분');
assert.match(sync, /data\.saveState === 'partial'[\s\S]*일부 반영:[\s\S]*영향기간/,
  '웹 거래동기화도 partial 상태를 사용자에게 명확히 표시');
assert.match(sync, /async function syncTradesToGsheet\(options\)[\s\S]*sourceTrades\.length === 0 && !allowEmpty[\s\S]*return/,
  '초기화되지 않은 빈 거래상태는 원격 거래원장을 삭제하지 않음');
assert.match(sync, /trades\.length === 0 && \(sourceTrades\.length > 0 \|\| !allowEmpty\)/,
  '명시적 빈 원장 권한이 없으면 [] 전송 차단');
assert.match(portfolioData, /PENDING_EMPTY_TRADE_SYNC_KEY = 'pf_v6_pending_empty_trade_sync'[\s\S]*_normalizePendingExplicitEmptyTradeSyncMap[\s\S]*_pendingExplicitEmptyTradeSyncByTarget/,
  '빈 원장 삭제 의도를 target별 map으로 localStorage에서 복원');
assert.match(portfolioData, /function _normalizePendingExplicitEmptyTradeSyncMap\(value\)[\s\S]*const legacy = _normalizePendingExplicitEmptyTradeSync\(value\)[\s\S]*map\[legacy\.target\] = legacy[\s\S]*Object\.values\(value\)/,
  '기존 단일 pending 형식은 target별 map으로 마이그레이션');
assert.match(portfolioData, /function _setPendingExplicitEmptyTradeSync\(value, targetOverride\)[\s\S]*_pendingExplicitEmptyTradeSyncByTarget\[target\][\s\S]*_persistPendingExplicitEmptyTradeSyncMap\(\)/,
  '새 pending은 해당 target entry만 갱신해 다른 연결 삭제 의도를 보존');
assert.match(portfolioData, /function _getPendingExplicitEmptyTradeSync\(targetOverride\)[\s\S]*_pendingExplicitEmptyTradeSyncByTarget\[target\]/,
  'pending 조회는 현재 또는 명시 target에 귀속');
assert.match(portfolioData, /const _portfolioRemoteSyncQueuesByTarget = new Map\(\)[\s\S]*function _queuePortfolioRemoteSync\(target, runner\)[\s\S]*previous\.then\(runner, runner\)/,
  '같은 target의 dirty/pending 원격 쓰기는 단일 queue로 직렬화');
assert.match(portfolioData, /async function _retryPendingExplicitEmptyTradeSync\(options\)[\s\S]*_pendingExplicitEmptyTradeSyncFlightsByTarget\.get\(requestedTarget\)[\s\S]*_queuePortfolioRemoteSync\(requestedTarget[\s\S]*_pendingExplicitEmptyTradeSyncFlightsByTarget\.set/,
  'pending 재시도는 target별 single-flight와 공용 remote-write queue를 사용');
assert.match(portfolioData, /const currentRecoverySignature = \(\) => _portfolioPayloadSignature[\s\S]*for \(let attempt = 0; attempt < 6; attempt\+\+\)[\s\S]*recoveryFundDirect[\s\S]*fundDirectOverride: recoveryFundDirect[\s\S]*saveSettings\(true, \{[\s\S]*settingsPatch: \{ fundDirect: recoveryFundDirect \}[\s\S]*currentRecoverySignature\(\) !== recoverySignature[\s\S]*continue/,
  'pending 새 거래 복구는 holdings/trades/authoritative fundDirect를 고정 payload로 저장하고 변경 시 최신 상태를 재전송');
assert.match(portfolioData, /holdingsOverride: \[\][\s\S]*fundDirectOverride: pinnedFundDirect[\s\S]*tradesOverride: \[\][\s\S]*saveSettings\(true, \{[\s\S]*settingsPatch: \{ fundDirect: pinnedFundDirect \}/,
  '빈 원장 pending도 holdings/trades와 Settings fundDirect가 모두 성공해야 완료');
assert.match(portfolioData, /_portfolioDirtySignature\(dirty\) === recoverySignature[\s\S]*_clearPortfolioRemoteDirty/,
  'pending 새 거래 복구는 동일 payload dirty만 해제');
assert.match(portfolioData, /emptySignature = _portfolioPayloadSignature\(\[\], \[\], pinnedFundDirect\)[\s\S]*_portfolioDirtySignature\(dirty\) === emptySignature/,
  '빈 원장 pending도 동일 payload dirty만 해제');
assert.match(settings, /let GSHEET_CONNECTION_GENERATION = 0[\s\S]*function isGsheetConnectionCurrent\(target, generation\)/,
  'GSheet 연결 세대로 A→B→A 전환을 구분');
assert.match(settings, /const loadTarget = String\(GSHEET_API_URL[\s\S]*const loadGeneration = getGsheetConnectionGeneration\(\)[\s\S]*isLoadConnectionCurrent[\s\S]*requestGsheetActionJson\('getBootstrap'[\s\S]*targetUrl: loadTarget[\s\S]*if \(!isLoadConnectionCurrent\(\)\) return false/,
  'loadSettings는 시작 target/세대를 고정하고 stale 응답 적용을 중단');
assert.match(portfolioData, /const retryGeneration = typeof getGsheetConnectionGeneration[\s\S]*getGsheetConnectionGeneration\(\) !== retryGeneration[\s\S]*return false/,
  '빈 원장 재시도도 URL 동일성 외 연결 세대 변경을 검사');
assert.match(settings, /const explicitAuthoritativePull = options\?\.forcePortfolioRestore === true[\s\S]*const connectionForcePortfolioRestore = _gsPortfolioRestoreRequired === true[\s\S]*let forcePortfolioRestore = connectionForcePortfolioRestore[\s\S]*explicitAuthoritativePull[\s\S]*if \(forcePortfolioRestore && pendingEmptySyncResolvedAsEmptyAtLoad\)[\s\S]*rawTrades\.length = 0[\s\S]*rawHoldings\.length = 0[\s\S]*const applyForcedPortfolioRestore = forcePortfolioRestore[\s\S]*!pendingEmptySyncResolvedAtLoad[\s\S]*!dirtyPortfolioSyncResolvedAtLoad/,
  '실제 empty pending 성공에서만 메모리 빈 원장을 적용하고 stale preflight 재적용을 막음');
assert.match(settings, /if \(applyForcedPortfolioRestore\) \{[\s\S]*if \(!tradesLoaded \|\| !holdingsLoaded\) return false[\s\S]*rawTrades\.length = 0[\s\S]*else \{[\s\S]*rawHoldings\.length = 0[\s\S]*saveHoldings\(\{ skipGsheet: true \}\)/,
  '강제 원격 복원은 정상 빈 거래·보유 배열도 적용해 이전 로컬 데이터를 제거');
assert.match(tabSync, /tabId === 'trades'[\s\S]*loadSettings\(undefined, \{ forcePortfolioRestore: true \}\)[\s\S]*서버 원장 반영 확인/,
  '거래 탭 재동기화는 로컬 업로드가 아니라 원격 거래·보유 authoritative pull');
assert.doesNotMatch(tabSync, /tabId === 'trades' && rawTrades\.length === 0/,
  '로컬 거래 존재 여부로 거래 재동기화 방향을 바꾸지 않음');
assert.match(settings, /const hasAuthoritativeFundDirect = Object\.prototype\.hasOwnProperty\.call\(s, 'fundDirect'\)[\s\S]*if \(forcePortfolioRestore \|\| hasAuthoritativeFundDirect\)[\s\S]*Object\.keys\(fundDirect\)\.forEach\(k => delete fundDirect\[k\]\)[\s\S]*Object\.assign\(fundDirect, s\.fundDirect\)/,
  'fundDirect 키가 존재하면 빈 객체도 포함해 Settings를 authoritative 상태로 적용');
assert.match(settings, /const bootstrapPortfolioStatus = isBootstrap[\s\S]*bootstrapTradesOk[\s\S]*bootstrapHoldingsOk[\s\S]*status: bootstrapTradesOk \? 'ok' : 'error'[\s\S]*status: bootstrapHoldingsOk \? 'ok' : 'error'/,
  'bootstrap 하위 거래·보유 읽기 성공 여부를 강제 복원 판정에 보존');
assert.match(settings, /let bootstrapTradesOk = bootstrapPortfolioStatus[\s\S]*: !forcePortfolioRestore[\s\S]*let bootstrapHoldingsOk = bootstrapPortfolioStatus[\s\S]*: !forcePortfolioRestore/,
  '구버전 bootstrap의 성공 여부 누락은 연결 변경 강제 복원에서 안전 실패 처리');
assert.match(settings, /if \(portfolioRestorePromise\)[\s\S]*forcedPortfolioRestoreData = await portfolioRestorePromise[\s\S]*preflightTradesOk[\s\S]*preflightHoldingsOk[\s\S]*if \(!preflightTradesOk \|\| !preflightHoldingsOk\) \{\s*return failLoad\(!preflightTradesOk \? 'TRADES_READ_FAILED' : 'HOLDINGS_READ_FAILED'\)/,
  '최초 복원과 연결 변경 강제 복원 모두 설정 전역상태 적용 전에 거래·보유 읽기를 preflight');
assert.match(settings, /if \(!hasAuthoritativeFundDirect && holdingsLoaded\) \{[\s\S]*\['TDF','펀드'\]\.includes\(h\.assetType\)[\s\S]*Object\.prototype\.hasOwnProperty\.call\(fundDirect, h\.name\)[\s\S]*fundDirect\[h\.name\]/,
  'fundDirect 키가 없는 레거시 연결만 holdings의 직접펀드를 보완 복원');
assert.match(settings, /async function loadDividendSettings\(options\)[\s\S]*const targetUrl[\s\S]*const isCurrentLoad[\s\S]*const generation[\s\S]*requestGsheetActionJson\([\s\S]*targetUrl[\s\S]*if \(!isGsheetConnectionCurrent\(targetUrl, generation\)\) return false[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*_applyDivData/,
  '배당 하위 응답은 target/generation과 load epoch를 검증한 뒤에만 전역 상태에 적용');
assert.match(settings, /const loanChanged = typeof syncLoanFromSchedule[\s\S]*if \(loanChanged\) \{[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*persistRealEstateSettings/,
  '부동산 하위 로드의 후속 원격 저장도 stale load epoch에서 실행되지 않음');
assert.match(settings, /const fallbackLoanChanged = typeof syncLoanFromSchedule[\s\S]*persistRealEstateSettings\(true, \{[\s\S]*isCurrentLoad: isLoadConnectionCurrent/,
  'loadSettings 최종 대출 fallback 저장도 동일 load epoch 검증기를 전달');
assert.match(settings, /async function persistRealEstateSettings\(immediate, options\)[\s\S]*const isCurrentLoad[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*saveRealEstateSettings[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*return saveSettings\(true, options\)/,
  '부동산 전용 저장 실패 후 구버전 saveSettings fallback도 stale load epoch에서 차단');
assert.match(settings, /function saveDividendSettings\(_immediate, options\)[\s\S]*expectedGeneration[\s\S]*isGsheetConnectionCurrent\(targetUrl, expectedGeneration\)[\s\S]*requestGsheetFormJson\([\s\S]*targetUrl/,
  '직렬화된 배당 저장도 호출 시점 target/generation에 고정해 연결 변경 cross-write를 차단');
assert.match(settings, /function saveRealEstateSettings\(immediate, options\)[\s\S]*const isCurrentLoad[\s\S]*expectedGeneration[\s\S]*const payload = JSON\.stringify\([\s\S]*_saveRealEstatePendingKey[\s\S]*isGsheetConnectionCurrent\(targetUrl, expectedGeneration\)[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*\{ data: payload \}/,
  '부동산 debounce 저장은 큐 실제 실행 시 target/generation과 load epoch를 함께 검증');
assert.match(settings, /function saveSettings\(immediate, options\)[\s\S]*const isCurrentLoad[\s\S]*expectedGeneration[\s\S]*const expectedLoadEpoch = _gsSettingsLoadEpoch[\s\S]*const payload = JSON\.stringify\(settings\)[\s\S]*const run = async \(\) => \{[\s\S]*isGsheetConnectionCurrent\(targetUrl, expectedGeneration\)[\s\S]*_gsSettingsLoadEpoch !== expectedLoadEpoch[\s\S]*isGsheetPortfolioWriteReady[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*\{ data: outgoingPayload \}/,
  '일반 설정 fallback 저장도 큐 실제 실행 시 target/generation·load epoch·restore 상태를 재검증');
assert.match(settings, /let _saveRealEstateQueue = Promise\.resolve\(\)[\s\S]*let _saveSettingsQueue = Promise\.resolve\(\)/,
  '부동산·일반 설정 네트워크 저장 직렬화 큐 유지');
assert.match(settings, /_saveRealEstateQueue = _saveRealEstateQueue\.then\(run, run\)[\s\S]*const ok = await _saveRealEstateQueue/,
  '부동산 저장은 이전 네트워크 저장 완료 후 순차 실행');
assert.match(settings, /_saveSettingsQueue = _saveSettingsQueue\.then\(run, run\)[\s\S]*const ok = await _saveSettingsQueue/,
  '일반 설정 저장은 이전 네트워크 저장 완료 후 순차 실행');
assert.match(settings, /function isGsheetPortfolioWriteReady\(options\)[\s\S]*!_gsBootRestored \|\| _gsPortfolioRestoreRequired/,
  '초기·연결전환 복원 완료 전 일반 원격 쓰기를 차단');
assert.match(settings, /let _gsSettingsLoadEpoch = 0[\s\S]*const loadEpoch = \+\+_gsSettingsLoadEpoch[\s\S]*loadEpoch === _gsSettingsLoadEpoch/,
  '같은 연결에서 겹친 loadSettings도 최신 load epoch만 상태 적용');
assert.match(settings, /const explicitAuthoritativePull = options\?\.forcePortfolioRestore === true[\s\S]*_gsPortfolioRestoreRequired = true[\s\S]*_gsBootRestored = false/,
  '명시적 원격 pull은 시작 즉시 복원 잠금을 걸어 중간 원격 쓰기를 차단');
assert.match(settings, /_gsPortfolioRestoreRequired = false;[\s\S]*_gsBootRestored = true;[\s\S]*return true/,
  'loadSettings 성공 후에만 연결을 원격쓰기 가능 상태로 승격');
assert.match(settings, /let _gsBootPromise = null[\s\S]*if \(_gsBootPromise\) return _gsBootPromise[\s\S]*if \(_gsBootPromise === run\) _gsBootPromise = null/,
  '초기 bootstrap은 single-flight이며 실패 후 재시도 가능');
assert.match(sync, /async function loadGsheetCodeList\(options\)[\s\S]*targetUrl[\s\S]*generation[\s\S]*isGsheetConnectionCurrent\(targetUrl, generation\)[\s\S]*applyGsheetCodeList/,
  '종목코드 fallback 읽기도 stale 연결 응답 적용 전 generation 검증');
assert.match(sync, /async function syncCodesToGsheet\(options\)[\s\S]*isGsheetPortfolioWriteReady/,
  '종목코드 쓰기도 복원 완료된 연결에서만 실행');
assert.match(sync, /async function syncHoldingsToGsheet\(options\)[\s\S]*isGsheetPortfolioWriteReady/,
  '보유현황 쓰기도 복원 완료된 연결에서만 실행');
assert.match(sync, /async function syncTradesToGsheet\(options\)[\s\S]*isGsheetPortfolioWriteReady/,
  '거래원장 쓰기도 복원 완료된 연결에서만 실행');
assert.match(portfolioData, /allowDuringRestore = options\?\.allowDuringRestore === true[\s\S]*generation: retryGeneration[\s\S]*allowDuringRestore/,
  '원래 연결의 pending 빈원장 재시도만 캡처 generation으로 복원 중 내부쓰기 허용');
assert.match(settings, /function _isGasVersionAtLeast\(current, minimum\)[\s\S]*split\('\.'\)[\s\S]*return a > b/,
  'GAS 버전은 parseFloat가 아닌 segment 비교로 9.181 > 9.34를 올바르게 판정');
assert.doesNotMatch(settings, /parseFloat\(window\._lastGasVersion/,'GAS 버전 숫자형 소수 비교 금지');
assert.match(settings, /async function loadRealEstateSettings\(options\)[\s\S]*const targetUrl[\s\S]*const isCurrentLoad[\s\S]*const generation[\s\S]*requestGsheetActionJson\([\s\S]*targetUrl[\s\S]*if \(!isGsheetConnectionCurrent\(targetUrl, generation\)\) return false[\s\S]*if \(isCurrentLoad && !isCurrentLoad\(\)\) return false[\s\S]*Object\.assign\(LOAN/,
  '부동산 하위 응답은 target/generation과 load epoch를 검증한 뒤에만 전역 상태에 적용');
assert.match(settings, /loadDividendSettings\(\{ targetUrl: loadTarget, generation: loadGeneration, allowDuringRestore: true, isCurrentLoad: isLoadConnectionCurrent \}\)[\s\S]*loadRealEstateSettings\(\{ targetUrl: loadTarget, generation: loadGeneration, allowDuringRestore: true, isCurrentLoad: isLoadConnectionCurrent \}\)/,
  'loadSettings가 하위 복원 요청에도 target/generation과 load epoch 검증기를 전달');
assert.match(sync, /async function syncHoldingsToGsheet\(options\)[\s\S]*targetUrl[\s\S]*requestGsheetFormJson\([\s\S]*targetUrl/,
  '보유현황 동기화가 호출자가 고정한 targetUrl을 사용');
assert.match(sync, /async function syncTradesToGsheet\(options\)[\s\S]*const hasTradesOverride = Array\.isArray\(options\?\.tradesOverride\)[\s\S]*const sourceTrades = hasTradesOverride \? options\.tradesOverride : rawTrades[\s\S]*sourceTrades\.length === 0 && !allowEmpty[\s\S]*const writeTrades =[\s\S]*requestGsheetFormJson;[\s\S]*await writeTrades\([\s\S]*targetUrl/,
  '거래원장 동기화는 캡처 payload를 지원하되 allowEmpty 없이는 빈 override 삭제를 차단');
assert.match(portfolioData, /const recoverySignature = currentRecoverySignature\(\)[\s\S]*const recoveryTrades = rawTrades\.map\(t => \(\{ \.\.\.t \}\)\)[\s\S]*const recoveryHoldings = rawHoldings\.map\(h => \(\{ \.\.\.h \}\)\)[\s\S]*const recoveryFundDirect[\s\S]*Promise\.all\(\[[\s\S]*holdingsOverride: recoveryHoldings[\s\S]*fundDirectOverride: recoveryFundDirect[\s\S]*tradesOverride: recoveryTrades[\s\S]*saveSettings\(true, \{[\s\S]*settingsPatch: \{ fundDirect: recoveryFundDirect \}[\s\S]*currentRecoverySignature\(\) !== recoverySignature[\s\S]*continue[\s\S]*_setPendingExplicitEmptyTradeSync\(null, retryTarget\)/,
  'pending 뒤 새 거래는 holdings/trades와 fundDirect 부분 Settings payload를 동기화하고 최신 상태 확인 후 해당 target repair token만 제거');
assert.doesNotMatch(portfolioData, /else if \(rawTrades\.length > 0 && _getPendingExplicitEmptyTradeSync\(\)\)[\s\S]{0,220}_setPendingExplicitEmptyTradeSync\(null\)/,
  '새 거래가 생겨도 원격 성공 전에 repair token을 조기 폐기하지 않음');
assert.match(portfolioData, /const allowEmptyTradeSync = !!_getPendingExplicitEmptyTradeSync\(remoteSyncTarget\)[\s\S]*_retryPendingExplicitEmptyTradeSync\(\{ targetUrl: remoteSyncTarget \}\)[\s\S]*_retryPortfolioRemoteDirtySync\(\{ targetUrl: remoteSyncTarget \}\)/,
  'debounce는 현재 target의 pending 여부에 따라 같은 target queue의 pending 또는 dirty 재시도를 실행');
assert.match(portfolioData, /PORTFOLIO_REMOTE_DIRTY_KEY = 'pf_v6_portfolio_remote_dirty'[\s\S]*_normalizePortfolioRemoteDirtyMap[\s\S]*_portfolioRemoteDirtyByTarget/,
  '미동기화 포트폴리오 dirty 상태를 target별 map으로 localStorage에 영속');
assert.match(portfolioData, /function _normalizePortfolioRemoteDirtyEntry\(value\)[\s\S]*trades: Array\.isArray\(value\.trades\)[\s\S]*holdings: Array\.isArray\(value\.holdings\)[\s\S]*fundDirect:/,
  '각 연결 dirty entry에 거래·보유·직접펀드 복구 payload를 보존');
assert.match(portfolioData, /function _normalizePortfolioRemoteDirtyMap\(value\)[\s\S]*const legacy = _normalizePortfolioRemoteDirtyEntry\(value\)[\s\S]*map\[legacy\.target\] = legacy[\s\S]*Object\.values\(value\)/,
  '기존 단일 dirty 형식은 target별 map으로 마이그레이션');
assert.match(portfolioData, /function _markPortfolioRemoteDirty\(deletedTradeIds\)[\s\S]*_portfolioRemoteDirtyByTarget\[target\] = \{[\s\S]*trades: rawTrades\.map[\s\S]*holdings: rawHoldings\.map[\s\S]*fundDirect:/,
  'A/B 연결 dirty payload가 서로 덮어쓰지 않도록 현재 target entry만 갱신');
assert.match(portfolioData, /function _clearPortfolioRemoteDirty\(epoch, target\)[\s\S]*_portfolioRemoteDirtyByTarget\[normalizedTarget\][\s\S]*current\.epoch !== epoch[\s\S]*delete _portfolioRemoteDirtyByTarget\[normalizedTarget\][\s\S]*_persistPortfolioRemoteDirtyMap\(\)/,
  '최신 target+epoch 성공만 해당 연결 dirty를 해제');
assert.match(portfolioData, /async function _retryPortfolioRemoteDirtySync\(options\)[\s\S]*_queuePortfolioRemoteSync\(targetUrl[\s\S]*for \(let attempt = 0; attempt < 6; attempt\+\+\)[\s\S]*holdingsOverride: dirty\.holdings[\s\S]*fundDirectOverride: dirty\.fundDirect[\s\S]*tradesOverride: dirty\.trades[\s\S]*saveSettings\(true, \{[\s\S]*settingsPatch: \{ fundDirect: dirty\.fundDirect \}[\s\S]*latest\.epoch !== dirty\.epoch[\s\S]*continue[\s\S]*_clearPortfolioRemoteDirty/,
  'dirty 재전송은 target별 queue에서 최신 epoch까지 반복 적용하고 Settings fundDirect 성공 뒤 완료');
assert.match(portfolioData, /function _restorePortfolioRemoteDirtyPayload\(\)[\s\S]*rawTrades\.length = 0[\s\S]*rawHoldings\.length = 0[\s\S]*Object\.assign\(fundDirect/,
  '부트스트랩에서 원격 복원 전 dirty payload를 메모리에 복원');
assert.match(settings, /function saveSettings\(immediate, options\)[\s\S]*const settingsPatch = options\?\.settingsPatch[\s\S]*const settings = settingsPatch \|\| \{/,
  'Settings 저장은 recovery 시 필요한 key만 부분 payload로 저장 가능');
assert.match(settings, /if \(settingsPatch\) \{[\s\S]*_saveSettingsQueue = _saveSettingsQueue\.then\(run, run\)[\s\S]*return _saveSettingsQueue/,
  '복구용 부분 Settings patch는 일반 debounce timer/waiter와 분리해 payload 상호취소를 방지');
assert.match(settings, /let _saveSettingsWriteRevision = 0[\s\S]*let _saveSettingsFundDirectRevision = 0[\s\S]*const expectedWriteRevision = settingsPatch[\s\S]*const expectedFundDirectRevision = settingsPatch[\s\S]*_saveSettingsWriteRevision !== expectedWriteRevision/,
  '전체 Settings 및 fundDirect patch를 별도 revision으로 관리');
assert.match(settings, /const outgoingSettings=JSON\.parse\(payload\)[\s\S]*if \(_saveSettingsFundDirectRevision !== expectedFundDirectRevision\)[\s\S]*delete outgoingSettings\.fundDirect[\s\S]*const outgoingPayload=JSON\.stringify\(outgoingSettings\)/,
  'patch 이후 예약된 전체 저장은 기존 fundDirect만 제거하고 나머지 변경사항을 유지');
assert.match(settings, /if \(settingsPatch\) \{[\s\S]*_saveSettingsQueue = _saveSettingsQueue\.then\(run, run\)[\s\S]*return _saveSettingsQueue/,
  '복구 patch와 일반 debounce를 공유하지 않고 공통 전송 queue로만 직렬화');


// 실제 저장 타이머 및 Settings patch 경합: 취소된 테마/계좌 저장은 사라지면 안 됩니다.
const saveSettingsStart = settings.indexOf('let _gsheetCodelessFundBaseline = null;');
const saveSettingsEnd = settings.indexOf('\nasync function persistDividendSettings', saveSettingsStart);
assert.ok(saveSettingsStart >= 0 && saveSettingsEnd > saveSettingsStart, 'Settings 저장 함수 추출');
const queuedTimers = new Map();
const sentSettings = [];
let nextTimerId = 0;
let selectedTheme = 'forest';
let currentDirectFunds = { OLD: { eval: 10 } };
let holdNextFullSettingsPost = null;
const ctx = {
  Promise, JSON, Object, Number, String, console,
  GSHEET_API_URL: 'https://example.test/gas',
  ACCT_COLORS: { A: 'blue' }, ACCT_ORDER: ['A'], SECTOR_COLORS: {},
  EDITABLE_PRICES: [], ACCT_TAX_TYPES: {}, ACCOUNTS_MASTER: [],
  savedPrices: {}, savedPriceDates: {},
  DIVDATA: {}, LOAN: {}, REAL_ESTATE: {}, LOAN_SCHEDULE: [], RE_VALUE_HIST: [],
  lsGet: key => key === 'app_theme' ? selectedTheme : 'system',
  getGsheetConnectionGeneration: () => 1,
  isGsheetConnectionCurrent: (target, generation) => target === 'https://example.test/gas' && generation === 1,
  isGsheetPortfolioWriteReady: () => true,
  _normalizeCodeForSync: c => String(c||'').trim().toUpperCase(),
  setTimeout: fn => { const id = ++nextTimerId; queuedTimers.set(id, async () => { queuedTimers.delete(id); await fn(); }); return id; },
  clearTimeout: id => queuedTimers.delete(id),
  requestGsheetFormJson: async (_action, request) => {
    const sent=JSON.parse(request.data);
    sentSettings.push(sent);
    if (holdNextFullSettingsPost && Array.isArray(sent.EDITABLE_PRICES)) {
      const gate=holdNextFullSettingsPost;
      holdNextFullSettingsPost=null;
      await gate;
    }
    return { status: 'ok' };
  }
};
Object.defineProperty(ctx, 'fundDirect', {get: () => currentDirectFunds});
vm.runInNewContext(`
let _saveSettingsTimer = null;
let _saveSettingsQueue = Promise.resolve();
let _saveSettingsWaiters = [];
let _saveSettingsPendingKey = '';
let _saveSettingsWriteRevision = 0;
let _saveSettingsFundDirectRevision = 0;
let _gsSettingsLoadEpoch = 1;
let _gsBootRestored = true;
let _gsPortfolioRestoreRequired = false;
${settings.slice(saveSettingsStart,saveSettingsEnd)}
globalThis.testSaveSettings = saveSettings;
globalThis.testAdoptFunds = adoptVerifiedCodelessFundBaselineFromSettings;
globalThis.testFundsBaseline = () => _gsheetCodelessFundBaseline;
`, ctx);
const pendingFullSave = ctx.testSaveSettings(false);
assert.equal(queuedTimers.size, 1, '테마/계좌 저장 debounce 등록');
currentDirectFunds = { NEW: { eval: 300 } };
const recovered = await ctx.testSaveSettings(true, {settingsPatch: {fundDirect: currentDirectFunds}});
assert.equal(recovered, true, 'fundDirect 복구 patch 성공');
assert.equal(queuedTimers.size, 1, '복구 patch가 대기 중인 다른 Settings 저장을 취소하면 안 됨');
await Promise.all([...queuedTimers.values()].map(fn => fn()));
assert.equal(await pendingFullSave, true, '복구 patch 이후 일반 Settings 저장도 성공해야 함');
assert.equal(sentSettings.length, 2, 'fundDirect patch와 나머지 Settings 각각 한 번 전송');
assert.equal(sentSettings[0].fundDirect.NEW.eval, 300, '복구 patch가 최신 직접펀드 전송');
assert.equal(sentSettings[1].APP_THEME, 'forest', '대기 중인 테마 변경 보존');
assert.equal(sentSettings[1].ACCT_ORDER[0], 'A', '대기 중인 계좌 설정 보존');
assert.equal(Object.hasOwn(sentSettings[1], 'fundDirect'), false, '오래된 전체 Settings에서 fundDirect 키만 제거');
const laterFullSave = ctx.testSaveSettings(true);
await Promise.all([...queuedTimers.values()].map(fn => fn()));
assert.equal(await laterFullSave, true, '복구 후 새 전체 저장 성공');
assert.equal(sentSettings[2].fundDirect.NEW.eval, 300, '복구 이후 새 전체 저장은 최신 직접펀드를 포함');
// A code->fund conversion's verified server readback is the authoritative
// baseline for the next full Settings write, not the old bootstrap snapshot.
const originalFund={name:'전환 TDF',code:'',assetType:'TDF',targetWeight:37,
  notes:'server-preserved'};
const unseen={name:'다른 탭 신규펀드',code:'',assetType:'펀드',targetWeight:99};
assert.equal(ctx.testAdoptFunds({EDITABLE_PRICES:[originalFund,unseen]},
  'https://example.test/gas',1,originalFund.name),false,
  'conversion readback cannot make unknown other-tab funds appear in trusted baseline');
assert.equal(ctx.testFundsBaseline().funds.length,0,
  'rejected readback must preserve the previous empty fund CAS proof');
assert.equal(ctx.testAdoptFunds({EDITABLE_PRICES:[originalFund]},
  'https://example.test/gas',1,originalFund.name),true);
assert.equal(ctx.testAdoptFunds({EDITABLE_PRICES:[]},
  'https://example.test/gas',9,originalFund.name),false,
  'stale connection generation cannot reset proof');
ctx.EDITABLE_PRICES.splice(0,ctx.EDITABLE_PRICES.length,
  {...originalFund,targetWeight:42,notes:'user edited after conversion'});
const changeFund=ctx.testSaveSettings(true);
await Promise.all([...queuedTimers.values()].map(fn=>fn()));
assert.equal(await changeFund,true);
assert.deepEqual(sentSettings.at(-1).expectedCodelessFunds,[originalFund],
  'full save sends verified old fund values, not current user-edited fields');
assert.equal(ctx.testFundsBaseline().funds[0].targetWeight,42,
  'server acknowledged new fund snapshot becomes next CAS baseline');
ctx.EDITABLE_PRICES.splice(0,ctx.EDITABLE_PRICES.length);
const deleteFund=ctx.testSaveSettings(true);
await Promise.all([...queuedTimers.values()].map(fn=>fn()));
assert.equal(await deleteFund,true);
assert.equal(sentSettings.at(-1).expectedCodelessFunds[0].targetWeight,42,
  'normal explicit fund deletion submits precisely prior acknowledged rows');
assert.equal(ctx.testFundsBaseline().funds.length,0,
  'acknowledged fund deletion retires baseline without reviving old entry');
// Codex P2: first full POST is already in flight when the user queues another
// changed fund. The latter must freeze its intended user values but take the
// FIRST POST's acknowledged CAS proof when it actually starts on the queue.
assert.equal(ctx.testFundsBaseline().funds.length,0);
const queuedFund={name:'큐 검증 펀드',code:'',assetType:'펀드',targetWeight:10,notes:'first'};
ctx.EDITABLE_PRICES.push(queuedFund);
let releaseFirstPost;
holdNextFullSettingsPost=new Promise(resolve=>{releaseFirstPost=resolve;});
const firstQueued=ctx.testSaveSettings(true);
const firstTimerWork=[...queuedTimers.values()].map(fn=>fn());
await new Promise(resolve=>setImmediate(resolve));
assert.equal(sentSettings.at(-1).EDITABLE_PRICES[0].targetWeight,10,
  'first POST entered server before second user edit');
ctx.EDITABLE_PRICES[0].targetWeight=20;
ctx.EDITABLE_PRICES[0].notes='second';
const secondQueued=ctx.testSaveSettings(true);
const secondTimerWork=[...queuedTimers.values()].map(fn=>fn());
releaseFirstPost();
await Promise.all([...firstTimerWork,...secondTimerWork]);
assert.equal(await firstQueued,true);
assert.equal(await secondQueued,true);
assert.deepEqual(sentSettings.at(-2).expectedCodelessFunds,[],
  'first save carried original empty fund CAS proof');
assert.equal(sentSettings.at(-1).expectedCodelessFunds[0].targetWeight,10,
  'second queued save uses prior ACK fund proof, not stale pre-queue proof');
assert.equal(sentSettings.at(-1).EDITABLE_PRICES[0].targetWeight,20,
  'second save kept its own scheduled user edit');
assert.equal(sentSettings.at(-1).EDITABLE_PRICES[0].notes,'second');
assert.equal(ctx.testFundsBaseline().funds[0].targetWeight,20,
  'queue finishes with exact latest acknowledged server state');
// A converted stock is newly available, but another browser concurrently
// edited the unrelated existing fund. Never adopt that full remote roster:
/// our local UI has not applied its changed metadata, so the next full save
// would overwrite it while using a falsely trusted CAS proof.
const convertedLater={name:'두번째 전환 펀드',code:'',assetType:'TDF',targetWeight:9};
const changedExisting={...queuedFund,targetWeight:777};
assert.equal(ctx.testAdoptFunds({EDITABLE_PRICES:[changedExisting,convertedLater]},
  'https://example.test/gas',1,convertedLater.name),false,
  'unrelated concurrent edit cannot be laundered into new CAS baseline');
assert.equal(ctx.testFundsBaseline().funds[0].targetWeight,20);
assert.equal(ctx.testAdoptFunds({EDITABLE_PRICES:[queuedFund,convertedLater]},
  'https://example.test/gas',1,convertedLater.name),true,
  'only the single independently verified conversion is adopted');
assert.equal(ctx.testFundsBaseline().funds.length,2);

// The first bootstrap may have been replaced by two different successful
// post-repair getBootstrap responses. The proof must refer to final s.
assert.doesNotMatch(settings,/const originalServerFunds=_gsheetCodelessFundsFromRows\(s\.EDITABLE_PRICES\)/,
  'first Bootstrap fund rows must not be captured as final CAS baseline');
assert.match(settings,/s=data\.settings;[\s\S]*_gsheetCodelessFundBaseline=\{[\s\S]*funds:_gsheetCodelessFundsFromRows\(s\.EDITABLE_PRICES\)/,
  'post-repair latest server Settings is authoritative for fund baseline');

assert.match(settings, /const expectedLoadEpoch = _gsSettingsLoadEpoch[\s\S]*if \(!allowDuringRestore && _gsSettingsLoadEpoch !== expectedLoadEpoch\) return false[\s\S]*isGsheetPortfolioWriteReady/,
  'Settings 예약 저장은 실제 전송 직전에 load epoch와 restore write-ready를 재검증');
assert.match(settings, /function saveRealEstateSettings[\s\S]*const expectedLoadEpoch = _gsSettingsLoadEpoch[\s\S]*_gsSettingsLoadEpoch !== expectedLoadEpoch[\s\S]*isGsheetPortfolioWriteReady/,
  '부동산 예약 저장도 같은 연결의 새 load가 시작되면 stale payload 전송을 차단');
assert.match(settings, /function saveDividendSettings[\s\S]*const expectedLoadEpoch = _gsSettingsLoadEpoch[\s\S]*_gsSettingsLoadEpoch !== expectedLoadEpoch[\s\S]*isGsheetPortfolioWriteReady/,
  '배당 저장 queue도 실행 직전 load epoch와 restore 상태를 재검증');
assert.ok(sync.includes("const code = _normalizeSyncCode(pinnedByName")
    && sync.includes("h.code || pinned?.code || ''")
    && sync.includes("h.code || ep?.code || STOCK_CODE[h.name] || ''"),
  '복원 보유 코드는 캡처 원본 코드 또는 동일 Bootstrap master를 우선하고 기존 로컬 master는 일반 저장에만 사용');
assert.ok(sync.includes("const assetType = pinnedByName")
    && sync.includes("pinned?.type || pinned?.assetType")
    && sync.includes("h.assetType || h.type || getEPType(ep, '주식')"),
  '복원 보유 유형은 동일 서버 master를 사용하고 일반 저장의 기존 동작은 유지');

assert.match(settings, /const dirtyPortfolioAtLoad = typeof _getPortfolioRemoteDirty[\s\S]*blockRemotePortfolioRestore = !!pendingEmptySyncAtLoad[\s\S]*dirtyPortfolioAtLoad[\s\S]*_restorePortfolioRemoteDirtyPayload\(\)[\s\S]*_retryPortfolioRemoteDirtySync\([\s\S]*if \(!dirtyRetryOk\) return failLoad\('PORTFOLIO_SYNC_FAILED'\)/,
  'dirty payload가 있으면 원격 authoritative 복원을 차단하고 재전송 성공 전 load를 완료하지 않음');
assert.match(settingsFetch, /const settingsLoaded = typeof loadSettings[\s\S]*forcePortfolioRestore: true[\s\S]*if \(!settingsLoaded\)[\s\S]*로컬 미전송 자료 보존[\s\S]*return;/,
  '업데이트는 pending에서도 보호된 복원 재시도·실패 시 가격 조회 차단');
assert.match(portfolioData, /if \(holdingsOk && tradesOk\) \{[\s\S]*saveSettings\(true, \{[\s\S]*settingsPatch: \{ fundDirect: pinnedFundDirect \}[\s\S]*if \(!settingsOk\) return false[\s\S]*_setPendingExplicitEmptyTradeSync\(null, retryTarget\)/,
  '빈 원장 권한은 보유현황·거래이력·fundDirect 부분 Settings 저장까지 성공한 뒤 해당 target에서만 소진');
assert.match(portfolioData, /tradesResult\?\.affectedFrom[\s\S]*_getPendingExplicitEmptyTradeSync\(retryTarget\)[\s\S]*_setPendingExplicitEmptyTradeSync\(\{[\s\S]*tradesResult\.affectedFrom[\s\S]*target: retryTarget/,
  'partial 응답의 영향 시작일도 해당 target pending에만 영속 갱신');
assert.match(settings, /const portfolioRestorePromise = blockRemotePortfolioRestore[\s\S]*\? null/,
  'pending이 있던 부트스트랩에서는 같은 요청의 오래된 원격 거래/보유 복원을 차단');
assert.ok(
  settings.indexOf('Object.assign(fundDirect, s.fundDirect)') < settings.indexOf('pendingRetryResult = await _retryPendingExplicitEmptyTradeSync({'),
  '빈 원장 재시도 전에 fundDirect를 먼저 복원해 비거래 보유현황 삭제를 방지'
);
assert.match(settings, /const pendingHoldingsPromise = !pendingEmptySyncAtLoad \|\| hasAuthoritativeFundDirect[\s\S]*Array\.isArray\(data\.holdings\)[\s\S]*requestGsheetActionJson\([\s\S]*'getHoldings'/,
  'pending 처리 전 holdings fallback은 fundDirect 키가 없는 레거시 응답에서만 준비');
assert.match(settings, /if \(!hasAuthoritativeFundDirect\) \{[\s\S]*const pendingHoldingsLoaded = !!\([\s\S]*if \(!pendingHoldingsLoaded\) return false[\s\S]*\['TDF','펀드'\]\.includes\(h\.assetType\)[\s\S]*fundDirect\[h\.name\]/,
  '레거시 응답에서만 holdings 직접펀드를 보완하고 원천 읽기 실패 시 파괴적 쓰기를 중단');
assert.match(settings, /if \(!hasAuthoritativeFundDirect && holdingsLoaded\)[\s\S]*fundDirect\[h\.name\]/,
  '일반 복원도 Settings fundDirect 키가 없을 때만 holdings fallback을 허용');
assert.match(settings, /if \(isFundEntry\) \{[\s\S]*!hasAuthoritativeFundDirect[\s\S]*fundDirect\[h\.name\][\s\S]*return;/,
  '보유현황 fallback 경로도 authoritative fundDirect에서 삭제한 펀드를 부활시키지 않음');
assert.match(settings, /const s = data\.settings;[\s\S]*const hasAuthoritativeFundDirect = Object\.prototype\.hasOwnProperty\.call\(s, 'fundDirect'\)/,
  'fundDirect authoritative 플래그는 loadSettings 범위에서 선언');
assert.ok(
  settings.indexOf('pendingRetryResult = await _retryPendingExplicitEmptyTradeSync({') < settings.indexOf('// ── 거래이력 복원'),
  '영속 pending 재시도는 원격 거래/보유 복원 적용 전에 수행'
);
assert.match(settings, /pendingRetryResult = await _retryPendingExplicitEmptyTradeSync[\s\S]*if \(!pendingRetryResult\) return false[\s\S]*pendingEmptySyncResolvedAtLoad = true[\s\S]*pendingEmptySyncResolvedAsEmptyAtLoad = pendingRetryResult === 'empty'/,
  'pending 재시도는 성공 방식까지 기록해 실제 빈 삭제와 현재 원장 복구를 구분');
assert.match(settings, /_retryPendingExplicitEmptyTradeSync\(\{[\s\S]*preferCurrentPortfolio: dirtyPortfolioSyncResolvedAtLoad && rawTrades\.length > 0[\s\S]*targetUrl: loadTarget/,
  '같은 load에서 dirty 거래를 성공 복구한 경우에만 pending 재시도가 현재 원장을 신뢰');
assert.match(portfolioData, /const preferCurrentPortfolio = options\?\.preferCurrentPortfolio === true[\s\S]*rawTrades\.length > 0[\s\S]*if \(restoreInProgress && !preferCurrentPortfolio\) return false/,
  '강제 복원 중 일반 로컬 원장은 차단하고 명시적으로 신뢰된 dirty 거래만 허용');
assert.match(portfolioData, /\(!restoreInProgress \|\| preferCurrentPortfolio\) && rawTrades\.length > 0[\s\S]*return syncCurrentTrades\(\)/,
  '신뢰된 dirty 거래가 있으면 빈 원장 삭제보다 최신 거래 재동기화를 우선');
assert.match(settings, /if \(pendingEmptySyncAtLoad[\s\S]{0,120}typeof _retryPendingExplicitEmptyTradeSync === 'function'\)/,
  'pending 재시도는 로컬 거래가 생긴 경우에도 실행');
assert.doesNotMatch(settings, /if \(pendingEmptySyncAtLoad && rawTrades\.length === 0/,
  'pending 재시도를 rawTrades 빈 상태에만 제한하지 않음');
assert.match(settings, /if \(forcePortfolioRestore\) \{[\s\S]*for \(let lateAttempt = 0; lateAttempt < 6; lateAttempt\+\+\)[\s\S]*const latePending = typeof _getPendingExplicitEmptyTradeSync[\s\S]*_getPendingExplicitEmptyTradeSync\(loadTarget\)[\s\S]*if \(\(latePending \|\| lateDirty\) && !Array\.isArray\(bootstrapMasterForRetry\)\)[\s\S]*_retryPendingExplicitEmptyTradeSync\([\s\S]*allowDuringRestore: true[\s\S]*preferCurrentPortfolio: rawTrades\.length > 0[\s\S]*pendingEmptySyncResolvedAtLoad = true/,
  '강제복원 도중 새로 생긴 pending-empty를 authoritative 원격 적용 직전에 반복 재확인');
assert.match(settings, /for \(let lateAttempt = 0; lateAttempt < 6; lateAttempt\+\+\)[\s\S]*const lateDirty = typeof _getPortfolioRemoteDirty[\s\S]*_getPortfolioRemoteDirty\(\)[\s\S]*const latestDirty = _getPortfolioRemoteDirty\(\)[\s\S]*_restorePortfolioRemoteDirtyPayload\(\)[\s\S]*_retryPortfolioRemoteDirtySync\([\s\S]*targetUrl: loadTarget[\s\S]*allowDuringRestore: true[\s\S]*dirtyPortfolioSyncResolvedAtLoad = true[\s\S]*pendingStillExists[\s\S]*dirtyStillExists[\s\S]*lateAttempt === 5/,
  '강제복원 직전 pending/dirty를 안정화될 때까지 반복 검증하고 계속 변하면 원격 preflight 적용을 중단');
assert.match(settings, /const applyForcedPortfolioRestore = forcePortfolioRestore[\s\S]*!pendingEmptySyncResolvedAtLoad[\s\S]*!dirtyPortfolioSyncResolvedAtLoad/,
  'pending 또는 dirty payload를 방금 서버에 확정한 경우 같은 load에서 오래된 원격 원장을 다시 pull하지 않음');
assert.match(settings, /if \(forcePortfolioRestore && pendingEmptySyncResolvedAsEmptyAtLoad\)[\s\S]*rawTrades\.length = 0[\s\S]*rawHoldings\.length = 0/,
  '강제 복원 중 메모리 원장 비우기는 실제 empty pending 삭제 성공에서만 수행');
assert.match(portfolioData, /return 'current';[\s\S]*return 'empty';/,
  'pending 재시도는 최신 원장 복구와 빈 원장 삭제 성공 결과를 구분');
assert.match(portfolioData, /settingsPatch: \{ fundDirect: dirty\.fundDirect \}/,
  'dirty 재전송은 무관한 Settings를 덮지 않고 fundDirect만 부분 저장');

assert.match(settings, /if \(!forcePortfolioRestore\) \{[\s\S]*let tradeCodeCorrected = false[\s\S]*syncTradesToGsheet\(\)/,
  'authoritative pull 전에 오래된 로컬 거래 코드교정 결과를 GAS로 재전송하지 않음');
assert.match(sync, /explicitEmpty: allowEmpty \? '1' : ''[\s\S]*rebuildFrom/,
  '빈 거래원장 재시도임을 GAS에 명시하고 최초 영향일 전달');
assert.match(portfolioData, /if \(options\?\.skipGsheet\) return;[\s\S]*if \(allowEmptyTradeSyncRequested\) \{[\s\S]*_setPendingExplicitEmptyTradeSync\(\{[\s\S]*clearTimeout\(_saveHoldingsGasTimer\)/,
  '빈 원장 재시도 컨텍스트는 로컬 저장 성공 및 GSheet 동기화 경로 확정 후 영속 획득');
assert.match(sync, /async function syncHoldingsToGsheet\(options\)[\s\S]*holdings\.length === 0 && !allowEmpty[\s\S]*return/,
  '초기 빈 상태에서는 원격 보유현황을 보존하고 확인된 마지막 거래 삭제에서만 [] 허용');
assert.match(tradesView, /deletedFrom[\s\S]*allowEmptyTradeSync: before > 0 && rawTrades\.length === 0[\s\S]*emptyTradeSyncFrom:/,
  '마지막 거래 삭제 시 삭제된 거래의 최초 날짜를 재시도 영향 시작일로 보존');
assert.match(html, /settings_sync\.js\?v=20261204-3/,'거래동기화 자산 캐시 버전 갱신');
assert.match(html, /domain\/portfolio\/data\.js\?v=\d{8}-\d+/,'거래 저장 로직 캐시 버전 갱신');
const tradeCacheVersion = html.match(/src="views\/views_trades\.js\?v=(\d{8}-\d+)"/)?.[1] ?? '';
const [tradeCacheDate, tradeCacheRevision] = tradeCacheVersion.split('-').map(Number);
assert.ok(tradeCacheDate > 20261204 || (tradeCacheDate === 20261204 && tradeCacheRevision >= 5),
  '거래 삭제 로직 캐시 버전은 최초 수정본(20261204-5) 이상이어야 함');
const tradeServiceWorker = fs.readFileSync('src/web/sw.js', 'utf8');
assert.ok(tradeServiceWorker.includes("'./views/views_trades.js?v=" + tradeCacheVersion + "'"),
  '거래 화면의 HTML 및 서비스워커 프리캐시 버전이 동일해야 함');
const settingsCacheVersion = html.match(/src="features\/settings\/settings\.js\?v=(\d{8}-\d+)"/)?.[1] ?? '';
const [settingsCacheDate,settingsCacheRevision]=settingsCacheVersion.split('-').map(Number);
assert.ok(settingsCacheDate>20261118||(settingsCacheDate===20261118&&settingsCacheRevision>=11),'부트스트랩 재시도 로직 캐시 버전 갱신');
assert.ok(tradeServiceWorker.includes("'./features/settings/settings.js?v="+settingsCacheVersion+"'"),'설정 HTML·서비스워커 캐시 버전 일치');
assert.match(html, /features\/settings\/settings_tabsync\.js\?v=20261204-5/,'거래 탭 원격 재동기화 로직 캐시 버전 갱신');
const transportCacheVersion = html.match(/src="features\/settings\/settings_net\.js\?v=(\d{8}-\d+)"/)?.[1] ?? '';
const [transportCacheDate, transportCacheRevision] = transportCacheVersion.split('-').map(Number);
assert.ok(transportCacheDate > 20261205 || (transportCacheDate === 20261205 && transportCacheRevision >= 2),
  '연결 generation 로직 캐시 버전은 최초 수정본(20261205-2) 이상이어야 함');
assert.ok(tradeServiceWorker.includes("'./features/settings/settings_net.js?v=" + transportCacheVersion + "'"),
  '연결 generation HTML 및 서비스워커 프리캐시 버전 일치');
assert.match(html, /features\/settings\/settings_fetch\.js\?v=\d{8}-\d+/,'현재가 연결 격리 로직 캐시 버전 갱신');
const editorCacheVersion = html.match(/src="features\/management\/mgmt_editor\.js\?v=(\d{8}-\d+)"/)?.[1] ?? '';
const [editorCacheDate, editorCacheRevision] = editorCacheVersion.split('-').map(Number);
assert.ok(editorCacheDate > 20261204 || (editorCacheDate === 20261204 && editorCacheRevision >= 5), '편집기 연결별 캐시 로직 버전 갱신');
assert.ok(tradeServiceWorker.includes("'./features/management/mgmt_editor.js?v=" + editorCacheVersion + "'"), '편집기 HTML 및 서비스워커 프리캐시 버전 일치');
assert.match(gas, /handleSyncTrades\(params\.data, params\.rebuildFrom \|\| '', params\.explicitEmpty === '1'\)/,
  'GAS syncTrades가 명시적 빈 원장 재시도 컨텍스트를 전달');
assert.match(gas, /TRADE_SNAPSHOT_REBUILD_PENDING_KEY[\s\S]*function _readPendingTradeSnapshotRebuild[\s\S]*function _setPendingTradeSnapshotRebuild/,
  '거래원본 저장 후 Snapshot partial 재계산 시작일을 서버에 영속');
assert.match(gas, /pendingSnapshotRebuild = _readPendingTradeSnapshotRebuild\(\)[\s\S]*pendingSnapshotRebuild\.from < affectedFrom[\s\S]*affectedFrom = pendingSnapshotRebuild\.from/,
  '동일 거래 재전송에서도 이전 partial 영향 시작일부터 재계산');
assert.match(gas, /snapshotRebuild\.errors[\s\S]*_setPendingTradeSnapshotRebuild\(affectedFrom\)[\s\S]*saveState: 'partial'/,
  'Snapshot 재계산 오류는 성공 응답 전에 pending을 보존');
assert.match(gas, /_recordTradeLedgerFingerprint_\(ss\);[\s\S]*_clearPendingTradeSnapshotRebuild\(\)[\s\S]*saveState: 'success'/,
  'pending 재계산은 원장 기반 Snapshot 검증 성공 후에만 해제');
assert.match(gas, /_latestConfirmedSnapshotDate\(ss, explicitEmptyReset\)[\s\S]*includeToday: explicitEmptyReset/,
  '마지막 거래 삭제에서는 당일 Snapshot까지 재계산 범위에 포함');
assert.match(gas, /date < currentDay \|\| \(includeToday && date === currentDay\)/,
  '일반 재생성은 전일까지만 유지하고 explicit empty에서만 오늘 날짜 허용');
assert.match(gas, /rebuildOperationId = 'rebuildDailySnapshots\|'[\s\S]*_snapshotBackupOperationId = rebuildOperationId/,'다일자 재생성은 작업 단위 백업 재사용');

// KOSDAQ 선택·라벨·시각화·확정 기준 표시
assert.match(web, /\['KOSPI', 'KOSDAQ', 'SP500'/);
assert.match(web, /HIST_BENCHMARK_STORAGE_KEY/);
assert.match(web, /localStorage\.setItem\(HIST_BENCHMARK_STORAGE_KEY/);
assert.match(ui, /KOSDAQ:'KOSDAQ'/);
assert.match(history, /KOSDAQ: \{ color:/);
assert.match(pipeline, /평가 기준 \$\{latestDate\}/);
assert.match(html, /core\/core_ui\.js\?v=20261203-2/);

// TWR은 별도 도입하지 않고 기존 현금흐름 조정 지수만 유지
assert.match(fs.readFileSync('src/web/views/views_history_utils.js', 'utf8'), /_buildCashflowAdjustedReturnIndex/);
assert.doesNotMatch(gas, /function\s+calculateTwr\s*\(/i);


// #507: direct Sheets edits must enqueue a durable ledger-first recomputation,
// and the scheduled worker must advance only after raw GAS integrity proves VALID.
function ledgerSnippet(name) {
  const found=gas.match(new RegExp('function '+name+'\\([\\s\\S]*?\\n}', 'm'));
  assert.ok(found, name+' must exist');
  return found[0];
}
{
  let pending=[],revisions=[],lockCount=0;
  const tradeSheet={getName:()=> '거래이력',getParent:()=>({getSheetByName:()=>null})};
  const snapshotSheet={getName:()=> '스냅샷'};
  const sheetParent={
    getSheetByName:(name)=>name==='스냅샷'?{
      getLastRow:()=>3,getRange:()=>({
        getValues:()=>[['2026-03-01'],['2026-06-05']]})
    }:null
  };
  const context={
    CONFIG:{SHEET_TRADES:'거래이력',SHEET_SNAPSHOT:'스냅샷'},
    _normalizeDate:x=>String(x||''),
    _snapshotIntegrityImpactForEdit:()=>({from:'2026-06-05'}),
    _touchSnapshotIntegritySourceRevision:x=>revisions.push(x),
    _tradeSnapshotRebuildFromSheetEdit:null,
    _setPendingTradeSnapshotRebuild:x=>pending.push(x),
    LockService:{getScriptLock:()=>({waitLock:()=>{lockCount++;},releaseLock:()=>{lockCount--;}})}
  };
  vm.runInNewContext(ledgerSnippet('_tradeSnapshotRebuildFromSheetEdit')+'\n'+
    ledgerSnippet('handleSnapshotIntegritySheetEdit'),context);
  context.handleSnapshotIntegritySheetEdit({source:sheetParent,range:{getSheet:()=>tradeSheet}});
  assert.deepEqual(pending,['2026-06-05']);
  assert.equal(lockCount,0);
  context.handleSnapshotIntegritySheetEdit({source:sheetParent,range:{getSheet:()=>snapshotSheet}});
  assert.deepEqual(pending,['2026-06-05'],'snapshot edits only invalidate cache, never queue trade rebuild');
  context._snapshotIntegrityImpactForEdit=()=>({all:true});
  context.handleSnapshotIntegritySheetEdit({source:sheetParent,range:{getSheet:()=>tradeSheet}});
  assert.equal(pending.at(-1),'2026-03-01','bulk/missing-old-date edit conservatively restarts at earliest stored Snapshot');
  assert.equal(revisions.length,3);
}
{
  function worker({blocked=false,unverified=false,empty=false,unexpectedEmpty=false}={}) {
    let from='2026-06-05',saved=[],attempts=[],rebuilds=[],errors=[],locks=0;
    // June 8 has no Snapshot yet but has confirmed price/trade source data.
    const dates=['2026-06-05','2026-06-08','2026-06-09'];
    const ss={getSheetByName:()=>({
      getLastRow:()=>3,getRange:()=>({getValues:()=>[dates[0],dates[2]].map(x=>[x])})
    })};
    const ctx={
      CONFIG:{SHEET_SNAPSHOT:'스냅샷'},
      TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'trade_snapshot_rebuild_pending_v1',
      _normalizeDate:x=>String(x||''),
      _tradeLedgerWriteUnverified_:()=>unverified,
      _detectExternalTradeLedgerChanges_:()=>({state:'UNCHANGED'}),
      _collectTradeSnapshotWorkerDates_:()=>({complete:true,dates:Object.fromEntries(dates.map(x=>[x,true]))}),

      _readPendingTradeSnapshotRebuild:()=>from?{from}:null,
      _clearPendingTradeSnapshotRebuild:()=>{from='';},
      _readTradeSnapshotDeferredState_:()=>({dates:[],cursor:''}),
      _markTradeSnapshotWorkerResult_:value=>value,
      _deferTradeSnapshotDate_:()=>{throw Error('no deferral in ordinary worker fixture')},
      _clearTradeSnapshotDeferredDate_:()=>{},
      _assessTradeSnapshotWorkerDate_:(_ss,date)=>{
        rebuilds.push([date,date]);
        if (date==='2026-06-08' && (blocked || (empty && unexpectedEmpty)))
          return {state:'BLOCKED',reason:'SOURCE_NOT_VERIFIED'};
        return {state:'VALID'};
      },
      _latestConfirmedSnapshotDate:()=> '2026-06-09',
      getss:()=>ss,
      _rebuildDailySnapshotsLocked:(a,b)=>{rebuilds.push([a,b]);return {errors:[],skipped:0};},
      diagnoseSnapshotIntegrity:(_ss,date)=>({status:blocked&&date==='2026-06-08'?'MISMATCH':empty&&date==='2026-06-08'?'NO_SNAPSHOT':'VALID',
        expectedRowCount:0,storedRowCount:0,duplicateKeys:[],sourceDataErrors:[]}),
      _hasSnapshotHoldingsAtDate:()=>unexpectedEmpty?true:false,
      _dateOffset:date=>date==='2026-06-05'?'2026-06-06':date==='2026-06-08'?'2026-06-09':'2026-06-10',
      PropertiesService:{getScriptProperties:()=>({
        setProperty:(k,v)=>{const x=JSON.parse(v);from=x.from;saved.push({k,from});}
      })},
      LockService:{getScriptLock:()=>({
        tryLock:()=>{locks++;return true;},releaseLock:()=>{locks--;}
      })},
      Logger:{log:msg=>errors.push(String(msg))},Date:Date
    };
    vm.runInNewContext(ledgerSnippet('runPendingTradeSnapshotRebuild'),ctx);
    const first=ctx.runPendingTradeSnapshotRebuild();
    assert.equal(locks,0,'worker releases lock on each outcome');
    return {first,from,saved,rebuilds,errors,ctx};
  }
  const success=worker();
  assert.equal(success.first.status,'PENDING',success.errors.join('; '));
  assert.equal(success.first.processed,2);
  assert.equal(success.from,'2026-06-09');
  assert.deepEqual(success.rebuilds,[['2026-06-05','2026-06-05'],['2026-06-08','2026-06-08']]);
  const incomplete=worker({unverified:true});
  assert.equal(incomplete.first.status,'LEDGER_WRITE_UNVERIFIED');
  assert.equal(incomplete.rebuilds.length,0,'partial ledger must never reach snapshot rewrite');
  assert.equal(incomplete.from,'2026-06-05','incomplete ledger must retain pending');
  const validEmpty=worker({empty:true});
  assert.equal(validEmpty.first.status,'PENDING',
    'a source-proven zero holding day must not block subsequent replay');
  const unsafeEmpty=worker({empty:true,unexpectedEmpty:true});
  assert.equal(unsafeEmpty.first.status,'BLOCKED',
    'unexpected absent Snapshot with ledger holdings must block');
  const blocked=worker({blocked:true});
  assert.equal(blocked.first.status,'BLOCKED');
  assert.equal(blocked.first.blockedDate,'2026-06-08');
  assert.equal(blocked.from,'2026-06-06','incomplete date must remain pending, never falsely finalize');
  assert.match(gas,/function _ensureSnapshotIntegrityEditTrigger\(autoFix\)/);
  assert.match(gas,/function _ensurePendingTradeSnapshotRebuildTrigger\(autoFix\)/);
  assert.match(gas,/hasIntegrityEdit = _ensureSnapshotIntegrityEditTrigger\(false\)/);
  assert.match(gas,/hasLedgerRebuild = _ensurePendingTradeSnapshotRebuildTrigger\(false\)/);
  assert.match(gas,/newTrigger\('handleSnapshotIntegritySheetEdit'\)\.forSpreadsheet\(ss\)\.onEdit\(\)\.create\(\)/);
  assert.match(gas,/newTrigger\('runPendingTradeSnapshotRebuild'\)\.timeBased\(\)\.everyHours\(1\)/);
}

// API/script-driven trades do not trigger GAS onEdit. The production SHA
// fingerprint must detect source mutations including row-only reordering,
// retain older-history impact on deletion, and never store raw ledger values.
{
  const rows=[['2026-01-02','buy','A','삼성','005930',10,70000,'주식','','',''],
    ['2026-06-05','sell','A','삼성','005930',2,80000,'주식','','','']];
  const props=new Map(),pending=[],revisions=[];
  let inconsistent=false,reads=0;
  const tradeSheet={
    getLastRow:()=>rows.length+1,getLastColumn:()=>11,
    getRange:()=>({getValues:()=>{
      reads++;
      const copy=rows.map(x=>x.slice());
      if(inconsistent&&reads%2===0)copy[0][5]++;
      return copy;
    }})
  };
  const ctx={
    CONFIG:{SHEET_TRADES:'거래이력'},
    TRADE_LEDGER_FINGERPRINT_KEY:'trade_ledger_snapshot_source_sha256_v1',
    _normalizeDate:x=>String(x||''),_cleanCode:x=>String(x||''),
    _tradeSnapshotRebuildFromSheetEdit:()=> '2026-01-02',
    _setPendingTradeSnapshotRebuild:x=>pending.push(x),
    _touchSnapshotIntegritySourceRevision:x=>revisions.push(x),
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)||null,
      setProperty:(k,v)=>props.set(k,v)})},
    Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},computeDigest:(algo,input)=>{
      assert.equal(algo,'SHA_256');
      return [...createHash('sha256').update(input,'utf8').digest()].map(x=>x>127?x-256:x);
    }}
  };
  vm.runInNewContext(
    ['_tradeLedgerContentFingerprint_','_recordTradeLedgerFingerprint_',
      '_detectExternalTradeLedgerChanges_'].map(ledgerSnippet).join('\n'),ctx);
  const ss={getSheetByName:()=>tradeSheet};
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'BASELINED');
  assert.equal(pending.length,1,'first checksum baseline must queue existing historical Snapshot dates');
  const checksum=props.get(ctx.TRADE_LEDGER_FINGERPRINT_KEY);
  assert.match(checksum,/^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify([...props.values()]),/70000|80000|005930|삼성/);
  rows.reverse();
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'CHANGED',
    'same-date order changes can alter average cost and must trigger replay');
  assert.equal(pending.length,2);
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'UNCHANGED');
  rows[0][5]=3;
  const changed=ctx._detectExternalTradeLedgerChanges_(ss);
  assert.equal(changed.state,'CHANGED');
  assert.equal(changed.from,'2026-01-02');
  assert.deepEqual(pending,['2026-01-02','2026-01-02','2026-01-02']);
  assert.deepEqual(JSON.parse(JSON.stringify(revisions)),
    [{from:'2026-01-02'},{from:'2026-01-02'},{from:'2026-01-02'}]);
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'UNCHANGED',
    'persisted fingerprint must be idempotent');
  rows.splice(1,1);
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'CHANGED',
    'deletion of past trades still must invalidate from earliest Snapshot');
  assert.equal(pending.length,4);
  const baseline=props.get(ctx.TRADE_LEDGER_FINGERPRINT_KEY);
  inconsistent=true;
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'UNSTABLE');
  assert.equal(props.get(ctx.TRADE_LEDGER_FINGERPRINT_KEY),baseline,
    'unstable concurrent API writes must never advance checkpoint');
  assert.equal(pending.length,4);
  inconsistent=false;
  ctx._recordTradeLedgerFingerprint_(ss);
  assert.equal(ctx._detectExternalTradeLedgerChanges_(ss).state,'UNCHANGED',
    'normal web sync already diff-tracks changed rows and should not queue again');
}


// Hard GAS timeout has no catch/finally: check the actual production writer
// orders its durable recovery marker strictly before touching the ledger,
// and commits the source fingerprint only after rebuilding completes.
{
  const sync = ledgerSnippet('handleSyncTrades');
  const pre=sync.indexOf('_setPendingTradeSnapshotRebuild(affectedFrom);');
  const journal=sync.indexOf('_markTradeLedgerWriteUnverified_();');
  const begin=sync.indexOf('sh.clearContents();');
  const verify=sync.indexOf('_verifyTradeWrittenRange(');
  const clearJournal=sync.indexOf('_clearTradeLedgerWriteJournal_();');
  const recalc=sync.indexOf('snapshotRebuild = rebuildDailySnapshots(');
  const fingerprint=sync.indexOf('_recordTradeLedgerFingerprint_(ss);');
  const commit=sync.indexOf('_clearPendingTradeSnapshotRebuild();');
  assert.ok(pre>=0&&journal>pre&&begin>journal&&verify>begin&&clearJournal>verify
    &&recalc>clearJournal&&fingerprint>recalc&&commit>fingerprint,
    'timeout-safe checkpoint must precede source write and fingerprint follow successful rebuild');
  assert.ok(sync.slice(0,begin).includes('var intendedRows = trades.map('));
  assert.ok(sync.slice(0,begin).includes('var explicitEmptyReset ='));
  assert.ok(sync.slice(0,begin).includes('affectedFrom = _earliestChangedTradeDate('));
  assert.match(sync,/if \(affectedFrom\) _setPendingTradeSnapshotRebuild\(affectedFrom\);/);
}
{
  const ctx={_normalizeDate:x=>String(x||'')};
  vm.runInNewContext(ledgerSnippet('_earliestChangedTradeDate'),ctx);
  const buy=['2026-06-05','buy','A','test','005930',10,70000];
  const sell=['2026-06-05','sell','A','test','005930',3,80000];
  const a=[buy,sell], b=[sell,buy];
  assert.equal(ctx._earliestChangedTradeDate(a,b),'2026-06-05',
    'same-date sequence-only change still alters ledger cost semantics');
  assert.equal(ctx._earliestChangedTradeDate(a,a),'');
  assert.equal(ctx._earliestChangedTradeDate(a,[buy]),'2026-06-05');
  // A 6/5 insertion and earlier 1/2 ordering change coexist: never return only 6/5.
  const janBuy=['2026-01-02','buy','A','test','005930',5,70000];
  const janSell=['2026-01-02','sell','A','test','005930',2,75000];
  assert.equal(ctx._earliestChangedTradeDate([janBuy,janSell,buy],[janSell,janBuy,buy,sell]),
    '2026-01-02');
}

console.log('✅ 일별 Snapshot 원자료·날짜·환율·펀드·Corporate Action·KOSDAQ 회귀 검사 통과');

assert.doesNotMatch(gas,/openapi\.tossinvest\.com|function _tossRequest_/);

// Dividend ACK loss: exercise the actual queued writer, not a second write.
{
 const fnStart=settings.indexOf('function saveDividendSettings(_immediate, options)');
 const fnEnd=settings.indexOf('function saveRealEstateSettings(',fnStart);
 assert.ok(fnStart>=0 && fnEnd>fnStart);
 const normalizer=fs.readFileSync('src/web/features/settings/settings_persistence_utils.js','utf8');
 const desired={'111111':{source:'MANUAL',perShare:12,freq:'연배당',months:[9],events:[{date:'2026-09-30',payDate:'2026-10-05',amount:12,source:'MANUAL',receivedConfirmed:true,netReceived:100,withheldTax:20}]}};
 for(const mode of ['ok','lost-ack','mismatch','read-failed','stale']){
  let writes=0,reads=0,generation=1;
  const ctx=vm.createContext({GSHEET_API_URL:'https://script.google.com/macros/s/test/exec',window:{_lastGasVersion:'9.297'},
   _gsSettingsLoadEpoch:1,_dividendSaveQueue:Promise.resolve(),DIVDATA:{},getGsheetConnectionGeneration:()=>generation,
   isGsheetConnectionCurrent:(_url,g)=>g===generation,isGsheetPortfolioWriteReady:()=>true,_isGasVersionAtLeast:()=>true,getDivKey:k=>k,logWarn:()=>{},
   requestGsheetFormJson:async(_action,params,opts)=>{writes++;assert.equal(opts.retry,0);assert.deepEqual(JSON.parse(params.data),desired);if(mode==='stale')generation++;if(mode==='lost-ack')throw Error('lost response');return {status:'ok',saved:true};},
   requestGsheetActionJson:async()=>{reads++;if(mode==='read-failed')return null;const divData=structuredClone(desired);if(mode==='mismatch')divData['111111'].events[0].netReceived=99;return{status:'ok',divData};}});
  vm.runInContext(normalizer+'\n'+settings.slice(fnStart,fnEnd),ctx);
  assert.equal(await ctx.saveDividendSettings(true,{divDataPatch:desired}),['ok','lost-ack'].includes(mode));
  assert.equal(writes,1);assert.equal(reads,mode==='stale'?0:1);
 }
}
console.log('PASS: dividend browser exact financial readback on uncertain acknowledgement, one writer, stale connection guard');
