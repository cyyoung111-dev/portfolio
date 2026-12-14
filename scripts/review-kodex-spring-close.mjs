/** Exact-scope offline review. This module intentionally has no file, network or write entry point. */
import {createHash} from 'node:crypto';

export const EVIDENCE = Object.freeze({
  ticker: '102970',
  issuerProductId: '2ETF15',
  source: 'https://www.samsungfund.com/excel_standar.do?fId=2ETF15&gijunYMD=20261207',
  workbookSha256: '6c9b6f5c4e4a357f169cd093fb5a5b3f4b494d2cc16f37316f094bf9a5d21e94',
  section: '거래가격(원) / 종가',
  sourceClass: 'ISSUER_PUBLISHED_MARKET_CLOSE',
  sourceIsExchangeFeed: false,
});
export const SOURCE_TAG = 'ISSUER_PUBLISHED_CLOSE';
// Public issuer prices only: trade date, stale price date, stale close, exact close,
// and whether an exact KRX price already existed at the reviewed scope.
export const DATES = Object.freeze([
  ["2026-02-02","2026-01-28",19645,20410,false],
  ["2026-02-03","2026-01-28",19645,23050,false],
  ["2026-02-09","2026-02-06",21780,23300,false],
  ["2026-02-10","2026-02-06",21780,23880,false],
  ["2026-02-12","2026-02-11",23660,24595,false],
  ["2026-02-13","2026-02-11",23660,26615,false],
  ["2026-02-19","2026-02-11",23660,30065,false],
  ["2026-02-20","2026-02-11",23660,30505,false],
  ["2026-02-23","2026-02-11",23660,29310,true],
  ["2026-03-04","2026-03-03",26855,23005,false],
  ["2026-03-05","2026-03-03",26855,26375,false],
  ["2026-03-06","2026-03-03",26855,26590,false],
  ["2026-03-09","2026-03-03",26855,25175,false],
  ["2026-03-11","2026-03-10",25725,27470,false],
  ["2026-03-12","2026-03-10",25725,27220,false],
  ["2026-03-27","2026-03-26",26015,26745,false],
  ["2026-04-03","2026-04-02",24905,25270,false],
  ["2026-04-10","2026-04-09",27380,27635,false]
].map(Object.freeze));

const need = (ok, cause) => { if (!ok) throw new Error('KODEX_SPRING_' + cause); };
const money = x => Number.isSafeInteger(x) && x > 0;
const pct = (pnl, cost) => Number((pnl / cost * 100).toFixed(2));
const hash = row => createHash('sha256').update(JSON.stringify(row)).digest('hex');

export function reviewKodexSpringClose({issuer, prices, snapshots} = {}) {
  need(issuer && Object.entries(EVIDENCE).every(([key, value]) => issuer[key] === value), 'ISSUER_IDENTITY');
  need(Array.isArray(issuer.rows) && issuer.rows.length === DATES.length, 'ISSUER_SCOPE');
  need(Array.isArray(prices) && Array.isArray(snapshots), 'INPUT');
  const quotes = new Map();
  for (const row of issuer.rows) {
    need(row && typeof row.date === 'string' && !quotes.has(row.date) && money(row.close) &&
      row.volume > 0 && Number.isSafeInteger(row.volume), 'ISSUER_ROW');
    quotes.set(row.date, row.close);
  }
  const priceInserts = [], snapshotPatches = [];
  for (const [date, carryDate, carryClose, close, hasExisting] of DATES) {
    need(quotes.get(date) === close, 'ISSUER_DATE_OR_CLOSE');
    const priceRows = prices.filter(r => r?.date === date && String(r.code) === EVIDENCE.ticker);
    need(priceRows.length === Number(hasExisting), 'PRICE_SCOPE_DRIFT');
    if (hasExisting) {
      need(priceRows[0].price === close && priceRows[0].source === 'KRX', 'EXISTING_PRICE_CONFLICT');
    } else {
      priceInserts.push({date, code: EVIDENCE.ticker, name: 'KODEX 증권', price: close, source: SOURCE_TAG});
    }
    const onDate = snapshots.filter(row => row?.[0] === date && String(row[1]) === EVIDENCE.ticker);
    need(onDate.length === 1, 'SNAPSHOT_SCOPE');
    const row = onDate[0];
    const qty = row[3], cost = row[5];
    need(row.length <= 12 && row.length >= 11 && row[2] === 'KODEX 증권' && qty === 1 &&
      money(cost) && row[4] === cost && row[6] === carryClose && row[7] === carryClose &&
      row[8] === carryClose - cost && row[9] === pct(row[8], cost) &&
      row[10] === 'KRX_CARRY@' + carryDate, 'SNAPSHOT_PREIMAGE_DRIFT');
    const replacement = [close, close * qty, close * qty - cost, pct(close * qty - cost, cost),
      hasExisting ? priceRows[0].source : SOURCE_TAG];
    snapshotPatches.push({date, code: EVIDENCE.ticker, fields: 'G:K', expectedPreimageHash: hash(row),
      before: row.slice(6, 11), after: replacement});
  }
  need(priceInserts.length === 17 && snapshotPatches.length === 18, 'EXACT_COUNT');
  return {mode:'OFFLINE_REVIEW', priceInserts, snapshotPatches,
    issuerIsExchangeFeed: false, liveAuthorized: false, liveWrites: 0,
    protectedFields: ['A:F', 'L', '거래이력', 'NAV', 'queue', 'triggers', 'other instruments']};
}
