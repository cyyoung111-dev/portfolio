import {pathToFileURL} from 'node:url';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';

const CODE = '034730';
const RECORD_DATE = '2026-04-01';
const EXPECTED_PAY_DATE = '2026-04-24'; // Historical comparison key, not asserted by the KRX decision.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KNOWN_AMOUNTS = new Set([6500, 6550]);

export function classifySkPublicDividend(data) {
  const summary = (outcome, evidence = []) => ({
    mode: 'SK_COMMON_DIVIDEND_READ_ONLY', outcome, recordDate: RECORD_DATE,
    historicalPayDate: EXPECTED_PAY_DATE, evidence, originalDataWritten: false,
  });
  const record = data?.dividends?.[CODE];
  if (data?.status !== 'ok' || data?.source !== 'PUBLIC_DATA' || record?.source !== 'PUBLIC_DATA'
      || !Array.isArray(record.events) || Object.keys(data.dividends).length !== 1)
    return summary('RESPONSE_UNVERIFIED');
  const diag = data.diagnostics;
  const listed = diag?.listed?.[CODE]?.status;
  const dividends = diag?.dividend?.[CODE]?.status;
  const retry = diag?.retry?.[CODE]?.status;
  if (listed !== 'OK' || (dividends !== 'OK' && !(dividends === 'NO_ROWS' && retry === 'OK'))
      || diag?.normalized?.[CODE]?.acceptedEvents !== record.events.length)
    return summary('PROVIDER_UNVERIFIED');
  const events = record.events.filter(event => event?.date === RECORD_DATE);
  if (!events.length) return summary('TARGET_EVENT_NOT_FOUND');
  // Unexpected values are not logged. Keep only the two public disclosure amounts.
  if (events.length > 12 || events.some(event => event.source !== 'PUBLIC_DATA'
      || (event.payDate !== '' && (typeof event.payDate !== 'string' || !DATE.test(event.payDate)))
      || !KNOWN_AMOUNTS.has(event.amount))) return summary('OTHER_EVENT_UNVERIFIED');
  const grouped = new Map();
  for (const {amount, payDate} of events) {
    if (!grouped.has(payDate)) grouped.set(payDate, new Set());
    grouped.get(payDate).add(amount);
  }
  const evidence = [...grouped].sort().map(([payDate, amounts]) => ({
    payDate: payDate || null, amounts: [...amounts].sort((a, b) => a - b)
  }));
  if (grouped.size !== 1 || !grouped.has(EXPECTED_PAY_DATE)) return summary('PAY_DATE_UNVERIFIED', evidence);
  const amounts = grouped.get(EXPECTED_PAY_DATE);
  return summary(amounts.size === 2 ? 'MIXED_COMMON_AND_PREFERRED' :
    amounts.has(6550) ? 'PREFERRED_AMOUNT_ONLY' : 'MATCHED_COMMON_TARGET_EVENT', evidence);
}

export async function runSkPublicDividendDiagnosis({url: rawUrl, token, fetchImpl = fetch}) {
  const url = validateWebAppUrl(rawUrl);
  if (new URL(url).origin !== 'https://script.google.com' || typeof token !== 'string' || !token.trim())
    throw new Error('SK_DIVIDEND_DIAG_CONFIGURATION');
  let result;
  try {
    // GAS handles authenticated reads through form POST; this route only queries public data.
    result = await fetchImpl(url, {
      method: 'POST', redirect: 'follow',
      headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({action: 'dividendPublic', codes: CODE, names: 'SK', accessToken: token}),
      signal: AbortSignal.timeout(120000),
    });
  } catch { throw new Error('SK_DIVIDEND_DIAG_NETWORK'); }
  if (!result.ok) throw new Error('SK_DIVIDEND_DIAG_HTTP');
  let data;
  try { data = await result.json(); } catch { throw new Error('SK_DIVIDEND_DIAG_JSON'); }
  return classifySkPublicDividend(data);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    console.log(JSON.stringify(await runSkPublicDividendDiagnosis({
      url: process.env.GAS_WEB_APP_URL, token: process.env.GAS_ACCESS_TOKEN,
    })));
  } catch (e) {
    console.error(new Set(['SK_DIVIDEND_DIAG_CONFIGURATION', 'SK_DIVIDEND_DIAG_NETWORK',
      'SK_DIVIDEND_DIAG_HTTP', 'SK_DIVIDEND_DIAG_JSON']).has(e?.message) ? e.message : 'SK_DIVIDEND_DIAG_FAILED');
    process.exitCode = 1;
  }
}
