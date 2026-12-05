import {pathToFileURL} from 'node:url';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';

const CODE = '034730';
const RECORD_DATE = '2026-04-01';
const EXPECTED_PAY_DATE = '2026-04-24'; // Historical comparison key, not asserted by the KRX decision.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KNOWN_AMOUNTS = new Set([6500, 6550]);

// Only fixed labels may reach Actions logs; never serialize the provider payload.
const STAGE_STATUSES = new Set([
  'OK', 'NO_ROWS', 'NETWORK_ERROR', 'HTTP_ERROR', 'JSON_INVALID', 'API_ERROR',
  'RESPONSE_INVALID', 'PARTIAL_PAGE', 'IDENTITY_MISMATCH',
]);
function stageStatus(entry) {
  if (entry == null) return 'NOT_REPORTED';
  if (entry.status == null) return 'STATUS_NOT_REPORTED';
  return STAGE_STATUSES.has(entry.status) ? entry.status : 'UNRECOGNIZED';
}

export function classifySkPublicDividend(data) {
  const summary = (outcome, evidence = [], providerChecks) => ({
    mode: 'SK_COMMON_DIVIDEND_READ_ONLY', outcome, recordDate: RECORD_DATE,
    historicalPayDate: EXPECTED_PAY_DATE, evidence, originalDataWritten: false,
    ...(providerChecks ? {providerChecks} : {}),
  });
  const record = data?.dividends?.[CODE];
  if (data?.status !== 'ok' || data?.source !== 'PUBLIC_DATA' || record?.source !== 'PUBLIC_DATA'
      || !Array.isArray(record.events) || Object.keys(data.dividends).length !== 1)
    return summary('RESPONSE_UNVERIFIED');
  const diag = data.diagnostics;
  const listed = stageStatus(diag?.listed?.[CODE]);
  const dividend = stageStatus(diag?.dividend?.[CODE]);
  const retry = stageStatus(diag?.retry?.[CODE]);
  const accepted = diag?.normalized?.[CODE]?.acceptedEvents;
  const normalizationCount = accepted == null ? 'NOT_REPORTED'
    : !Number.isSafeInteger(accepted) || accepted < 0 ? 'INVALID'
    : accepted === record.events.length ? 'MATCH' : 'MISMATCH';
  const checks = {listed, dividend, retry, normalizationCount};
  if (listed !== 'OK' || (dividend !== 'OK' && !(dividend === 'NO_ROWS' && retry === 'OK'))
      || normalizationCount !== 'MATCH')
    return summary('PROVIDER_UNVERIFIED', [], checks);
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
