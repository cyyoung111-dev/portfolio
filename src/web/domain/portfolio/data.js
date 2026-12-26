// ═══════════════════════════════════════════════════════════════=
//  data.js — 포트폴리오 데이터 통합 번들 (integration step 3)
// ═══════════════════════════════════════════════════════════════=

// ════════════════════════════════════════════════════════════════
//  ★★★ 날짜 계산 필수 원칙 — new Date() 직접 사용 금지 ★★★
//
//  new Date() / new Date('YYYY-MM-DD') / toISOString() 직접 사용 시
//  로컬 타임존 의존으로 KST 자정(00:00~08:59)에 날짜가 하루 밀리는 버그 발생
//
//  반드시 아래 KST 헬퍼 함수를 사용할 것:
//
//  오늘 날짜 문자열 (YYYY-MM-DD) → _kstTodayStr()
//  오늘 연-월    (YYYY-MM)       → _kstMonthStr()
//  현재 연도     (YYYY)          → _kstYear()
//  현재 월       (1~12)          → _kstNow().getUTCMonth() + 1
//  N일 전/후 날짜               → _kstDateOffset(dateStr, n)
//  문자열 → Date 파싱           → _kstDateFromStr(dateStr)
//  Date 객체 (KST 기준)         → _kstNow()
// ════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════
//  ★ KST(한국 표준시) 날짜 헬퍼 — 전역 공통 사용
//  문제: new Date() 및 new Date('YYYY-MM-DD')는 브라우저 로컬/UTC 기준
//       → 자정 경계에서 날짜가 하루 밀리거나 UTC 기준으로 파싱됨
//  해결: 항상 UTC+9 오프셋을 명시적으로 적용
// ════════════════════════════════════════════════════════════════

/**
 * 현재 시각을 KST 기준 Date 객체로 반환
 * getFullYear/getMonth/getDate/getHours 등이 모두 KST 값을 반환함
 */
function _kstNow() {
  const now = new Date();
  // UTC+9 오프셋 적용: UTC ms + 9시간 ms → 그 시각을 UTC로 가진 Date 객체
  return new Date(now.getTime() + 9 * 60 * 60 * 1000);
}

/**
 * 현재 날짜를 KST 기준 'YYYY-MM-DD' 문자열로 반환
 */
function _kstTodayStr() {
  const t = _kstNow();
  return t.getUTCFullYear() + '-'
    + String(t.getUTCMonth() + 1).padStart(2, '0') + '-'
    + String(t.getUTCDate()).padStart(2, '0');
}

/**
 * 현재 연도를 KST 기준으로 반환
 */
function _kstYear() {
  return _kstNow().getUTCFullYear();
}

/**
 * 현재 연-월을 KST 기준 'YYYY-MM' 문자열로 반환
 */
function _kstMonthStr() {
  const t = _kstNow();
  return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0');
}

/**
 * 'YYYY-MM-DD' 문자열을 KST 기준 Date 객체로 파싱
 * new Date('2026-04-13')은 UTC 00:00으로 파싱되어 KST에서 하루 밀리는 문제를 방지
 */
function _kstDateFromStr(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return new Date(NaN);
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  // KST 00:00 = UTC 전날 15:00 → Date.UTC로 직접 생성
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 9 * 60 * 60 * 1000);
}

/**
 * 'YYYY-MM-DD' 문자열로부터 N일 전/후 날짜를 'YYYY-MM-DD'로 반환
 * new Date(dateStr) UTC 파싱 문제를 우회
 */
function _kstDateOffset(dateStr, offsetDays) {
  const base = _kstDateFromStr(dateStr);
  const result = new Date(base.getTime() + offsetDays * 24 * 60 * 60 * 1000);
  // KST 기준으로 날짜 추출
  const kst = new Date(result.getTime() + 9 * 60 * 60 * 1000);
  return kst.getUTCFullYear() + '-'
    + String(kst.getUTCMonth() + 1).padStart(2, '0') + '-'
    + String(kst.getUTCDate()).padStart(2, '0');
}

// ════════════════════════════════════════════════════════════════
//  data_migration.js — 거래/데이터 마이그레이션
// ════════════════════════════════════════════════════════════════

function genTradeId() {
  return 'tr_' + Date.now() + '_' + Math.random().toString(36).slice(2,6);
}

// rawTrades → rawHoldings 동기화
// 데이터 우선순위: ① EDITABLE_PRICES(기초정보) → ② rawTrades(거래이력) → ③ rawHoldings
//  데이터 우선순위:
//  ① EDITABLE_PRICES (기초정보 관리탭) — 코드·섹터·타입의 최고 기준
//  ② rawTrades (거래 이력탭)           — 수량·단가·계좌의 기준
//  ③ rawHoldings                       — ①②를 합산한 결과물
//  ④ rows                              — ③ + 현재가 계산 결과물
// ── 레거시 거래 레코드 → 새 형식 자동 마이그레이션
// 구형: { buyDate, buyPrice, sellDate, sellPrice } 한 레코드에 묶인 형식
// 신형: tradeType:'buy' | 'sell' 로 분리된 형식
function migrateLegacyTrades() {
  let changed = false;
  const toAdd = [];
  const toRemove = [];

  rawTrades.forEach(t => {
    // 이미 새 형식이면 스킵
    if (t.tradeType) return;

    // 구형 레코드를 새 형식으로 변환
    changed = true;
    // 매수 레코드
    const buyRec = {
      id: t.id,
      tradeType: 'buy',
      acct: t.acct, assetType: t.type || '주식',  // t.type: 구형 레코드 필드 (마이그레이션 전용)
      name: t.name, code: t.code || '',
      qty: t.qty || 0, price: t.buyPrice || 0,
      date: t.buyDate || '', memo: t.memo || '',
      fund: t.fund || false,
    };
    toAdd.push(buyRec);

    // 매도 레코드 (sellDate 있을 때만)
    if (t.sellDate && t.sellPrice) {
      toAdd.push({
        id: genTradeId(),
        tradeType: 'sell',
        acct: t.acct, assetType: t.type || '주식',  // t.type: 구형 레코드 필드 (마이그레이션 전용)
        name: t.name, code: t.code || '',
        qty: t.qty || 0, price: t.sellPrice || 0,
        date: t.sellDate, memo: t.memo || '',
        fund: t.fund || false,
      });
    }
    toRemove.push(t.id);
  });

  if (changed) {
    toRemove.forEach(id => {
      const idx = rawTrades.findIndex(t => t.id === id);
      if (idx !== -1) rawTrades.splice(idx, 1);
    });
    toAdd.forEach(t => rawTrades.push(t));
    // 날짜순 정렬
    rawTrades.sort((a,b) => (a.date||'').localeCompare(b.date||''));
  }

  // id 없는 레코드 자동 보정 (레거시 데이터 안전망)
  let idFixed = 0;
  rawTrades.forEach(t => {
    if (!t.id) { t.id = genTradeId(); idFixed++; }
  });

  // ★ normName 정규화: 구버전 종목명 → 현재 종목명으로 자동 변환
  // 예) 'TIME Korea플러스배당액티브' → 'TIMEFOLIO Korea플러스배당액티브'
  rawTrades.forEach(t => {
    if (!t.name) return;
    const normalized = normName(t.name);
    if (normalized !== t.name) {
      t.name = normalized;
      changed = true;
    }
  });
}

// ════════════════════════════════════════════════════════════════
//  data_price.js — 종목/코드/가격 관련 유틸
// ════════════════════════════════════════════════════════════════

let EDITABLE_PRICES = [];  // 현재가 편집기에서 관리, localStorage 복원
let _epIndexByName = null;
let _epIndexByCode = null;
let _epIndexLength = -1;

function _invalidateEPIndex() {
  _epIndexByName = null;
  _epIndexByCode = null;
  _epIndexLength = -1;
}

function _ensureEPIndex() {
  if (_epIndexByName && _epIndexByCode && _epIndexLength === EDITABLE_PRICES.length) return;
  _epIndexByName = new Map();
  _epIndexByCode = new Map();
  EDITABLE_PRICES.forEach(item => {
    if (!item || !item.name) return;
    _epIndexByName.set(item.name, item);
    if (item.code) {
      const c = normalizeStockCode(item.code);
      if (c) _epIndexByCode.set(c, item);
    }
  });
  _epIndexLength = EDITABLE_PRICES.length;
}

function normalizeStockCode(raw) {
  let s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  s = s
    .replace(/^KRX:/, '')
    .replace(/^KOSDAQ:/, '')
    .replace(/^NASDAQ:/, '')
    .replace(/^NYSE:/, '')
    .replace(/^AMEX:/, '')
    .replace(/^A(?=\d{6}$)/, ''); // A000001 → 000001 (한국 거래소 prefix 제거)

  // ★ 순수 숫자만 있는 경우 6자리로 패딩 (005930, 000001 등)
  if (/^\d{1,6}$/.test(s)) {
    const padded = s.padStart(6, '0');
    // ★ 000001~000009: 증권사 CSV 내부 일련번호 — 유효한 종목코드가 아니므로 빈 문자열 반환
    if (/^00000[1-9]$/.test(padded)) return '';
    return padded;
  }

  // ★ 영문+숫자 혼합 코드 허용 (F00001, 0046Y0, EDGF35 등)
  //   특수문자만 제거하고 대문자+숫자+.-는 그대로 유지
  return s.replace(/[^A-Z0-9.-]/g, '');
}

// EDITABLE_PRICES 단일 조회 헬퍼 (name 기준) — 전체에서 공통 사용
function getEP(name) {
  _ensureEPIndex();
  const key = String(name || '').trim();
  if (!key) return null;
  const hit = _epIndexByName.get(key);
  if (hit && hit.name === key) return hit;
  const found = EDITABLE_PRICES.find(i => i.name === key) || null;
  if (found) _epIndexByName.set(key, found);
  else _epIndexByName.delete(key);
  return found;
}

function getEPByCode(code) {
  if (!code) return null;
  _ensureEPIndex();
  const c = normalizeStockCode(code);
  if (!c) return null;
  const hit = _epIndexByCode.get(c);
  if (hit && normalizeStockCode(hit.code) === c) return hit;
  const found = EDITABLE_PRICES.find(i => i.code && normalizeStockCode(i.code) === c) || null;
  if (found) _epIndexByCode.set(c, found);
  else _epIndexByCode.delete(c);
  return found;
}

// 종목코드가 있는 EDITABLE_PRICES 항목만 반환
function getEPWithCode() {
  return EDITABLE_PRICES
    .filter(i => i.code)
    .map(i => ({ ...i, code: normalizeStockCode(i.code) }))
    .filter(i => i.code);
}

function getEPType(ep, fallback) {
  return (ep && (ep.assetType || ep.type)) || fallback || '주식';
}

function epPush(name, code, assetType) {
  EDITABLE_PRICES.push({
    name,
    code: normalizeStockCode(code),
    sector: '기타',
    assetType: assetType || '주식',
  });
  _invalidateEPIndex();
}

// EDITABLE_PRICES에서 섹터 조회 (기초정보 관리가 최우선 기준)
function getSector(name) {
  const ep = getEP(name);
  if (ep && ep.sector && ep.sector !== 'mixed') return ep.sector;
  return '기타';
}

// EDITABLE_PRICES에서 종목코드 조회
function getCode(name) {
  const ep = getEP(name);
  if (ep && ep.code) return normalizeStockCode(ep.code);
  return normalizeStockCode(STOCK_CODE[name] || '');
}

// ★ 특정 날짜 기준 보유수량 계산 (배당 계산용)
// dateStr: 'YYYY-MM-DD' 형식, 해당 날짜 이하의 거래만 반영
// 미래 날짜 → 현재 수량(rawHoldings) 사용
// ★ [정확한 배당 추적] acct 파라미터 추가 — 특정 계좌만 필터링 가능
// acct가 없으면 기존처럼 전체 계좌 합산 (하위 호환)
function getQtyAtDate(name, dateStr, acct, dateBasis='record-reference') {
  const todayStr = _kstTodayStr(); // ★ KST 기준 오늘 날짜
  const refDay = typeof _portfolioTradeDateKey === 'function'
    ? _portfolioTradeDateKey(dateStr) : String(dateStr || '');
  const codesByName = _portfolioTradeCodesByName(rawTrades);
  const targetCode = _portfolioTradeCode({name}, codesByName);
  const matches = entry => targetCode
    ? _portfolioTradeCode(entry, codesByName) === targetCode
    : entry.name === name;
  // 미래 날짜면 현재 보유수량 사용
  if (refDay > todayStr) {
    return rawHoldings.filter(h => matches(h) && !h.fund && (!acct || h.acct === acct))
      .reduce((s, h) => s + (Number(h.qty) || 0), 0);
  }
  // 과거/오늘: rawTrades에서 해당 날짜 이하 buy/sell 합산
  const quantities = new Map();
  const prepared=typeof _portfolioPrepareTrades==='function'?_portfolioPrepareTrades(rawTrades.filter(t=>matches(t)&&(!acct||t.acct===acct))):null;
  (prepared?prepared.trades.filter(t=>!prepared.blocked.has(prepared.key(t))):rawTrades)
    .filter(t => matches(t) && t.date
      && ((t)=>dateBasis==='ex-date'?t<refDay:t<=refDay)(typeof _portfolioTradeDateKey === 'function' ? _portfolioTradeDateKey(t.date) : t.date)
      && (!acct || t.acct === acct))
    .sort((a, b) => {
      const aDay = typeof _portfolioTradeDateKey === 'function' ? _portfolioTradeDateKey(a.date) : a.date;
      const bDay = typeof _portfolioTradeDateKey === 'function' ? _portfolioTradeDateKey(b.date) : b.date;
      return aDay.localeCompare(bDay);
    })
    .forEach(t => {
      let qty = quantities.get(t.acct) || 0;
      if (t.tradeType === 'buy')  qty += (Number(t.qty) || 0);
      if (t.tradeType === 'sell') {const n=Number(t.qty);if(n>0&&n<=qty)qty-=n;}
      if (t.tradeType === 'split' && Number(t.ratio) > 0) qty *= Number(t.ratio);
      if (t.tradeType === 'reverse_split' && Number(t.ratio) > 0) qty /= Number(t.ratio);
      quantities.set(t.acct, qty);
    });
  return Array.from(quantities.values()).reduce((sum, qty) => sum + Math.max(0, qty), 0);
}

// ════════════════════════════════════════════════════════════════
//  data_dividend.js — 배당 관련 유틸
// ════════════════════════════════════════════════════════════════

// ★ 해당 연도의 월별 배당 기준일 계산 (월 말일)
function getDivRefDate(year, month) {
  // month: 1~12
  const lastDay = new Date(year, month, 0).getDate(); // 해당 월 말일
  return year + '-' + String(month).padStart(2,'0') + '-' + String(lastDay).padStart(2,'0');
}

// ★ DIVDATA 키 결정: 코드 있으면 코드, 없으면 name (펀드·TDF)
function getDivKey(name) {
  const code = getCode(name);
  return code || name;
}

// ★ DIVDATA name 기반 → code 기반 마이그레이션
function migrateDivDataToCode() {
  const toAdd = {};
  const toDelete = [];
  Object.keys(DIVDATA).forEach(key => {
    // 이미 코드 형식이면 스킵 (6자리 숫자 또는 영문+숫자)
    const isCodeKey = /^[0-9]{6}$/.test(key) || /^[A-Z0-9]{2,10}$/.test(key);
    if (isCodeKey) return;
    // name 기반 키 → code로 변환
    const code = getCode(key);
    if (code && code !== key) {
      toAdd[code] = DIVDATA[key];
      toDelete.push(key);
    }
  });
  toDelete.forEach(k => delete DIVDATA[k]);
  Object.assign(DIVDATA, toAdd);
}

// ════════════════════════════════════════════════════════════════
//  data_storage.js — 저장소/캐시/동기화 상태
// ════════════════════════════════════════════════════════════════

//  holdings localStorage 저장/불러오기
//  키를 고정값으로 사용 (파일 경로 무관)
const ACCT_COLORS_KEY   = 'pf_v6_acct_colors';
const ACCT_ORDER_KEY    = 'pf_v6_acct_order';
const SECTOR_COLORS_KEY = 'pf_v6_sector_colors';
const LOAN_KEY          = 'pf_v6_loan';
const REALESTATE_KEY    = 'pf_v6_realestate';
const LOAN_SCHEDULE_KEY = 'pf_v6_loan_schedule';
const RE_VALUE_KEY      = 'pf_v6_re_value_hist';
const FUNDDIRECT_KEY    = 'pf_v6_funddirect';
// 기존 브라우저 캐시 삭제 기능과의 호환용 키. 배당 데이터 저장/복원에는 사용하지 않습니다.
const DIVDATA_KEY       = 'pf_v6_divdata';
const PRICES_KEY        = 'pf_v6_prices';
const PRICE_DATES_KEY   = 'pf_v6_price_dates';
const LAST_UPDATED_KEY  = 'pf_v6_last_updated';
const GSHEET_KEY        = 'gsheet_api_url';
const TAB_ORDER_KEY     = 'pf_v6_tab_order';
const HOLDINGS_KEY   = 'pf_v6_holdings';
const STOCKCODE_KEY  = 'pf_v6_stockcodes';
const EDITABLES_KEY  = 'pf_v6_editables';
const TRADES_KEY     = 'pf_v6_trades';
const PENDING_EMPTY_TRADE_SYNC_KEY = 'pf_v6_pending_empty_trade_sync';
const PORTFOLIO_REMOTE_DIRTY_KEY = 'pf_v6_portfolio_remote_dirty';
const PRICE_BACKUP_KEY  = 'pf_price_backup';
const DIV_HIDE_ZERO_KEY = 'pf_div_hide_zero';
// ★ [계좌별 taxType] 계좌→세금구분 매핑 키
const ACCT_TAX_TYPES_KEY = 'pf_v6_acct_tax_types';
const ACCOUNTS_MASTER_KEY = 'pf_v7_accounts';
const BROKER_CODES = Object.freeze(['MIRAE_ASSET','SHINHAN','WOORI','LS','SAMSUNG','EUGENE','NH','OTHER','UNCLASSIFIED']);
const BROKER_LABELS = Object.freeze({ MIRAE_ASSET:'미래에셋', SHINHAN:'신한', WOORI:'우리', LS:'LS', SAMSUNG:'삼성', EUGENE:'유진', NH:'NH', OTHER:'기타', UNCLASSIFIED:'미분류' });
const LEGACY_BROKER_BY_ACCOUNT = Object.freeze({ '미래에셋':'MIRAE_ASSET', '미래에셋 (ISA)':'MIRAE_ASSET', '미래에셋 (IRP)':'MIRAE_ASSET', '신한':'SHINHAN', '우리':'WOORI', '우리 (연금)':'WOORI', LS:'LS', '삼성':'SAMSUNG', '유진':'EUGENE', NH:'NH' });

function normalizeBrokerCode(code, legacyName) {
  const normalized = String(code || '').trim().toUpperCase();
  if (BROKER_CODES.includes(normalized)) return normalized;
  if (normalized) return 'UNCLASSIFIED';
  return LEGACY_BROKER_BY_ACCOUNT[String(legacyName || '').trim()] || 'UNCLASSIFIED';
}

// ── localStorage 복원 (KEY 상수 선언 후 실행)
(function(){
  const saved = lsGet(ACCT_COLORS_KEY, null);
  if (saved) {
    Object.entries(saved).forEach(([k, v]) => {
      ACCT_COLORS[k] = (typeof v === 'string' && v.startsWith('var(')) ? resolveColor(v) : v;
    });
  }
})();

// ★ [계좌별 taxType] 계좌→세금구분 매핑
// { '키움증권': '일반', '미래에셋IRP': 'IRP', '삼성ISA': 'ISA', '연금저축': '연금' }
let ACCT_TAX_TYPES = (function() {
  return lsGet(ACCT_TAX_TYPES_KEY, {});
})();
let ACCOUNTS_MASTER = (function() {
  const saved = lsGet(ACCOUNTS_MASTER_KEY, []);
  return Array.isArray(saved) ? saved : [];
})();

function _stableAccountId(seed, usedIds) {
  let hash = 2166136261;
  for (const char of String(seed || 'account')) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 16777619); }
  const base = `acct-${(hash >>> 0).toString(36)}`;
  let id = base, suffix = 2;
  while (usedIds.has(id)) id = `${base}-${suffix++}`;
  return id;
}

function saveAccountsMaster() {
  ACCOUNTS_MASTER.forEach(item => { item.brokerCode = normalizeBrokerCode(item.brokerCode || item.broker, item.displayName); delete item.broker; });
  lsSave(ACCOUNTS_MASTER_KEY, ACCOUNTS_MASTER);
  ACCT_TAX_TYPES = Object.fromEntries(ACCOUNTS_MASTER.filter(item => item.taxType && item.taxType !== 'UNCLASSIFIED').map(item => [item.displayName, ({ GENERAL:'일반', ISA:'ISA', PENSION_SAVINGS:'연금', IRP:'IRP' })[item.taxType]]));
  lsSave(ACCT_TAX_TYPES_KEY, ACCT_TAX_TYPES);
}

function ensureAccountsMaster() {
  const usedIds = new Set(ACCOUNTS_MASTER.map(item => item.id));
  const names = [...new Set([...(ACCT_ORDER || []), ...rawTrades.map(item => item.acct), ...rawHoldings.map(item => item.acct)].filter(name => name && name !== '전체'))];
  names.forEach((displayName, index) => {
    let account = ACCOUNTS_MASTER.find(item => item.displayName === displayName);
    if (!account) {
      const legacyType = ({ '일반':'GENERAL', ISA:'ISA', '연금':'PENSION_SAVINGS', '연금저축':'PENSION_SAVINGS', IRP:'IRP' })[ACCT_TAX_TYPES[displayName]] || 'UNCLASSIFIED';
      account = { id:_stableAccountId(displayName, usedIds), displayName, brokerCode:normalizeBrokerCode('', displayName), taxType:legacyType, active:true, color:ACCT_COLORS[displayName] || '', sortOrder:index };
      usedIds.add(account.id); ACCOUNTS_MASTER.push(account);
    }
  });
  ACCOUNTS_MASTER.forEach(account => { account.brokerCode = normalizeBrokerCode(account.brokerCode || account.broker, account.displayName); delete account.broker; });
  const byName = Object.fromEntries(ACCOUNTS_MASTER.map(item => [item.displayName, item]));
  rawTrades.forEach(item => { if (!item.accountId && byName[item.acct]) item.accountId = byName[item.acct].id; });
  rawHoldings.forEach(item => { if (!item.accountId && byName[item.acct]) item.accountId = byName[item.acct].id; });
  saveAccountsMaster();
  return ACCOUNTS_MASTER;
}

function getAccountByName(name) { return ACCOUNTS_MASTER.find(item => item.displayName === name) || null; }
function getAccountById(id) { return ACCOUNTS_MASTER.find(item => item.id === id) || null; }
function getAccountId(name) { return getAccountByName(name)?.id || null; }

function saveAcctTaxTypes() {
  lsSave(ACCT_TAX_TYPES_KEY, ACCT_TAX_TYPES);
}

// 미등록 계좌는 세금 계산에 조용히 포함하지 않고 사용자 분류를 기다립니다.
function getAcctTaxType(acct) {
  const canonical = getAccountByName(acct)?.taxType;
  return ({ GENERAL:'일반', ISA:'ISA', PENSION_SAVINGS:'연금', IRP:'IRP' })[canonical] || '';
}

// ★ [최적화] GAS 동기화 debounce 타이머
// saveHoldings()가 연속 호출될 때 GAS fetch(3개)가 중복 발사되면
// 429(Too Many Requests) 오류가 발생함 → 300ms 내 마지막 호출만 실제 전송
let _saveHoldingsGasTimer = null;

// 마지막 거래 삭제의 원격 빈 원장 동기화는 성공 확인 전까지 브라우저 재시작을 넘어 유지합니다.
// { from: 'YYYY-MM-DD', target: '현재 GSHEET_API_URL' } 또는 null
function _currentGsheetSyncTarget() {
  const liveUrl = typeof GSHEET_API_URL !== 'undefined' ? String(GSHEET_API_URL || '').trim() : '';
  return liveUrl || String(lsGet(GSHEET_KEY, '') || '').trim();
}

// A local-only code is recoverable after reload ONLY when an explicit stock
// management edit was authorized while this exact connection was bootstrapped.
// Never infer authorization from stale browser EDITABLE_PRICES alone.
const PORTFOLIO_PENDING_CODE_ADDITIONS_KEY = 'pf_pending_same_target_codes_v1';
let _pendingSameTargetCodeAdditions = lsGet(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY, {});
if (!_pendingSameTargetCodeAdditions || typeof _pendingSameTargetCodeAdditions !== 'object'
    || Array.isArray(_pendingSameTargetCodeAdditions)) _pendingSameTargetCodeAdditions = {};
// A flushed code row can outlive a failed Settings write. Keep its
// identity migration evidence separate from pending *new* edits: replacing
// B -> C must not overwrite the unfinished Settings migration A -> B.
const PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY = 'pf_pending_same_target_code_settings_repairs_v1';
let _pendingSameTargetCodeSettingsRepairs = lsGet(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY, {});
if (!_pendingSameTargetCodeSettingsRepairs || typeof _pendingSameTargetCodeSettingsRepairs !== 'object'
    || Array.isArray(_pendingSameTargetCodeSettingsRepairs)) _pendingSameTargetCodeSettingsRepairs = {};

// Aggregate v1 records are retained for legacy compatibility, but each
// exact workbook/source/pair now has an independent, durable storage key.
// Otherwise tab B overwrites tab A's entire stale v1 map during simultaneous
// registrations; a Codes-only flush then loses the ONLY Settings provenance.
// Per-pair tombstones prevent a stale v1 map from resurrecting deleted proofs.
const PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX = 'pf_code_journal_pair_v2:';
// Immutable retirement claims are transaction-scoped, not modifications
// of the shared predecessor key: Storage lacks compare-and-swap.
const PORTFOLIO_CODE_RETIREMENT_PREFIX='pf_code_retirement_v3:';
function _stockRetirementKey(target,entry,transaction) {
  return PORTFOLIO_CODE_RETIREMENT_PREFIX+encodeURIComponent(JSON.stringify([
    String(target||'').trim(),String(entry?.sourceId||'').trim(),
    String(entry?.name||'').trim(),String(entry?.code||'').trim(),
    String(transaction||'').trim()
  ]));
}
function _persistStockRetirement(target,entry,transaction) {
  if(!_stockPerPairStorageAvailable() || !transaction || !entry?.sourceId)return false;
  const key=_stockRetirementKey(target,entry,transaction);
  const item={target:String(target||'').trim(),entry:{...entry},
    removed:true,retiredBy:transaction};
  lsSave(key,item);
  return JSON.stringify(lsGet(key,null))===JSON.stringify(item);
}
const PORTFOLIO_SETTINGS_DEBT_PAIR_PREFIX = 'pf_code_settings_debt_pair_v2:';
function _stockDurablePairKey(prefix,target,entry) {
  const base=[String(target||'').trim(),String(entry?.sourceId||'').trim()];
  if(prefix===PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX)
    base.push(String(entry?.name||'').trim(),String(entry?.code||'').trim());
  else base.push(String(entry?.previousName||'').trim(),String(entry?.previousCode||'').trim(),
    String(entry?.name||'').trim(),String(entry?.code||'').trim(),
    entry?.metadataOnly===true?'1':'0');
  return prefix+encodeURIComponent(JSON.stringify(base));
}
function _stockPerPairStorageAvailable() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage
        || typeof localStorage.key !== 'function'
        || !Number.isInteger(localStorage.length)) return false;
    // A sandbox may expose Storage.length but throw on key enumeration.
    // Probe access here before a registration is accepted as durable.
    localStorage.key(0);
    return true;
  } catch (error) {
    // Browsers may reject even the Storage getter or enumeration.
    return false;
  }
}
function _readDurableStockJournal(legacyKey,prefix,fallback) {
  const stored=lsGet(legacyKey,null);
  // On older test/legacy runtimes without Storage.key(), preserve the
  // original aggregate contract, including in-memory injected fixtures.
  if(!_stockPerPairStorageAvailable()) {
    if(stored && typeof stored==='object' && !Array.isArray(stored)
        && Object.keys(stored).length) return stored;
    return fallback&&typeof fallback==='object'&&!Array.isArray(fallback)?fallback:{};
  }
  const result=stored&&typeof stored==='object'&&!Array.isArray(stored)
    ? Object.fromEntries(Object.entries(stored).map(([k,rows])=>[
        k,Array.isArray(rows)?rows.map(x=>({...x})):[]
      ])):{};
  // Read each independent key. This remains correct even if a concurrent
  // tab wrote a stale aggregate after another tab committed its pair key.
  const keys=[];
  try {
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(typeof key==='string'&&(key.startsWith(prefix)
          || (prefix===PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX
              && key.startsWith(PORTFOLIO_CODE_RETIREMENT_PREFIX))))keys.push(key);
    }
  } catch (error) {
    // Fail safe to readable legacy data. A blocked Storage object must
    // not crash Bootstrap; it is NOT proof that a new journal is durable.
    return stored&&typeof stored==='object'&&!Array.isArray(stored)
      ? stored : (fallback&&typeof fallback==='object'?fallback:{});
  }
  // Pair records and transaction retirement claims occupy distinct keys.
  // Other tabs cannot overwrite one transaction's claim with another's.
  const pairEntries=new Map(),claims=new Map();
  for(const key of keys){
    const item=lsGet(key,null),target=String(item?.target||'').trim(),entry=item?.entry;
    if(!target || !entry || typeof entry!=='object')continue;
    if(key.startsWith(PORTFOLIO_CODE_RETIREMENT_PREFIX)){
      if(item.removed===true && item.retiredBy
          && _stockRetirementKey(target,entry,item.retiredBy)===key)
        claims.set(key,item);
    }else if(_stockDurablePairKey(prefix,target,entry)===key){
      pairEntries.set(key,item);
    }
  }
  const candidates=new Map(),claimCounts=new Map();
  for(const[key,item]of pairEntries){
    const entry=item.entry,target=item.target;
    const predecessors=prefix===PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX
      && Array.isArray(entry.requiresTombstones)?entry.requiresTombstones:[];
    if(!predecessors.length || entry.transitionCommitted!==true)continue;
    // A committed successor remains proof that its predecessor was
    // retired even AFTER successful server sync tombstones that successor.
    // Otherwise B resurfaces after the confirmed C journal is cleared.
    const sources=[];
    let valid=true;
    for(const prev of predecessors){
      const prevKey=_stockDurablePairKey(prefix,target,{
        sourceId:entry.sourceId,name:prev?.name,code:prev?.code
      });
      const current=pairEntries.get(prevKey);
      const claim=entry.transitionId?claims.get(_stockRetirementKey(target,{
        sourceId:entry.sourceId,name:prev?.name,code:prev?.code
      },entry.transitionId)):null;
      // A peer's independent B retirement must invalidate C; the marker
      // must match the PREVIOUS exact B bytes still present on disk.
      const modern=!!entry.transitionId && !!current && current.removed!==true
        && !!claim && claim.entry?.sourceId===entry.sourceId
        && JSON.stringify(claim.entry)===JSON.stringify(current.entry);
      const legacy=!!current && current.removed===true
        && (!entry.transitionId || current.retiredBy===entry.transitionId);
      if(!modern && !legacy){valid=false;break;}
      sources.push({key:prevKey,modern});
    }
    if(valid){
      candidates.set(key,sources);
      for(const prev of sources)if(prev.modern)
        claimCounts.set(prev.key,(claimCounts.get(prev.key)||0)+1);
    }
  }
  const completed=new Set(),suppressed=new Set();
  // Resolve finished, tombstoned successors FIRST; iteration/storage key
  // order must not decide whether an unrelated active D can claim B.
  for(const[key,sources]of candidates) {
    if(pairEntries.get(key)?.removed===true)
      for(const prev of sources)if(prev.modern)suppressed.add(prev.key);
  }
  for(const[key,sources]of candidates) {
    if(pairEntries.get(key)?.removed===true)continue;
    const activeConflicts=sources.some(prev=>prev.modern
      && [...candidates].filter(([otherKey,otherSources])=>
        pairEntries.get(otherKey)?.removed!==true
        && otherSources.some(other=>other.modern&&other.key===prev.key)).length!==1);
    if(activeConflicts || sources.some(prev=>prev.modern && suppressed.has(prev.key)))
      continue;
    completed.add(key);
    for(const prev of sources)if(prev.modern)suppressed.add(prev.key);
  }
  for(const[key,item]of pairEntries){
    const target=item.target,entry=item.entry;
    const rows=Array.isArray(result[target])?result[target]:[];
    const remaining=rows.filter(row=>_stockDurablePairKey(prefix,target,row)!==key);
    const guarded=prefix===PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX
      && Array.isArray(entry.requiresTombstones)&&entry.requiresTombstones.length>0;
    if(item.removed!==true && !suppressed.has(key)
        && (!guarded || completed.has(key)))remaining.push({...entry});
    if(remaining.length)result[target]=remaining;
    else delete result[target];
  }
  return result;
}
function _persistDurableStockPair(prefix,target,entry,removed=false,retiredBy='') {
  const item={target:String(target||'').trim(),entry:{...entry},removed:removed===true,
    ...(removed && retiredBy ? {retiredBy:String(retiredBy)} : {})};
  if (!item.target || !entry?.sourceId) return false;
  if (!_stockPerPairStorageAvailable()) return false;
  const key=_stockDurablePairKey(prefix,item.target,item.entry);
  // lsSave swallows SecurityError / QuotaExceededError, so verify readback.
  // Never allow the caller to treat an unpersisted journal as safe to POST.
  lsSave(key,item);
  const saved=lsGet(key,null);
  return !!saved && JSON.stringify(saved)===JSON.stringify(item);
}
function _reloadCodeJournal() {
  _pendingSameTargetCodeAdditions=_readDurableStockJournal(
    PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,
    _pendingSameTargetCodeAdditions);
}
function _reloadSettingsRepairDebt() {
  _pendingSameTargetCodeSettingsRepairs=_readDurableStockJournal(
    PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY,PORTFOLIO_SETTINGS_DEBT_PAIR_PREFIX,
    _pendingSameTargetCodeSettingsRepairs);
}

function _hasSameTargetCodeSettingsRepairDebt(targetUrl) {
  _reloadSettingsRepairDebt();
  const entries=_pendingSameTargetCodeSettingsRepairs[String(targetUrl || '').trim()];
  return Array.isArray(entries) && entries.length>0;
}
function _getSameTargetCodeSettingsRepairs(targetUrl, sourceIdentity) {
  _reloadSettingsRepairDebt();
  const target = String(targetUrl || '').trim(), sourceId = String(sourceIdentity || '').trim();
  const list = _pendingSameTargetCodeSettingsRepairs[target];
  return sourceId && Array.isArray(list)
    ? list.filter(item => item?.sourceId === sourceId).map(item => ({...item})) : [];
}
function _rememberSameTargetCodeSettingsRepairs(targetUrl, sourceIdentity, changes) {
  const target = String(targetUrl || '').trim(), sourceId = String(sourceIdentity || '').trim();
  if (!target || !sourceId || !Array.isArray(changes) || !changes.length) return false;
  _reloadSettingsRepairDebt();
  const list = Array.isArray(_pendingSameTargetCodeSettingsRepairs[target])
    ? _pendingSameTargetCodeSettingsRepairs[target] : [];
  for (const item of changes) {
    const previousName = String(item?.previousName || '').trim();
    const previousCode = String(item?.previousCode || '').trim();
    const name = String(item?.name || '').trim();
    const code = String(item?.code || '').trim();
    if (!previousName || !previousCode || !name || !code) return false;
    const metadataOnly=item.metadataOnly === true;
    const userFields=metadataOnly ? _stockPendingAppendUserFields(item.userFields||{}) : {};
    const match=list.find(entry => entry.sourceId === sourceId
      && entry.previousName === previousName && entry.previousCode === previousCode
      && entry.name === name && entry.code === code
      && (entry.metadataOnly === true) === metadataOnly);
    if (!match) {
      const fresh={sourceId,previousName,previousCode,name,code,metadataOnly,
        ...(metadataOnly && Object.prototype.hasOwnProperty.call(item,'userFields')
          ? {userFields} : {})};
      if (_stockPerPairStorageAvailable()
          && !_persistDurableStockPair(PORTFOLIO_SETTINGS_DEBT_PAIR_PREFIX,target,fresh))
        return false;
      list.push(fresh);
    } else if (metadataOnly && Object.prototype.hasOwnProperty.call(item,'userFields')) {
      // If the user changed C's allocation after a failed first append, the
      // latest same-source journal supersedes older, uncommitted repair debt.
      // Only exact identity+source matches may refresh these narrow fields.
      const updated={...match,userFields};
      if (_stockPerPairStorageAvailable()
          && !_persistDurableStockPair(PORTFOLIO_SETTINGS_DEBT_PAIR_PREFIX,target,updated))
        return false;
      match.userFields=userFields;
    }
  }
  _pendingSameTargetCodeSettingsRepairs[target] = list;
  lsSave(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY, _pendingSameTargetCodeSettingsRepairs);
  if (!_stockPerPairStorageAvailable()) {
    const persisted=lsGet(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY,null);
    return !!persisted && Array.isArray(persisted[target])
      && changes.every(change=>persisted[target].some(entry=>entry.sourceId===sourceId
        && entry.previousName===String(change.previousName||'').trim()
        && entry.previousCode===String(change.previousCode||'').trim()
        && entry.name===String(change.name||'').trim()
        && entry.code===String(change.code||'').trim()));
  }
  return true;
}
function _forgetSameTargetCodeSettingsRepairs(targetUrl, sourceIdentity, changes) {
  const target = String(targetUrl || '').trim(), sourceId = String(sourceIdentity || '').trim();
  if (!target || !sourceId || !Array.isArray(changes) || !changes.length) return false;
  _reloadSettingsRepairDebt();
  const list = _pendingSameTargetCodeSettingsRepairs[target];
  if (!Array.isArray(list)) return true;
  const remaining = list.filter(entry => entry.sourceId !== sourceId || !changes.some(item =>
    entry.previousName === item.previousName && entry.previousCode === item.previousCode
    && entry.name === item.name && entry.code === item.code
    && (entry.metadataOnly === true) === (item.metadataOnly === true)));
  if (remaining.length === list.length) return true;
  const next={..._pendingSameTargetCodeSettingsRepairs};
  if(remaining.length) next[target]=remaining;
  else delete next[target];
  if(_stockPerPairStorageAvailable()) {
    for(const entry of list) {
      if(!remaining.includes(entry)
          && !_persistDurableStockPair(PORTFOLIO_SETTINGS_DEBT_PAIR_PREFIX,target,entry,true))
        return false; // Keep ALL unverified repair debt for later reconciliation.
    }
    _pendingSameTargetCodeSettingsRepairs=next;
    if(Object.keys(next).length) lsSave(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY,next);
    else lsRemove(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY);
    return true;
  }
  if(Object.keys(next).length) lsSave(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY,next);
  else lsRemove(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY);
  const verified=lsGet(PORTFOLIO_PENDING_CODE_SETTINGS_REPAIRS_KEY,null);
  if(Object.keys(next).length && JSON.stringify(verified)!==JSON.stringify(next))
    return false;
  if(!Object.keys(next).length && verified!==null) return false;
  _pendingSameTargetCodeSettingsRepairs=next;
  return true;
}
// Persist strictly scoped user-entered fields for an explicitly journaled
// brand-new (name,code) pair. Never infer a replacement source or mutate an
// existing stock's Settings through this recovery journal.
function _stockPendingAppendUserFields(item) {
  const out={};
  if (item && Object.prototype.hasOwnProperty.call(item,'targetWeight')
      && item.targetWeight !== '' && Number.isFinite(Number(item.targetWeight))
      && Number(item.targetWeight)>=0 && Number(item.targetWeight)<=100)
    out.targetWeight=Number(item.targetWeight);
  if (item && typeof item.notes==='string')
    out.notes=item.notes.slice(0,4000);
  return out;
}
function _refreshSameTargetPendingAppendFields(targetUrl,sourceId,items) {
  _reloadCodeJournal();
  const target=String(targetUrl||'').trim(),source=String(sourceId||'').trim();
  const entries=_pendingSameTargetCodeAdditions[target];
  if (!target || !source || !Array.isArray(items)) return false;
  if (!Array.isArray(entries)) return true;
  const byPair=new Map(items.filter(ep=>ep?.name && ep?.code).map(ep=>[
    JSON.stringify([String(ep.name).trim(),String(ep.code).trim()]),ep
  ]));
  let changed=false;
  entries.forEach(entry=>{
    if (entry?.sourceId!==source || entry.replaces) return;
    const value=byPair.get(JSON.stringify([entry.name,entry.code]));
    if (!value) return;
    const fields=_stockPendingAppendUserFields(value);
    if (JSON.stringify(entry.userFields||{})!==JSON.stringify(fields)) {
      const next={...entry,userFields:fields};
      if (_stockPerPairStorageAvailable()
          && !_persistDurableStockPair(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,next)) {
        // Preserve uncommitted edits; network writes must fail closed.
        changed=null;
        return;
      }
      entry.userFields=fields;
      if (changed!==null) changed=true;
    }
  });
  if (changed===null) return false;
  if (changed) lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,_pendingSameTargetCodeAdditions);
  // No mutation is also a successful preflight, provided any pending
  // registration has a verifiably durable exact-pair record.
  // Legacy source-pinned replacements need durable v2 provenance just as
  // much as append-only registrations. Otherwise A->B can flush Codes and
  // leave Settings A with no replayable identity proof after a tab crash.
  const relevant=entries.filter(entry=>entry?.sourceId===source);
  if (!_stockPerPairStorageAvailable()) {
    const persisted=lsGet(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,null);
    const rows=Array.isArray(persisted?.[target])?persisted[target]:[];
    return relevant.every(entry=>rows.some(row=>row.sourceId===source
      && row.name===entry.name && String(row.code)===String(entry.code)
      && JSON.stringify(row.userFields||{})===JSON.stringify(entry.userFields||{})
      && JSON.stringify(row.replaces||{})===JSON.stringify(entry.replaces||{})));
  }
  return relevant.every(entry=>{
    const stored=lsGet(_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry),null);
    if(stored?.removed===true) return false;
    if(!stored?.entry && !_persistDurableStockPair(
        PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry)) return false;
    const verified=lsGet(_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry),null);
    return verified?.removed!==true && !!verified?.entry
      && JSON.stringify(verified.entry)===JSON.stringify(entry);
  });

}
function _recordSameTargetLocalCodeAddition(item, editSession) {
  const target = _currentGsheetSyncTarget();
  const code = typeof _normalizeSyncCode === 'function'
    ? _normalizeSyncCode(item?.code || '') : String(item?.code || '').trim();
  const name = String(item?.name || '').trim();
  const sourceId = String(editSession?.sourceId || '').trim();
  if (!target || !code || !name || !sourceId
      || typeof isStockMasterEditSessionCurrent !== 'function'
      || !isStockMasterEditSessionCurrent(editSession)) return false;
  _reloadCodeJournal();
  const records = Array.isArray(_pendingSameTargetCodeAdditions[target])
    ? _pendingSameTargetCodeAdditions[target] : [];
  const normalized = value => typeof _normalizeSyncCode === 'function'
    ? _normalizeSyncCode(value || '') : String(value || '').trim();
  const precedingName = String(item?.replaces?.name || '').trim();
  const precedingCode = normalized(item?.replaces?.code);
  // Compose uncommitted edits: A/1 -> B/2 -> C/3 must still replace A/1,
  // never pretend C/3 is a newly authorized append to an A/1 master.
  const prior = precedingName && precedingCode ? records.find(record =>
    record?.sourceId === sourceId && String(record.name || '').trim() === precedingName
    && normalized(record.code) === precedingCode) : null;
  const root = prior ? (prior.replaces || null)
    : (precedingName && precedingCode ? {name:precedingName, code:precedingCode} : null);
  // An edit that returns to the original canonical pair needs no replacement.
  if (prior && root && String(root.name || '').trim() === name
      && normalized(root.code) === code) {
    return _forgetSameTargetLocalCodeAddition(precedingName, precedingCode, target, sourceId);
  }
  const removed=records.filter(record=>record?.sourceId===sourceId
    && ((String(record.name||'').trim()===name && normalized(record.code)===code)
      || (prior && record===prior)));
  const others=records.filter(record=>record && !removed.includes(record));
  const waitingFor=removed.filter(entry=>String(entry.name||'').trim()!==name
    || normalized(entry.code)!==code).map(entry=>({name:entry.name,code:normalized(entry.code)}));
  // A locally unique fence binds this edit's successor to the exact
  // predecessor tombstones it wrote. No other tab can accidentally commit
  // this prepared journal by retiring B for a separate server transition.
  const transitionId=waitingFor.length
    ? String(Date.now())+'-'+Math.random().toString(36).slice(2) : '';
  const next={
    name, code, sourceId, type: String(item.assetType || item.type || '주식'),
    sector: String(item.sector || '기타'),
    currency: String(item.currency || 'KRW').toUpperCase(),
    market: String(item.market || '').toUpperCase(),
    ...(!root ? {userFields:_stockPendingAppendUserFields(item)} : {}),
    ...(root ? { replaces: {
      name:String(root.name).trim(), code:normalized(root.code)
    }} : {}),
    ...(waitingFor.length
      ? {requiresTombstones:waitingFor,transitionId,transitionCommitted:false} : {})
  };
  // A multi-step edit must not claim success until EVERY predecessor
  // tombstone was durably read back. Stage the new pair first, but never
  // publish the in-memory/legacy journal on an incomplete transition.
  const pairMode=_stockPerPairStorageAvailable();
  const committedNext=waitingFor.length ? {...next,transitionCommitted:true} : next;
  const nextMap={..._pendingSameTargetCodeAdditions,[target]:[...others,committedNext]};
  if (!pairMode) {
    lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,nextMap);
    if (JSON.stringify(lsGet(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,null))
        !== JSON.stringify(nextMap)) return false;
    _pendingSameTargetCodeAdditions=nextMap;
    return true;
  }
  const key=_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,next);
  const previousPair=lsGet(key,null);
  if (!_persistDurableStockPair(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,next))
    return false;
  const retired=[];
  // Another tab may finish A->B while C is merely prepared. If B was
  // already retired by that tab, we cannot safely publish C's older root A.
  // Reject the edit and require the user to retry against the new B master.
  const predecessorChanged=removed.some(entry=>{
    if(_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry)===key)
      return false;
    const predecessorKey=_stockDurablePairKey(
      PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry);
    const observed=lsGet(predecessorKey,null);
    return observed?.removed===true || (observed?.entry
      && JSON.stringify(observed.entry)!==JSON.stringify(entry));
  });
  if(predecessorChanged) {
    if (previousPair) lsSave(key,previousPair);
    else lsRemove(key);
    return false;
  }
  for (const entry of removed) {
    // Updating a pair in place has the same durable key; never tombstone it.
    if (_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry)===key)
      continue;
    if (!_persistStockRetirement(target,entry,transitionId)) {
      // A failed quota/security write must not leave BOTH A->B and A->C
      // active after a reload. Roll back the uncommitted new pair. Removal
      // usually works even when writes fail because the quota is exhausted.
      if (previousPair) lsSave(key,previousPair);
      else lsRemove(key);
      // Restore any predecessor already retired in this transition.
      for(const restored of retired)
        _persistDurableStockPair(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,restored);
      const rollback=lsGet(key,null);
      if ((previousPair && JSON.stringify(rollback)!==JSON.stringify(previousPair))
          || (!previousPair && rollback!==null)) {
        // Unsafe storage: never authorize a remote POST, even if the
        // browser still shows an old local edit.
        console.warn('[종목 저널] 저장 실패 후 신규 pair 롤백 확인 실패');
      }
      return false;
    }
    retired.push(entry);
  }
  // Claims are immutable and never overwrite the predecessor's v2 key.
  // A peer may commit A->B at ANY point: require the original B bytes to
  // remain unchanged before promotion as well as after readback.
  if (removed.some(entry=>{
    if(_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry)===key)
      return false;
    const seen=lsGet(_stockDurablePairKey(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry),null);
    return !seen || seen.removed===true
      || JSON.stringify(seen.entry)!==JSON.stringify(entry);
  })) {
    if(previousPair)lsSave(key,previousPair);
    else lsRemove(key);
    return false;
  }
  // Promotion is a SECOND verifiable write to the same exact successor key.
  // The prepared successor stays inert if its own commit cannot be persisted.
  if (waitingFor.length && !_persistDurableStockPair(
      PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,committedNext)) {
    if (previousPair) lsSave(key,previousPair);
    else lsRemove(key);
    for(const restored of retired)
      _persistDurableStockPair(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,restored);
    return false;
  }
  if(waitingFor.length) {
    const live=_readDurableStockJournal(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,
      PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,_pendingSameTargetCodeAdditions);
    if(!Array.isArray(live[target]) || !live[target].some(entry=>
        entry.sourceId===sourceId && entry.name===name
        && normalized(entry.code)===code && entry.transitionId===transitionId)) {
      // If another tab retired B during C's last write, never claim the
      // user edit or enqueue a server update with an obsolete A root.
      if(previousPair)lsSave(key,previousPair);
      else lsRemove(key);
      return false;
    }
  }
  _pendingSameTargetCodeAdditions=nextMap;
  lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,nextMap); // v1 compatibility only
  return true;
}

function _rebaseConfirmedSameTargetCodeReplacements(targetUrl, sourceIdentity, confirmed) {
  const target=String(targetUrl||'').trim(),sourceId=String(sourceIdentity||'').trim();
  if (!target || !sourceId || !Array.isArray(confirmed)) return false;
  _reloadCodeJournal();
  const records=Array.isArray(_pendingSameTargetCodeAdditions[target])
    ? _pendingSameTargetCodeAdditions[target] : [];
  // Work on copies. A failed v2 write MUST NOT announce a rebase in memory:
  // _reloadCodeJournal would subsequently restore its stale A->C root.
  const revised=records.map(entry=>({...entry,...(entry?.replaces
    ? {replaces:{...entry.replaces}} : {})}));
  const normalized=value=>typeof _normalizeSyncCode==='function'
    ? _normalizeSyncCode(value||'') : String(value||'').trim();
  let changed=false;
  for (const step of confirmed) {
    const beforeName=String(step.previousName||'').trim();
    const beforeCode=normalized(step.previousCode);
    const afterName=String(step.name||'').trim();
    const afterCode=normalized(step.code);
    if (!beforeName || !beforeCode || !afterName || !afterCode) continue;
    for (const record of revised) {
      if (record?.sourceId!==sourceId || !record.replaces) continue;
      if (String(record.replaces.name||'').trim()!==beforeName
          || normalized(record.replaces.code)!==beforeCode) continue;
      record.replaces={name:afterName,code:afterCode};
      if (Array.isArray(record.requiresTombstones)
          && record.requiresTombstones.length && record.transitionCommitted===true) {
        // The server readback already proved A->B. C is now an ordinary
        // same-source B->C edit, not a local A->C chain dependent on the
        // soon-to-be-retired B journal. Keeping the old claim would make C
        // disappear after the confirmed B is garbage-collected.
        delete record.requiresTombstones;
        delete record.transitionId;
        delete record.transitionCommitted;
      }
      changed=true;
    }
    // An in-flight A->B commit can overtake a local B->A revert. Preserve
    // proof of the newly confirmed B->A transition in the same workbook.
    const reverted=typeof EDITABLE_PRICES!=='undefined'
      ? EDITABLE_PRICES.find(ep=>String(ep?.name||'').trim()===beforeName
        && normalized(ep?.code)===beforeCode) : null;
    if (reverted && !revised.some(entry=>entry?.sourceId===sourceId
        && String(entry.name||'').trim()===beforeName
        && normalized(entry.code)===beforeCode)) {
      revised.push({
        name:beforeName,code:beforeCode,sourceId,
        type:String(reverted.assetType||reverted.type||'주식'),
        sector:String(reverted.sector||'기타'),
        currency:String(reverted.currency||'KRW').toUpperCase(),
        market:String(reverted.market||'').toUpperCase(),
        replaces:{name:afterName,code:afterCode}
      });
      changed=true;
    }
  }
  if (!changed) return true;
  const next={..._pendingSameTargetCodeAdditions,[target]:revised};
  if (_stockPerPairStorageAvailable()) {
    // Every changed pair must survive browser restart BEFORE the debt for
    // this confirmed server change can be retired. Never trust lsSave alone.
    for (let i=0;i<revised.length;i++) {
      if (revised[i]?.sourceId!==sourceId
          || (i<records.length
              && JSON.stringify(revised[i])===JSON.stringify(records[i]))) continue;
      if (!_persistDurableStockPair(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,revised[i]))
        return false;
    }
    _pendingSameTargetCodeAdditions=next;
    lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,next); // legacy only
    return true;
  }
  lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,next);
  if (JSON.stringify(lsGet(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,null))
      !== JSON.stringify(next)) return false;
  _pendingSameTargetCodeAdditions=next;
  return true;
}

function _getSameTargetLocalCodeAdditions(target, sourceIdentity) {
  _reloadCodeJournal();
  const entries = _pendingSameTargetCodeAdditions[String(target || '').trim()];
  const sourceId = String(sourceIdentity || '').trim();
  // A GAS /exec URL alone cannot identify the underlying spreadsheet: its
  // SS_ID can change without a URL change. Legacy unpinned entries are inert.
  return sourceId && Array.isArray(entries)
    ? entries.filter(e => e?.sourceId === sourceId).map(e => ({ ...e })) : [];
}
function _forgetSameTargetLocalCodeAddition(name, code, targetUrl, sourceIdentity) {
  _reloadCodeJournal();
  const target = String(targetUrl || _currentGsheetSyncTarget() || '').trim();
  const sourceId=String(sourceIdentity || (typeof _gsCodeMasterSourceIdentity!=='undefined'
    ? _gsCodeMasterSourceIdentity : '') || '').trim();
  const entries = _pendingSameTargetCodeAdditions[target];
  if (!target || !sourceId) return false;
  if (!Array.isArray(entries)) return true;
  const normName = String(name || '').trim();
  const normCode = typeof _normalizeSyncCode === 'function'
    ? _normalizeSyncCode(code || '') : String(code || '').trim();
  const remaining = entries.filter(entry => !(entry?.sourceId===sourceId
    && String(entry?.name || '').trim() === normName
    && (!normCode || String(entry?.code || '').trim() === normCode)));
  if (remaining.length === entries.length) return true;
  const next={..._pendingSameTargetCodeAdditions};
  if (remaining.length) next[target]=remaining;
  else delete next[target];
  if (_stockPerPairStorageAvailable()) {
    // A failed tombstone must never be treated as confirmed deletion:
    // otherwise the old per-pair proof resurrects after browser restart.
    for(const entry of entries) {
      if (!remaining.includes(entry)
          && !_persistDurableStockPair(PORTFOLIO_CODE_JOURNAL_PAIR_PREFIX,target,entry,true))
        return false;
    }
    _pendingSameTargetCodeAdditions=next;
    if (Object.keys(next).length) lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,next);
    else lsRemove(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY);
    return true;
  }
  // Legacy Storage without per-pair enumeration: only acknowledge delete
  // if the aggregate mutation itself was persisted and read back.
  if (Object.keys(next).length) lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,next);
  else lsRemove(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY);
  const verified=lsGet(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,null);
  if (Object.keys(next).length && JSON.stringify(verified)!==JSON.stringify(next))
    return false;
  if (!Object.keys(next).length && verified!==null) return false;
  _pendingSameTargetCodeAdditions=next;
  return true;
}



function _normalizePendingExplicitEmptyTradeSync(value) {
  if (!value || typeof value !== 'object') return null;
  const target = String(value.target || '').trim();
  // 연결 식별자가 없는 legacy/손상 pending은 다른 시트를 지울 수 있으므로 자동 재시도하지 않습니다.
  if (!target) return null;
  return {
    from: String(value.from || '').trim(),
    target
  };
}

function _normalizePendingExplicitEmptyTradeSyncMap(value) {
  const map = {};
  if (!value || typeof value !== 'object') return map;
  const legacy = _normalizePendingExplicitEmptyTradeSync(value);
  if (legacy) {
    map[legacy.target] = legacy;
    return map;
  }
  Object.values(value).forEach(entryValue => {
    const entry = _normalizePendingExplicitEmptyTradeSync(entryValue);
    if (entry) map[entry.target] = entry;
  });
  return map;
}

let _pendingExplicitEmptyTradeSyncByTarget = _normalizePendingExplicitEmptyTradeSyncMap(
  lsGet(PENDING_EMPTY_TRADE_SYNC_KEY, null)
);
const _pendingExplicitEmptyTradeSyncFlightsByTarget = new Map();
const _portfolioRemoteSyncQueuesByTarget = new Map();
let _portfolioRemoteSyncEpoch = 0;

function _queuePortfolioRemoteSync(target, runner) {
  const normalizedTarget = String(target || '').trim();
  if (!normalizedTarget) return Promise.resolve(false);
  const previous = _portfolioRemoteSyncQueuesByTarget.get(normalizedTarget) || Promise.resolve();
  const next = previous.then(runner, runner);
  _portfolioRemoteSyncQueuesByTarget.set(normalizedTarget, next);
  return next.finally(() => {
    if (_portfolioRemoteSyncQueuesByTarget.get(normalizedTarget) === next) {
      _portfolioRemoteSyncQueuesByTarget.delete(normalizedTarget);
    }
  });
}

function _normalizePortfolioRemoteDirtyEntry(value) {
  if (!value || typeof value !== 'object') return null;
  const target = String(value.target || '').trim();
  const epoch = Number(value.epoch) || 0;
  if (!target || epoch <= 0) return null;
  return {
    target,
    epoch,
    receiptProtocol: value.receiptProtocol === 1 ? 1 : 0,
    receiptScope: String(value.receiptScope || ''),
    legacyUntracked: value.legacyUntracked === true,
    tradeV2DeleteIds:Array.isArray(value.tradeV2DeleteIds)
      ?Array.from(new Set(value.tradeV2DeleteIds.map(String))).filter(Boolean):[],
    tradeV2Baseline:value.tradeV2Baseline
      && value.tradeV2Baseline.targetUrl===target
      && value.tradeV2Baseline.protocol===2
      && /^[0-9a-f]{64}$/.test(String(value.tradeV2Baseline.revision||''))
      && Array.isArray(value.tradeV2Baseline.trades)
      ?{targetUrl:target,protocol:2,revision:value.tradeV2Baseline.revision,
        trades:value.tradeV2Baseline.trades.map(t=>({...t}))}:null,
    trades: Array.isArray(value.trades) ? value.trades.map(t => ({ ...t })) : [],
    holdings: Array.isArray(value.holdings) ? value.holdings.map(h => ({ ...h })) : [],
    fundDirect: value.fundDirect && typeof value.fundDirect === 'object'
      ? JSON.parse(JSON.stringify(value.fundDirect))
      : {}
  };
}

function _normalizePortfolioRemoteDirtyMap(value) {
  const map = {};
  if (!value || typeof value !== 'object') return map;

  // 이전 단일 dirty 형식도 안전하게 target별 map으로 마이그레이션합니다.
  const legacy = _normalizePortfolioRemoteDirtyEntry(value);
  if (legacy) {
    map[legacy.target] = legacy;
    return map;
  }

  Object.values(value).forEach(entryValue => {
    const entry = _normalizePortfolioRemoteDirtyEntry(entryValue);
    if (!entry) return;
    map[entry.target] = entry;
  });
  return map;
}

let _portfolioRemoteDirtyByTarget = _normalizePortfolioRemoteDirtyMap(
  lsGet(PORTFOLIO_REMOTE_DIRTY_KEY, null)
);
Object.values(_portfolioRemoteDirtyByTarget).forEach(entry => {
  _portfolioRemoteSyncEpoch = Math.max(_portfolioRemoteSyncEpoch, Number(entry.epoch) || 0);
});

function _persistPortfolioRemoteDirtyMap() {
  if (Object.keys(_portfolioRemoteDirtyByTarget).length > 0) {
    lsSave(PORTFOLIO_REMOTE_DIRTY_KEY, _portfolioRemoteDirtyByTarget);
  } else {
    lsRemove(PORTFOLIO_REMOTE_DIRTY_KEY);
  }
}

function _markPortfolioRemoteDirty(deletedTradeIds) {
  const target = _currentGsheetSyncTarget();
  if (!target) return 0;
  const epoch = ++_portfolioRemoteSyncEpoch;
  const previous=_portfolioRemoteDirtyByTarget[target];
  // A confirmed UI delete remains explicit across debounce and offline
  // journal retries. Missing ledger rows are never independently inferred.
  const liveIds=new Set(rawTrades.map(t=>String(t.id||'')));
  const requestedDeleteIds=Array.from(new Set([
    ...(Array.isArray(previous?.tradeV2DeleteIds)?previous.tradeV2DeleteIds:[]),
    ...(Array.isArray(deletedTradeIds)?deletedTradeIds:[])
  ].map(String))).filter(id=>id && !liveIds.has(id));
  const pinned=typeof _tradeV2PinnedBaseline==='function'
    ?_tradeV2PinnedBaseline(target,typeof getGsheetConnectionGeneration==='function'
      ?getGsheetConnectionGeneration():null):null;
  const tradeV2Baseline=previous?.tradeV2Baseline ||
    (pinned?{targetUrl:target,protocol:2,revision:pinned.revision,
      trades:pinned.trades.map(t=>({...t}))}:null);
  // A just-created trade can be removed before the debounce or while
  // offline: absent a server preimage and an ATTEMPTED create receipt, this
  // is cancellation of a local create, NOT an authoritative server delete.
  const serverIds=new Set((tradeV2Baseline?.trades||[])
    .map(t=>String(t.id||'')));
  const receipt=typeof _readPortfolioRecoveryReceipts==='function'
    ?_readPortfolioRecoveryReceipts()?.[target]?.syncTradesV2:null;
  const attempted=receipt?.action==='syncTradesV2'&&receipt.attempted===true;
  let attemptedCreatedIds=new Set(),receiptUnparseable=false;
  if(attempted){
    try{
      const submitted=JSON.parse(receipt.params?.data||'[]');
      if(!Array.isArray(submitted))throw Error('INVALID_RECEIPT_ROWS');
      attemptedCreatedIds=new Set(submitted.map(t=>String(t.id||'')));
    }catch(ignore){receiptUnparseable=true;}
  }
  const tradeV2DeleteIds=requestedDeleteIds.filter(id=>
    !tradeV2Baseline||serverIds.has(id)||attemptedCreatedIds.has(id)||
    receiptUnparseable);
  _portfolioRemoteDirtyByTarget[target] = {
    target,
    epoch,
    receiptProtocol: 1,
    receiptScope: 'task_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2),
    legacyUntracked: !!(_portfolioRemoteDirtyByTarget[target] && (_portfolioRemoteDirtyByTarget[target].receiptProtocol !== 1 || _portfolioRemoteDirtyByTarget[target].legacyUntracked)),
    tradeV2DeleteIds,
    tradeV2Baseline,
    trades: rawTrades.map(t => ({ ...t })),
    holdings: rawHoldings.map(h => ({ ...h })),
    fundDirect: (typeof fundDirect === 'object' && fundDirect)
      ? JSON.parse(JSON.stringify(fundDirect))
      : {}
  };
  _persistPortfolioRemoteDirtyMap();
  return epoch;
}

// Consume an explicit deletion ONLY when the server readback confirms the
// old trade ID is absent and the full revision has been verified. Persist
// the advanced v2 baseline with the dirty journal before any later Settings
// step, so a Settings retry cannot delete the same ID a second time.
function _acknowledgePortfolioTradeV2Sync(target,oldBaseline,verified) {
  const dirty=_portfolioRemoteDirtyByTarget[target];
  if(!dirty||!dirty.tradeV2Baseline)return true;
  if(dirty.tradeV2Baseline.revision!==oldBaseline?.revision||
      !verified||!Array.isArray(verified.trades)||
      !/^[0-9a-f]{64}$/.test(String(verified.revision||'')))
    return false;
  const existing=new Set(verified.trades.map(t=>String(t.id||'')));
  const removed=new Set((oldBaseline.trades||[])
    .map(t=>String(t.id||'')).filter(id=>id&&!existing.has(id)));
  const oldSnapshot={...dirty,
    tradeV2DeleteIds:[...(dirty.tradeV2DeleteIds||[])],
    tradeV2Baseline:dirty.tradeV2Baseline};
  dirty.tradeV2DeleteIds=(dirty.tradeV2DeleteIds||[])
    .filter(id=>!removed.has(String(id)));
  dirty.tradeV2Baseline={targetUrl:target,protocol:2,
    revision:verified.revision,trades:verified.trades.map(t=>({...t}))};
  _persistPortfolioRemoteDirtyMap();
  const read=typeof lsGet==='function'
    ?lsGet(PORTFOLIO_REMOTE_DIRTY_KEY,{})?.[target]:null;
  if(read&&read.tradeV2Baseline?.revision===verified.revision &&
      JSON.stringify(read.tradeV2DeleteIds||[])===
      JSON.stringify(dirty.tradeV2DeleteIds))return true;
  // Do not advertise local completion on a non-durable acknowledgement.
  Object.assign(dirty,oldSnapshot);
  return false;
}

function _clearPortfolioRemoteDirty(epoch, target) {
  const normalizedTarget = String(target || '').trim();
  const current = _portfolioRemoteDirtyByTarget[normalizedTarget];
  if (!current) return true;
  if (current.epoch !== epoch || current.target !== normalizedTarget) return false;
  delete _portfolioRemoteDirtyByTarget[normalizedTarget];
  _persistPortfolioRemoteDirtyMap();
  return true;
}

function _getPortfolioRemoteDirty() {
  const currentTarget = _currentGsheetSyncTarget();
  if (!currentTarget) return null;
  return _portfolioRemoteDirtyByTarget[currentTarget] || null;
}

function _isPortfolioRemoteSyncPending() {
  const currentTarget = _currentGsheetSyncTarget();
  return !!_getPortfolioRemoteDirty()
    || !!_saveHoldingsGasTimer
    || !!_pendingExplicitEmptyTradeSyncFlightsByTarget.get(currentTarget)
    || !!_getPendingExplicitEmptyTradeSync(currentTarget);
}

function _portfolioPayloadSignature(trades, holdings, directFunds) {
  return JSON.stringify({
    trades: Array.isArray(trades) ? trades : [],
    holdings: Array.isArray(holdings) ? holdings : [],
    fundDirect: directFunds && typeof directFunds === 'object' ? directFunds : {}
  });
}

function _portfolioDirtySignature(dirty) {
  if (!dirty) return '';
  return _portfolioPayloadSignature(dirty.trades, dirty.holdings, dirty.fundDirect);
}

// An empty generic dirty record has no explicit ledger-deletion permission.
// Keep it out of the upload path; the Update button can archive this marker
// before an authoritative pull, with no loss of local financial data.
function _isEmptyPortfolioDirtyWithoutDeleteIntent(dirty) {
  return !!dirty && dirty.trades.length === 0 && dirty.holdings.length === 0
    && Object.keys(dirty.fundDirect || {}).length === 0
    && !_getPendingExplicitEmptyTradeSync(dirty.target);
}

function _canRestoreEmptyPortfolioDirty(dirty) {
  return _isEmptyPortfolioDirtyWithoutDeleteIntent(dirty)
    && !rawTrades.length && !rawHoldings.length && !Object.keys(fundDirect || {}).length
    && !_saveHoldingsGasTimer && !_portfolioRemoteSyncQueuesByTarget.has(dirty.target)
    && !_pendingExplicitEmptyTradeSyncFlightsByTarget.has(dirty.target);
}

function _archiveEmptyPortfolioDirtyForRestore(verifiedEpoch) {
  const dirty = _getPortfolioRemoteDirty();
  if (!_isEmptyPortfolioDirtyWithoutDeleteIntent(dirty)) return 'NONE';
  if (dirty.epoch !== verifiedEpoch) return 'BUSY';
  if (_saveHoldingsGasTimer || _portfolioRemoteSyncQueuesByTarget.has(dirty.target)
      || _pendingExplicitEmptyTradeSyncFlightsByTarget.has(dirty.target)) return 'BUSY';
  const key = 'portfolio_empty_dirty_restore_archive_v1';
  const previous = lsGet(key, {});
  const archive = previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {};
  const record = { ...dirty, archivedAt: new Date().toISOString() };
  archive[dirty.target] = record;
  lsSave(key, archive);
  // Never clear a journal unless the backup is actually readable.
  const saved = lsGet(key, {})?.[dirty.target];
  if (!saved || saved.epoch !== dirty.epoch || saved.target !== dirty.target
      || _portfolioDirtySignature(saved) !== _portfolioDirtySignature(dirty)) return 'BACKUP_FAILED';
  return _clearPortfolioRemoteDirty(dirty.epoch, dirty.target) ? 'ARCHIVED' : 'BUSY';
}

async function _retryPortfolioRemoteDirtySync(options) {
  const targetUrl = String(options?.targetUrl || _currentGsheetSyncTarget() || '').trim();
  if (!targetUrl) return false;
  const allowDuringRestore = options?.allowDuringRestore === true;

  return _queuePortfolioRemoteSync(targetUrl, async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const dirty = _portfolioRemoteDirtyByTarget[targetUrl];
      if (!dirty) return true;
      if (typeof _hasPortfolioReceiptProtocol === 'function' && _hasPortfolioReceiptProtocol(targetUrl)
          && (dirty.receiptProtocol !== 1 || dirty.legacyUntracked)) {
        options?.onFailure?.('LEGACY_SAVE_UNCONFIRMED');
        return false;
      }
      if (allowDuringRestore && _isEmptyPortfolioDirtyWithoutDeleteIntent(dirty)) {
        options?.onFailure?.('EMPTY_WITHOUT_DELETE_INTENT');
        return false;
      }
      const generation = typeof getGsheetConnectionGeneration === 'function'
        ? getGsheetConnectionGeneration()
        : null;
      // 웹이 먼저 배포되고 GAS는 아직 이전 버전이면 해당 전송은 완료 기록이 없다.
      // 서버 업그레이드 후 추적 가능한 신규 요청으로 오인하지 않도록 보존한다.
      if (typeof _hasPortfolioReceiptProtocol === 'function' && !_hasPortfolioReceiptProtocol(targetUrl)) {
        const outstanding = typeof _readPortfolioRecoveryReceipts === 'function'
          ? _readPortfolioRecoveryReceipts()[targetUrl] || {} : {};
        if (Object.values(outstanding).some(record => record?.attempted && record.completed !== true)) {
          options?.onFailure?.('SYNC_RECEIPT_UNAVAILABLE');
          return false;
        }
        dirty.legacyUntracked = true;
        _persistPortfolioRemoteDirtyMap();
      }
      const holdingsRequired = dirty.holdings.length > 0 || Object.keys(dirty.fundDirect || {}).length > 0;
      const tradesRequired = dirty.trades.length > 0;
      // Validate the entire pinned ledger before starting concurrent writes:
      // a blocked trade must not leave a newer remote holdings snapshot behind.
      if (allowDuringRestore && (typeof isPinnedRestorePortfolioMasterComplete !== 'function'
          || !isPinnedRestorePortfolioMasterComplete(
            dirty.trades, dirty.holdings, dirty.fundDirect, options?.masterCodesOverride
          ))) {
        options?.onFailure?.('MASTER_VALIDATION_FAILED');
        return false;
      }
      // A terminal V2 FAILED receipt cannot be replayed. Inspect the
      // authenticated server state BEFORE even attempting syncHoldings:
      // otherwise each PC reload reissues a holdings save, then fails on
      // the same trade receipt without making any recovery progress.
      // No financial write or local marker change is allowed here.
      if (tradesRequired && dirty.tradeV2Baseline
          && typeof _readPortfolioRecoveryReceipts === 'function') {
        const failedRecord=_readPortfolioRecoveryReceipts()?.[targetUrl]?.syncTradesV2;
        if (failedRecord?.attempted===true
            && !failedRecord.readbackConfirmedRevision
            && failedRecord.action==='syncTradesV2' && failedRecord.id
            && failedRecord.params?.tradeLedgerProtocolVersion==='2') {
          let receipt;
          try {
            receipt=await requestGsheetFormJson('getPortfolioSyncReceipt',{
              ...failedRecord.params,kind:'syncTradesV2',
              operationId:failedRecord.id
            },{targetUrl,generation,timeoutMs:15000,retry:0,
              preserveError:true});
          }catch(ignore){receipt=null;}
          const identified=receipt?.status==='ok'
            && receipt.kind==='syncTradesV2'
            && receipt.operationId===failedRecord.id;
          if (!identified || !['COMPLETE','FAILED','PARTIAL','CHANGED',
              'NOT_FOUND','BUSY','UNKNOWN','CONFLICT'].includes(receipt.receiptState)) {
            options?.onFailure?.('SYNC_RECEIPT_UNVERIFIED');
            return false;
          }
          if (receipt.receiptState==='FAILED') {
            options?.onFailure?.('SYNC_RECEIPT_FAILED');
            return false;
          }
          // All other states retain the original v2 preflight CAS,
          // replay and protected readback gates unchanged.
        }
      }
      // 두 저장은 서버에서 같은 ScriptLock을 사용한다. 복구 시 동시에 보내면
      // 보유 저장이 잠금을 기다리다가 브라우저 시간 제한에 걸릴 수 있다.
      const holdingsResult = typeof syncHoldingsToGsheet === 'function'
          ? syncHoldingsToGsheet({
              targetUrl,
              generation,
              allowDuringRestore,
              recoveryWrite: true,
              recoveryScope: dirty.receiptScope,
              holdingsOverride: dirty.holdings,
              fundDirectOverride: dirty.fundDirect,
              masterCodesOverride: options?.masterCodesOverride
            })
          : Promise.resolve(null);
      const holdingsResponse = await holdingsResult;
      if (holdingsRequired && holdingsResponse?.status !== 'ok') {
        options?.onFailure?.(holdingsResponse?.errorCode === 'CLIENT_TIMEOUT'
          ? 'HOLDINGS_SAVE_TIMEOUT' : String(holdingsResponse?.errorCode || '').startsWith('SYNC_RECEIPT_') ? holdingsResponse.errorCode : 'HOLDINGS_SAVE_FAILED');
        return false;
      }
      const tradesResult = await (typeof syncTradesToGsheet === 'function'
          ? syncTradesToGsheet({
              targetUrl,
              generation,
              allowDuringRestore,
              recoveryWrite: true,
              recoveryScope: dirty.receiptScope,
              tradesOverride: dirty.trades,
              masterCodesOverride: options?.masterCodesOverride
            })
          : Promise.resolve(null));
      const holdingsOk = !holdingsRequired || holdingsResponse?.status === 'ok';
      const tradesOk = !tradesRequired
        || (tradesResult?.status === 'ok' && tradesResult?.saveState !== 'partial');
      if (!holdingsOk || !tradesOk) {
        options?.onFailure?.(!holdingsOk ? 'HOLDINGS_SAVE_FAILED'
          : tradesResult?.errorCode === 'CLIENT_TIMEOUT' ? 'TRADES_SAVE_TIMEOUT' : String(tradesResult?.errorCode || '').startsWith('SYNC_RECEIPT_') ? tradesResult.errorCode : 'TRADES_SAVE_FAILED');
        return false;
      }

      // 직접펀드는 Settings의 fundDirect가 authoritative 원천입니다.
      const settingsOk = typeof saveSettings === 'function'
        ? await saveSettings(true, {
            targetUrl,
            generation,
            allowDuringRestore,
            settingsPatch: { fundDirect: dirty.fundDirect }
          })
        : false;
      if (!settingsOk) {
        options?.onFailure?.('FUND_SETTINGS_SAVE_FAILED');
        return false;
      }

      const latest = _portfolioRemoteDirtyByTarget[targetUrl];
      if (!latest) return true;
      if (latest.epoch !== dirty.epoch) continue;
      return _clearPortfolioRemoteDirty(dirty.epoch, targetUrl);
    }
    return false;
  });
}

function _restorePortfolioRemoteDirtyPayload() {
  const dirty = _getPortfolioRemoteDirty();
  if (!dirty) return false;
  rawTrades.length = 0;
  dirty.trades.forEach(t => rawTrades.push({ ...t }));
  rawHoldings.length = 0;
  dirty.holdings.forEach(h => rawHoldings.push({ ...h }));
  Object.keys(fundDirect).forEach(k => delete fundDirect[k]);
  Object.assign(fundDirect, JSON.parse(JSON.stringify(dirty.fundDirect || {})));
  return true;
}

function _persistPendingExplicitEmptyTradeSyncMap() {
  if (Object.keys(_pendingExplicitEmptyTradeSyncByTarget).length > 0) {
    lsSave(PENDING_EMPTY_TRADE_SYNC_KEY, _pendingExplicitEmptyTradeSyncByTarget);
  } else {
    lsRemove(PENDING_EMPTY_TRADE_SYNC_KEY);
  }
}

function _setPendingExplicitEmptyTradeSync(value, targetOverride) {
  const normalized = _normalizePendingExplicitEmptyTradeSync(value);
  const target = String(normalized?.target || targetOverride || _currentGsheetSyncTarget() || '').trim();
  if (!target) return null;
  if (normalized) {
    _pendingExplicitEmptyTradeSyncByTarget[target] = { ...normalized, target };
  } else {
    delete _pendingExplicitEmptyTradeSyncByTarget[target];
  }
  _persistPendingExplicitEmptyTradeSyncMap();
  return _pendingExplicitEmptyTradeSyncByTarget[target] || null;
}

function _getPendingExplicitEmptyTradeSync(targetOverride) {
  const target = String(targetOverride || _currentGsheetSyncTarget() || '').trim();
  if (!target) return null;
  return _pendingExplicitEmptyTradeSyncByTarget[target] || null;
}

async function _retryPendingExplicitEmptyTradeSync(options) {
  const requestedTarget = String(options?.targetUrl || _currentGsheetSyncTarget() || '').trim();
  if (!requestedTarget) return false;
  const existingFlight = _pendingExplicitEmptyTradeSyncFlightsByTarget.get(requestedTarget);
  if (existingFlight) return existingFlight;

  const flight = _queuePortfolioRemoteSync(requestedTarget, async () => {
    const pendingEmptySync = _getPendingExplicitEmptyTradeSync(requestedTarget);
    if (!pendingEmptySync) return 'none';
    const retryTarget = pendingEmptySync.target;
    const retryGeneration = typeof getGsheetConnectionGeneration === 'function'
      ? getGsheetConnectionGeneration()
      : null;
    const allowDuringRestore = options?.allowDuringRestore === true;
    const restoreInProgress = typeof _gsPortfolioRestoreRequired !== 'undefined'
      && _gsPortfolioRestoreRequired === true;
    const preferCurrentPortfolio = options?.preferCurrentPortfolio === true
      && rawTrades.length > 0;

    const currentRecoverySignature = () => _portfolioPayloadSignature(
      rawTrades,
      rawHoldings,
      typeof fundDirect === 'object' && fundDirect ? fundDirect : {}
    );

    const syncCurrentTrades = async () => {
      if (restoreInProgress && !preferCurrentPortfolio) return false;
      if (rawTrades.length === 0) return false;

      for (let attempt = 0; attempt < 6; attempt++) {
        const recoverySignature = currentRecoverySignature();
        const recoveryTrades = rawTrades.map(t => ({ ...t }));
        const recoveryHoldings = rawHoldings.map(h => ({ ...h }));
        const recoveryFundDirect = (typeof fundDirect === 'object' && fundDirect)
          ? JSON.parse(JSON.stringify(fundDirect))
          : {};
        if (allowDuringRestore && (typeof isPinnedRestorePortfolioMasterComplete !== 'function'
            || !isPinnedRestorePortfolioMasterComplete(
              recoveryTrades, recoveryHoldings, recoveryFundDirect, options?.masterCodesOverride
            ))) return false;
        const [holdingsResult, tradesResult] = await Promise.all([
          typeof syncHoldingsToGsheet === 'function'
            ? syncHoldingsToGsheet({
                targetUrl: retryTarget,
                generation: retryGeneration,
                allowDuringRestore,
                holdingsOverride: recoveryHoldings,
                fundDirectOverride: recoveryFundDirect,
                masterCodesOverride: options?.masterCodesOverride
              })
            : Promise.resolve(null),
          typeof syncTradesToGsheet === 'function'
            ? syncTradesToGsheet({
                targetUrl: retryTarget,
                generation: retryGeneration,
                allowDuringRestore,
                tradesOverride: recoveryTrades,
                masterCodesOverride: options?.masterCodesOverride
              })
            : Promise.resolve(null)
        ]);
        const holdingsOk = holdingsResult?.status === 'ok';
        const tradesOk = tradesResult?.status === 'ok' && tradesResult?.saveState !== 'partial';
        if (!holdingsOk || !tradesOk) break;

        const settingsOk = typeof saveSettings === 'function'
          ? await saveSettings(true, {
              targetUrl: retryTarget,
              generation: retryGeneration,
              allowDuringRestore,
              settingsPatch: { fundDirect: recoveryFundDirect }
            })
          : false;
        if (!settingsOk) break;
        if (currentRecoverySignature() !== recoverySignature) continue;

        const currentPending = _getPendingExplicitEmptyTradeSync(retryTarget);
        if (currentPending === pendingEmptySync) _setPendingExplicitEmptyTradeSync(null, retryTarget);
        const dirty = _portfolioRemoteDirtyByTarget[retryTarget];
        if (dirty && _portfolioDirtySignature(dirty) === recoverySignature) {
          _clearPortfolioRemoteDirty(dirty.epoch, retryTarget);
        }
        return 'current';
      }

      if (!options?.quiet && typeof showToast === 'function') {
        showToast('새 거래의 서버 저장이 확인되지 않았습니다. 같은 거래를 다시 입력하기 전에 마지막 서버 저장 결과를 확인해 주세요.', 'warn', 7000);
      }
      return false;
    };

    if ((!restoreInProgress || preferCurrentPortfolio) && rawTrades.length > 0) return syncCurrentTrades();

    const pinnedFundDirect = (typeof fundDirect === 'object' && fundDirect)
      ? JSON.parse(JSON.stringify(fundDirect))
      : {};
    // Empty-ledger retries still write holdings and Settings.fundDirect.
    if (allowDuringRestore && (typeof isPinnedRestorePortfolioMasterComplete !== 'function'
        || !isPinnedRestorePortfolioMasterComplete(
          [], [], pinnedFundDirect, options?.masterCodesOverride
        ))) return false;
    const holdingsResult = typeof syncHoldingsToGsheet === 'function'
      ? await syncHoldingsToGsheet({
          allowEmpty: true,
          targetUrl: retryTarget,
          generation: retryGeneration,
          allowDuringRestore,
          holdingsOverride: [],
          fundDirectOverride: pinnedFundDirect,
          masterCodesOverride: options?.masterCodesOverride
        })
      : null;

    if (retryGeneration !== null
        && (typeof getGsheetConnectionGeneration !== 'function'
          || getGsheetConnectionGeneration() !== retryGeneration)) {
      return false;
    }
    if ((!restoreInProgress || preferCurrentPortfolio) && rawTrades.length > 0) return syncCurrentTrades();

    const tradesResult = typeof syncTradesToGsheet === 'function'
      ? await syncTradesToGsheet({
          allowEmpty: true,
          rebuildFrom: pendingEmptySync.from || '',
          targetUrl: retryTarget,
          generation: retryGeneration,
          allowDuringRestore,
          tradesOverride: []
        })
      : null;

    if (retryGeneration !== null
        && (typeof getGsheetConnectionGeneration !== 'function'
          || getGsheetConnectionGeneration() !== retryGeneration)) {
      return false;
    }
    if ((!restoreInProgress || preferCurrentPortfolio) && rawTrades.length > 0) return syncCurrentTrades();

    const holdingsOk = holdingsResult?.status === 'ok';
    const tradesOk = tradesResult?.status === 'ok' && tradesResult?.saveState !== 'partial';
    if (holdingsOk && tradesOk) {
      const settingsOk = typeof saveSettings === 'function'
        ? await saveSettings(true, {
            targetUrl: retryTarget,
            generation: retryGeneration,
            allowDuringRestore,
            settingsPatch: { fundDirect: pinnedFundDirect }
          })
        : false;
      if (!settingsOk) return false;

      const currentPending = _getPendingExplicitEmptyTradeSync(retryTarget);
      if (currentPending === pendingEmptySync) _setPendingExplicitEmptyTradeSync(null, retryTarget);
      const dirty = _portfolioRemoteDirtyByTarget[retryTarget];
      const emptySignature = _portfolioPayloadSignature([], [], pinnedFundDirect);
      if (dirty && _portfolioDirtySignature(dirty) === emptySignature) {
        _clearPortfolioRemoteDirty(dirty.epoch, retryTarget);
      }
      return 'empty';
    }

    if (tradesResult?.affectedFrom) {
      const currentPending = _getPendingExplicitEmptyTradeSync(retryTarget);
      if (currentPending === pendingEmptySync) {
        _setPendingExplicitEmptyTradeSync({
          from: String(tradesResult.affectedFrom || pendingEmptySync.from || ''),
          target: retryTarget
        });
      }
    }
    if (!options?.quiet && typeof showToast === 'function') {
      showToast('빈 거래/보유 원장 동기화가 완료되지 않았습니다. 새로고침 후에도 자동 재시도합니다.', 'warn', 7000);
    }
    return false;
  });

  _pendingExplicitEmptyTradeSyncFlightsByTarget.set(requestedTarget, flight);
  try {
    return await flight;
  } finally {
    if (_pendingExplicitEmptyTradeSyncFlightsByTarget.get(requestedTarget) === flight) {
      _pendingExplicitEmptyTradeSyncFlightsByTarget.delete(requestedTarget);
    }
  }
}

function saveHoldings(options) {
  if(typeof _portfolioReduceLedger==='function'&&rawTrades.length){
    const checked=_portfolioReduceLedger(rawTrades);
    if(checked.issues.length){_portfolioLedgerIssues=checked.issues;showToast('원장 정합성 미확인: '+checked.issues.length+'건 · 저장/동기화 보류','warn');return false;}
  }
  const allowEmptyTradeSyncRequested = options?.allowEmptyTradeSync === true;
  const emptyTradeSyncFrom = String(options?.emptyTradeSyncFrom || '').trim();
  // ── 1단계: localStorage는 즉시 저장 (UI 반응성 유지)
  try {
    lsSave(HOLDINGS_KEY, rawHoldings);
    lsSave(STOCKCODE_KEY, STOCK_CODE);
    lsSave(EDITABLES_KEY, EDITABLE_PRICES);
    lsSave(TRADES_KEY, rawTrades);
    // SECTOR_COLORS: var() 문자열 → hex 변환 후 저장 (도넛 색상 깨짐 방지)
    Object.keys(SECTOR_COLORS).forEach(k => {
      if (typeof SECTOR_COLORS[k] === 'string' && SECTOR_COLORS[k].startsWith('var('))
        SECTOR_COLORS[k] = resolveColor(SECTOR_COLORS[k]);
    });
    lsSave(SECTOR_COLORS_KEY, SECTOR_COLORS);
    lsSave(FUNDDIRECT_KEY, fundDirect);
    // ★ LOAN / REAL_ESTATE도 localStorage에 저장 (부동산탭 데이터 유지)
    if (typeof LOAN !== 'undefined') lsSave(LOAN_KEY, LOAN);
    if (typeof REAL_ESTATE !== 'undefined') lsSave(REALESTATE_KEY, REAL_ESTATE);
    // 현재가 캐시 저장
    if (Object.keys(savedPrices).length > 0) savePriceCache();
    saveAcctColors();
    saveAcctOrder();
    const badge = $el('holdingsSavedBadge');
    if (badge) {
      badge.style.display = 'inline';
      clearTimeout(badge._t);
      badge._t = setTimeout(() => { badge.style.display = 'none'; }, 2000);
    }
  } catch(e) {
    console.error('saveHoldings 실패:', e);
    showToast('저장 실패: ' + e.message + ' · 브라우저 설정에서 로컬 저장소를 허용해주세요.', 'error', 5000);
    return false;
  }

  // ── 2단계: GAS 동기화는 300ms debounce — 연속 호출 시 마지막 1회만 전송
  // ★ saveSettings는 여기서 호출하지 않음 — loadSettings 도중 빈 DIVDATA를 덮어쓰는 문제 방지
  if (options?.skipGsheet) return;
  // 로컬 저장까지 성공한 실제 마지막 거래 삭제 경로만 원격 빈 원장 권한을 획득합니다.
  // 네트워크/GAS 부분 실패 시 삭제 최초 영향일을 localStorage에 남겨 새로고침 후에도 재시도합니다.
  if (allowEmptyTradeSyncRequested) {
    _setPendingExplicitEmptyTradeSync({
      from: emptyTradeSyncFrom || _getPendingExplicitEmptyTradeSync()?.from || '',
      target: _currentGsheetSyncTarget()
    });
  }
  // pending 실패 뒤 새 거래가 생겨도 성공 전에는 repair token을 지우지 않습니다.
  // debounce는 아래 _retryPendingExplicitEmptyTradeSync()의 rawTrades>0 분기로 현재 원장을 재전송합니다.
  // Persist explicit selected-deletion IDs with the v2 preimage. Otherwise
  // a successful local partial delete is rejected remotely as an omission.
  _markPortfolioRemoteDirty(options?.deletedTradeIds);
  const remoteSyncTarget = _currentGsheetSyncTarget();
  clearTimeout(_saveHoldingsGasTimer);
  _saveHoldingsGasTimer = setTimeout(async function() {
    _saveHoldingsGasTimer = null;
    const allowEmptyTradeSync = !!_getPendingExplicitEmptyTradeSync(remoteSyncTarget);
    if (typeof syncCodesToGsheet === 'function') syncCodesToGsheet();

    if (allowEmptyTradeSync) {
      await _retryPendingExplicitEmptyTradeSync({ targetUrl: remoteSyncTarget });
      return;
    }
    await _retryPortfolioRemoteDirtySync({ targetUrl: remoteSyncTarget });
  }, 300);
}

// ── LOAN / REAL_ESTATE 초기값 선언 (loadHoldings 복원보다 반드시 먼저 위치해야 함)
let LOAN = {
  originalAmt: 0,
  balance: 0,
  annualRate: 0,
  totalMonths: 0,
  remainingMonths: 0,
  startYear: _kstYear(),     // ★ KST 기준 현재 연도
  startDate: '',          // 대출실행일 (YYYY-MM-DD)
  monthlyInterestPaid: 0, // 실제 이자지급액 (원, 이번달 기준)
  totalInterestPaid: 0,   // 누적 이자 지급액 (대출 실행일부터 현재까지 합산)
};
let REAL_ESTATE = {
  currentValue: 0,        // 실거래가 (0이면 미입력)
  purchasePrice: 0,       // 매입가
  taxCost: 0,             // 취득세 등 세금
  interiorCost: 0,        // 인테리어 비용
  etcCost: 0,             // 기타 비용
  name: '보유 부동산',
  memo: '',
};

// ── 앱 시작 시 localStorage → rawHoldings 즉시 덮어쓰기
// rawHoldings 선언 직후, rows 계산 전에 실행
(function loadHoldings() {
  try {
    const savedH = lsGet(HOLDINGS_KEY, null);
    if (savedH && Array.isArray(savedH) && savedH.length > 0) {
      rawHoldings.length = 0;
      savedH.forEach(h => rawHoldings.push(h));
    }
    const savedC = lsGet(STOCKCODE_KEY, null);
    if (savedC) Object.assign(STOCK_CODE, savedC);
    // 거래 이력 불러오기
    const savedT = lsGet(TRADES_KEY, null);
    if (savedT && Array.isArray(savedT)) {
      rawTrades.length = 0;
      savedT.forEach(t => rawTrades.push(t));
      // ※ syncHoldingsFromTrades()는 EDITABLE_PRICES 로드 후 syncEditables()에서 호출
    }
    // EDITABLE_PRICES는 로드 후 재구성 (rawHoldings 기반으로 동기화)
    // LOAN / REAL_ESTATE 복원
    const savedLoan = lsGet(LOAN_KEY, null);
    if (savedLoan) { try { Object.assign(LOAN, savedLoan); } catch(e){} }
    const savedRE = lsGet(REALESTATE_KEY, null);
    if (savedRE) { try { Object.assign(REAL_ESTATE, savedRE); } catch(e){} }
    // fundDirect 복원
    const savedFD = lsGet(FUNDDIRECT_KEY, null);
    if (savedFD && typeof savedFD === 'object') { Object.keys(fundDirect).forEach(k => delete fundDirect[k]); Object.assign(fundDirect, savedFD); }
  } catch(e) {
    console.error('loadHoldings 실패:', e);
  }
})();

// PRICES STATE (선언을 computeRows 전으로 이동)
let savedPrices = {};
let savedPriceDates = {};
let lastUpdated = null;
// ★ [환율 연동] 통화별 원화 환율 캐시 (getPrices 응답에서 자동 갱신)
// { USD: 1380.5, JPY: 920.3, EUR: 1510.0, CNY: 190.5, HKD: 176.2 }
let exchangeRates = {};
let editedPrices = {};  // 현재가 편집기 임시 저장용

// ── 가격 캐시 localStorage 복원
(function restorePriceCache() {
  try {
    // GS 연동 모드에서는 가격 캐시를 로컬에서 복원하지 않음 (단일 소스: GSheet)
    if (lsGet(GSHEET_KEY, '')) {
      lsRemove(PRICES_KEY);
      lsRemove(PRICE_DATES_KEY);
      lsRemove(LAST_UPDATED_KEY);
      return;
    }
    const sp = lsGet(PRICES_KEY, null);
    if (sp) Object.assign(savedPrices, sp);
    const sd = lsGet(PRICE_DATES_KEY, null);
    if (sd) Object.assign(savedPriceDates, sd);
    const lu = localStorage.getItem(LAST_UPDATED_KEY);
    if (lu && lu !== "null" && lu !== "undefined") lastUpdated = lu;
  } catch(e) { console.warn('가격 캐시 복원 실패:', e.message); }
})();

// ── 기존 이름/구코드 키 캐시 → 현재 코드 키로 마이그레이션
(function migratePriceCacheToCodeKey() {
  try {
    let migrated = 0;
    // STOCK_CODE로 name→code 매핑 (EDITABLE_PRICES는 아직 로드 전일 수 있음)
    Object.keys(savedPrices).slice().forEach(key => {
      const correctCode = STOCK_CODE[key] || STOCK_CODE[normName(key)];
      // ★ correctCode가 있고 현재 키와 다를 때만 마이그레이션 (구코드→신코드 포함)
      if (correctCode && correctCode !== key) {
        if (!savedPrices[correctCode]) {
          savedPrices[correctCode] = savedPrices[key];
          if (savedPriceDates[key]) savedPriceDates[correctCode] = savedPriceDates[key];
        }
        delete savedPrices[key];
        delete savedPriceDates[key];
        migrated++;
      }
    });
    if (migrated > 0) {
      console.warn('[마이그레이션] 가격 캐시 키 교정:', migrated, '개');
      lsSave(PRICES_KEY, savedPrices);
      lsSave(PRICE_DATES_KEY, savedPriceDates);
    }
  } catch(e) { console.warn('캐시 마이그레이션 실패:', e.message); }
})();

function savePriceCache() {
  // GS 연동 모드에서는 가격 캐시를 로컬에 저장하지 않음 (단일 소스: GSheet)
  if (lsGet(GSHEET_KEY, '')) {
    lsRemove(PRICES_KEY);
    lsRemove(PRICE_DATES_KEY);
    lsRemove(LAST_UPDATED_KEY);
    return;
  }
  lsSave(PRICES_KEY, savedPrices);
  lsSave(PRICE_DATES_KEY, savedPriceDates);
  // null을 그대로 저장하면 "null" 문자열이 되어 날짜 비교 오작동 방지
  if (lastUpdated) {
    lsSave(LAST_UPDATED_KEY, lastUpdated);
  } else {
    lsRemove(LAST_UPDATED_KEY);
  }
}

function _commitTrades(options) {
  // 거래 편집 직후에는 거래이력이 보유현황의 단일 기준이므로 마지막 거래 삭제까지 반영합니다.
  if(syncHoldingsFromTrades({ clearWhenEmpty: true })===false){showToast('거래 검증 오류 · 기존 보유/원격 데이터 유지','warn');refreshAll();return false;}
  const saved=saveHoldings({
    deletedTradeIds: Array.isArray(options?.deletedTradeIds) ? options.deletedTradeIds : [],
    allowEmptyTradeSync: options?.allowEmptyTradeSync === true,
    emptyTradeSyncFrom: options?.emptyTradeSyncFrom || ''
  });
  refreshAll();
  // 현재가 편집창이 열린 상태에서 전량 매도하면 목록도 즉시 다시 계산합니다.
  // 상단 업데이트 버튼이나 팝업 재실행을 요구하지 않습니다.
  const editor = $el('priceEditor');
  if (editor?.classList.contains('open') && typeof buildEditorUI === 'function') buildEditorUI();
  return saved!==false;
}

// ★ 상환스케줄 기준으로 LOAN 자동 갱신
// - 페이지 로드·GAS 복원·매시간 확인 시 호출하며, 값이 달라진 경우에만 저장
// - annualRate / startDate / originalAmt 는 스케줄에 없으므로 유지
function syncLoanFromSchedule() {
  if (!LOAN_SCHEDULE || LOAN_SCHEDULE.length === 0) return;
  const todayStr = _kstMonthStr(); // ★ KST 기준 YYYY-MM (toISOString은 UTC 기준이라 자정 이후 전날로 밀릴 수 있음)

  // ★ [개선] [...LOAN_SCHEDULE].reverse() 배열 복사 제거
  //   역방향 순회로 가장 최근 과거 행을 찾음
  let curRow = LOAN_SCHEDULE.find(r => r.date === todayStr);
  if (!curRow) {
    for (let i = LOAN_SCHEDULE.length - 1; i >= 0; i--) {
      if (LOAN_SCHEDULE[i].date <= todayStr) { curRow = LOAN_SCHEDULE[i]; break; }
    }
  }
  if (!curRow) return; // 스케줄이 모두 미래면 스킵

  const totalMonths     = LOAN_SCHEDULE.length;
  // 현재월 행의 납입 후 잔액을 이미 반영하므로 다음 달 이후 행만 남은 개월로 센다.
  const remainingMonths = LOAN_SCHEDULE.filter(r => r.date > todayStr).length;
  const totalInterestPaid = LOAN_SCHEDULE
    .filter(r => r.date <= todayStr)
    .reduce((s, r) => s + (r.interest || 0), 0);

  const changed = Number(LOAN.balance || 0) !== Number(curRow.balance || 0)
    || Number(LOAN.monthlyInterestPaid || 0) !== Number(curRow.interest || 0)
    || Number(LOAN.totalMonths || 0) !== totalMonths
    || Number(LOAN.remainingMonths || 0) !== remainingMonths
    || Number(LOAN.totalInterestPaid || 0) !== totalInterestPaid;
  LOAN.balance             = Number(curRow.balance || 0);
  LOAN.monthlyInterestPaid = Number(curRow.interest || 0);
  LOAN.totalMonths         = totalMonths;
  LOAN.remainingMonths     = remainingMonths;
  LOAN.totalInterestPaid   = totalInterestPaid;
  // ★ [버그수정] 레이스컨디션 방지: saveSettings() 대신 lsSave() 직접 호출
  //   bootstrap.js에서 syncLoanFromSchedule() 호출 시점에
  //   bootstrapGsheetSettings()가 비동기 실행 중일 수 있음
  //   → saveSettings()가 아직 로드 안 된 빈 DIVDATA를 GAS에 덮어쓰는 위험 제거
  lsSave(LOAN_KEY, LOAN);
  return changed;
}

// EDITABLE_PRICES를 localStorage에서 복원 (신규 추가 종목 포함)
// SECTOR_COLORS localStorage 복원 (저장값으로 완전 교체 — 삭제 섹터 부활 방지)
(function() {
  const saved = lsGet(SECTOR_COLORS_KEY, null);
  if (saved) {
    // 하드코딩 기본값 전부 제거 후 저장값으로 대체
    Object.keys(SECTOR_COLORS).forEach(k => delete SECTOR_COLORS[k]);
    // ★ var() 문자열이 저장된 레거시 데이터 자동 정리 (donut 색상 깨짐 방지)
    Object.entries(saved).forEach(([k, v]) => {
      SECTOR_COLORS[k] = (typeof v === 'string' && v.startsWith('var('))
        ? resolveColor(v)   // var(--xxx) → 실제 hex로 변환하여 저장
        : (v || 'var(--muted)'); // 빈값 방어
    });
  }
})();

(function syncEditables() {
  try {
    // ══ 초기화 순서: ① 기초정보 로드 → ② 거래이력 반영 → ③ rawHoldings 재생성 ══

    // ① localStorage에서 EDITABLE_PRICES 복원 (기초정보 관리탭 저장값 최우선)
    const savedE = lsGet(EDITABLES_KEY, null);
    if (savedE && Array.isArray(savedE) && savedE.length > 0) {
      EDITABLE_PRICES.length = 0;
      _invalidateEPIndex();
      // ★ normName 적용: 구버전 종목명 자동 변환 후 중복 제거
      // KRX 공식명으로 생성된 중복이 있으면, 사용자가 원래 저장했던 한글명 항목의
      // 종목코드/섹터/유형을 우선 보존한다.
      const seenNames = new Set();
      const seenCodes = new Set();
      let editablesFixed = false;
      const editableCandidates = savedE.map((e, order) => {
        const originalName = (e?.name || '').trim();
        const normalizedName = normName(originalName);
        return { e, order, originalName, normalizedName, isOriginalName: normalizedName === originalName };
      });
      const preferredByName = new Map();
      editableCandidates.forEach(candidate => {
        const current = preferredByName.get(candidate.normalizedName);
        if (!current || (!current.isOriginalName && candidate.isOriginalName)) {
          preferredByName.set(candidate.normalizedName, candidate);
        }
      });
      const normalizedEditables = editableCandidates.filter(candidate => preferredByName.get(candidate.normalizedName) === candidate);
      if (normalizedEditables.length !== editableCandidates.length) editablesFixed = true;
      normalizedEditables.forEach(({ e, originalName, normalizedName }) => {
        if (!normalizedName) { editablesFixed = true; return; }
        if (normalizedName !== originalName) editablesFixed = true;
        // 같은 이름 중복 제거 (normName 변환으로 동일해진 항목)
        if (seenNames.has(normalizedName)) { editablesFixed = true; return; }
        seenNames.add(normalizedName);
        const normalizedCode = normalizeStockCode(e?.code);
        // 같은 코드 중복 제거 (코드 있는 항목만)
        const assetType = e?.assetType || e?.type || '주식';
        const hasExchangeCode = assetType !== '펀드' && assetType !== 'TDF';
        if (hasExchangeCode && normalizedCode && seenCodes.has(normalizedCode)) { editablesFixed = true; return; }
        if (hasExchangeCode && normalizedCode) seenCodes.add(normalizedCode);
        const next = {
          ...e,
          name:      normalizedName,
          code:      normalizedCode,
          sector:    e?.sector    || '기타',
          assetType,
        };
        EDITABLE_PRICES.push(next);
      });
      _invalidateEPIndex();
      if (editablesFixed) lsSave(EDITABLES_KEY, EDITABLE_PRICES);
    }

    // ② 기초정보의 코드를 STOCK_CODE에 반영 (기초정보 → STOCK_CODE 단방향)
    EDITABLE_PRICES.forEach(ep => {
      if (ep.code && ep.name) STOCK_CODE[ep.name] = normalizeStockCode(ep.code);
    });

    // ★ [버그수정] migrateLegacyTrades() 호출 — EDITABLE_PRICES 로드 후 실행해야
    //   normName, STOCK_CODE 등이 준비된 상태에서 구형 거래 레코드를 정확히 변환함
    //   미호출 시 tradeType 없는 레코드가 이후 로직에서 무시/오작동할 수 있음
    if (rawTrades.length > 0) {
      migrateLegacyTrades();
    }

    // ③ EDITABLE_PRICES 로드 완료 후 거래이력으로 rawHoldings 재생성
    //    이 시점에서 syncHoldingsFromTrades가 기초정보를 참조할 수 있음
    if (rawTrades.length > 0) {
      syncHoldingsFromTrades();
    }

    // ★ DIVDATA 마이그레이션: name 기반 → code 기반
    migrateDivDataToCode();

    // ④ 거래이력에 있는데 EDITABLE_PRICES에 없는 종목 자동 등록
    // ※ 기초정보에 이미 있으면 절대 덮어쓰지 않음 — 기초정보 우선순위 보장
    // ★ rawTrades normName 정규화 (TIME Korea → TIMEFOLIO 등 구버전명 변환)
    let tradeCodeFixed = false;
    const unmatchedTrades = [];
    rawTrades.forEach(t => {
      if (!t.name) return;
      const nn = normName(t.name);
      if (nn !== t.name) {
        // DIVDATA 키도 함께 변환
        if (DIVDATA[t.name] !== undefined && DIVDATA[nn] === undefined) {
          DIVDATA[nn] = DIVDATA[t.name];
          delete DIVDATA[t.name];
        }
        t.name = nn;
      }
      // ★ 코드 우선 매칭 + 기초정보 기준 교정
      const tCode = normalizeStockCode(t.code || '');
      const epByCode = tCode ? getEPByCode(tCode) : null;
      const epByName = getEP(t.name);
      const epForTrade = epByCode || epByName;
      if (!epForTrade) {
        unmatchedTrades.push({ name: t.name || '', code: tCode || '', date: t.date || '' });
        return;
      }

      if (t.name !== epForTrade.name) {
        t.name = epForTrade.name; // 코드가 같으면 종목명도 기초정보로 통일
        tradeCodeFixed = true;
      }
      if (t.code !== (epForTrade.code || '')) {
        t.code = epForTrade.code || '';
        tradeCodeFixed = true; // ★ localStorage 재저장 필요 표시
      }
    });
    // ★ 교정된 거래이력을 localStorage에 즉시 저장 (새로고침해도 올바른 코드 유지)
    if (tradeCodeFixed) {
      lsSave(TRADES_KEY, rawTrades);
      if (GSHEET_API_URL && typeof syncTradesToGsheet === 'function') {
        syncTradesToGsheet().catch(e => console.warn('[syncEditables] 거래이력 교정 후 GAS 저장 실패:', e));
      }
    }
    if (unmatchedTrades.length > 0) {
      console.warn('[syncEditables] 기초정보 미매칭 거래:', unmatchedTrades);
      window._lastUnmatchedTrades = unmatchedTrades;
      if (GSHEET_API_URL && typeof syncIssuesToGsheet === 'function') {
        syncIssuesToGsheet('syncEditables', unmatchedTrades).catch(()=>{});
      }
    }
    rawTrades.filter(t => t.name).forEach(t => {
      // ★ 기초정보에 이미 같은 이름 OR 같은 코드가 있으면 추가하지 않음
      const epExist = getEP(t.name);
      if (epExist) return; // 이름 일치 → 스킵
      const tCode = normalizeStockCode(t.code || STOCK_CODE[t.name] || '');
      if (tCode && EDITABLE_PRICES.some(ep => ep.code && normalizeStockCode(ep.code) === tCode)) return; // 코드 일치 → 스킵
      epPush(t.name, tCode, t.assetType);
      if (tCode) STOCK_CODE[t.name] = tCode;
    });

    // ⑤ rawHoldings에도 없는 종목 추가 (펀드/TDF 포함)
    rawHoldings.forEach(h => {
      if (!h.name) return;
      // ★ 기초정보에 이름 일치 항목이 있으면 스킵
      if (getEP(h.name)) return;
      const code = h.fund ? '' : (STOCK_CODE[h.name] || '');
      const nCode = normalizeStockCode(code);
      // ★ 코드 일치 항목이 있어도 스킵 (다른 이름으로 등록된 경우)
      if (nCode && EDITABLE_PRICES.some(ep => ep.code && normalizeStockCode(ep.code) === nCode)) return;
      epPush(h.name, code, h.type);
    });

  } catch(e) { console.warn('syncEditables 실패:', e); }
})();

// ════════════════════════════════════════════════════════════════
//  data.js — 공통 포맷/화면 갱신 오케스트레이션
//  의존: data_migration.js, data_price.js, data_dividend.js, data_storage.js
// ════════════════════════════════════════════════════════════════

// FORMAT
function fmt(n){
  if(n===null||n===undefined||isNaN(n)) return '-';
  const sign=n<0?'-':'', a=Math.abs(n);
  if(a>=100000000){
    const uk=Math.floor(a/100000000);
    const man=Math.round((a%100000000)/10000);
    return sign+uk+'억'+(man>0?' '+man.toLocaleString()+'만':'');
  }
  if(a>=10000) return sign+Math.round(a/10000).toLocaleString()+'만';
  return sign+Math.round(a).toLocaleString();
}

function fmtW(n){
  return Math.round(n).toLocaleString();
}

let _tradeFilter = { acct:'', name:'', type:'all' };   // all | buy | sell
let _tradeSort   = { key:'date', dir:-1 };            // key: date|name|acct|qty|price  dir: 1 asc / -1 desc

let rows = [];  // recomputeRows()로 초기화됨 (EDITABLE_PRICES 로드 후 refreshAll에서 호출)

function refreshAll(options) {
  recomputeRows();
  // 금융 데이터 변경 시 모든 화면 캐시는 동일하게 무효화합니다.
  if (typeof invalidateViewCache === 'function') invalidateViewCache();
  renderSummary();
  // 가격만 읽는 polling은 탭 목록·선택 순서를 바꾸지 않으므로 DOM과
  // 스크롤/키보드 초점을 보존합니다. 전체 복원/거래 변경은 기존과 같이 재구성.
  if (!options?.preserveTabBar) {
    try { buildTabBar(); } catch(e) {}
  }
  if (typeof shouldRenderCharts !== 'function' || shouldRenderCharts(currentView)) renderDonut();
  renderView();
}

// ★ 초기화는 모든 JS 로드 후 app_bootstrap.js에서 실행

// ★ GSheet 연동 초기화는 app_bootstrap.js에서 실행

// checkAndShowMigration() 관련 초기 진입은 app_bootstrap.js 로드 이후 흐름에서 호출됨
