// Read-only candidate composer. Not served/deployed. Every row must come from the
// same canonical date/revision and account+instrument universe as the KRW total.
export function composeHistoryValuationAttribution({ date, total, rows }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isSafeInteger(total) || !Array.isArray(rows) || !rows.length) return null;
  let instrumentPnlKrw = 0, fxPnlKrw = 0;
  const seen = new Set();
  const positive = n => Number.isFinite(n) && n > 0;
  for (const r of rows) {
    if (!r?.key || seen.has(r.key) || r.date !== date || !positive(r.qty) ||
        !Number.isSafeInteger(r.valueKrw) || !Number.isSafeInteger(r.costKrw) || r.valueKrw <= 0 || r.costKrw <= 0) return null;
    seen.add(r.key);
    const pnl = r.valueKrw - r.costKrw;
    if (r.currency === 'KRW') {
      instrumentPnlKrw += pnl;
      continue;
    }
    if (r.currency !== 'USD' || r.quoteDate !== date || r.fxDate !== date ||
        ![r.usdCost, r.usdQuote, r.valuationFx].every(positive) ||
        !r.executionBasisReconciled ||
        Math.round(Math.round(r.usdQuote * r.valuationFx) * r.qty) !== r.valueKrw) return null;
    const acquisitionFx = r.costKrw / r.usdCost;
    const instrument = Math.round((r.usdQuote * r.qty - r.usdCost) * acquisitionFx);
    instrumentPnlKrw += instrument;
    fxPnlKrw += pnl - instrument;
  }
  if (![instrumentPnlKrw, fxPnlKrw].every(Number.isSafeInteger) || instrumentPnlKrw + fxPnlKrw !== total) return null;
  return { basis: 'HOLDINGS_EXACT_DATE_V1', date, instrumentPnlKrw, fxPnlKrw };
}
