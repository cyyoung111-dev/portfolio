// Exact-class FunETF and Naver daily values matched 11/23 through 11/27.
// The first four dates also match the 11/27 KOFIA archive. Issue #734,
// comment 7269297898. The first row is an existing-production anchor.
const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'];
const records = {
 F00001: {
  sourceText: 'K55213C50702 HANWHA C-RPe FunETF + Naver 2026-11-30',
  nav: [1816.57, 1769.07, 1837.56, 1799.21, 1796.33],
  failure: 'HANWHA_FUNETF_HTTP_UNVERIFIED'
 },
 F00002: {
  sourceText: 'KR5223AQ0185 AQ018 S-T FunETF + Naver 2026-11-30',
  nav: [1862.76, 1804.89, 1916.60, 1798.96, 1809.33],
  failure: 'NAV_SOURCE_HTTP_403'
 }
};

export function verifiedHistoricalNavRecovery({code, today, valuationTo, enabled, failure}) {
 const record = records[code];
 if (enabled !== true || !record || typeof today !== 'string' || typeof valuationTo !== 'string'
     || today < '2026-11-30' || today > '2026-12-04'
     || valuationTo < dates.at(-1) || record.failure !== failure) return null;
 return {
  from: dates[0],
  to: dates.at(-1),
  sourceText: record.sourceText,
  rows: dates.map((date, index) => ({date, nav: record.nav[index]}))
 };
}
