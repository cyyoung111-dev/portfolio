/**
 * Offline review artifact, not a live runner. This module has no default
 * transport, environment/secret access, CLI, logging, or writer actions.
 * The existing GAS service returns exact-date presence, not a price amount.
 */
const DATE = '2026-01-12';
const CODE = '102970';
const OFFICIAL = new Set(['KRX_OPENAPI','KRX_OTP']);
const fail = suffix => { throw new Error('KRX_JAN12_' + suffix); };
const own = (value,key) => Object.hasOwn(value ?? {},key);
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const proof = (eligible, confirmed, provider) => Object.freeze({
  tradeDate: DATE,
  code: CODE,
  status: confirmed ? 'OFFICIAL_EXACT_DATE_PRESENT'
    : eligible ? 'EXACT_DATE_NOT_PROVEN' : 'TARGET_NOT_ELIGIBLE',
  provider,
  officialPriceAmountVerified: false,
  dataWrites: 0,
  queueWrites: 0
});

export function classifyJan12Evidence(result) {
  const coverage = result?.coverage;
  const target = result?.targetEvidence;
  if (result?.status !== 'ok' || coverage?.mode !== 'READ_ONLY' ||
      coverage.requestedDate !== DATE ||
      !isCount(coverage.expectedHeldCodes) || !isCount(coverage.officialExactDateCodes) ||
      coverage.officialExactDateCodes > coverage.expectedHeldCodes ||
      target?.requested !== true || typeof target.eligibleHeldDomestic !== 'boolean' ||
      typeof target.exactDateConfirmed !== 'boolean' ||
      typeof target.usedDate !== 'string' || typeof target.providerClass !== 'string') {
    fail('RESPONSE_UNVERIFIED');
  }
  // Amount is not part of this endpoint's privacy contract. Do not infer it.
  if (own(target,'price') || own(target,'close') || own(target,'amount')) fail('RESPONSE_SCOPE');
  if (target.exactDateConfirmed) {
    const etf = coverage.market?.ETF;
    if (!target.eligibleHeldDomestic || target.usedDate !== DATE ||
        !OFFICIAL.has(target.providerClass) || !isCount(etf?.expected) ||
        !isCount(etf?.confirmed) || etf.expected < 1 || etf.confirmed < 1 ||
        etf.confirmed > etf.expected || etf.confirmed > coverage.officialExactDateCodes ||
        etf.expected > coverage.expectedHeldCodes) fail('PROOF_CONFLICT');
  } else if (target.usedDate !== '' || target.providerClass !== 'NOT_CONFIRMED') {
    fail('PROOF_CONFLICT');
  }
  return proof(target.eligibleHeldDomestic, target.exactDateConfirmed, target.providerClass);
}

function endpointOf(url) {
  let u;
  try { u = new URL(url); } catch { fail('DESTINATION'); }
  if (u.origin !== 'https://script.google.com' || u.username || u.password ||
      !/^\/macros\/s\/[A-Za-z0-9_-]{15,160}\/exec$/.test(u.pathname) ||
      u.search || u.hash) fail('DESTINATION');
  return u.href;
}

export async function readJan12InIsolatedTransport({url, token, fetchImpl} = {}) {
  if (typeof fetchImpl !== 'function') fail('TRANSPORT_REQUIRED');
  const endpoint = endpointOf(url);
  if (typeof token !== 'string' || token.length === 0 || token !== token.trim()) fail('CREDENTIAL_REQUIRED');
  const body = new URLSearchParams({action:'getKrxHeldCloseCoverage',date:DATE,code:CODE,accessToken:token});
  const signal = AbortSignal.timeout(180000);
  const call = async (url, options) => {
    try { return await fetchImpl(url, {...options, signal, redirect:'manual'}); }
    catch { fail('TRANSPORT_FAILED'); }
  };
  let response = await call(endpoint, {method:'POST',body,
    headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'}});
  if (response?.status === 302 || response?.status === 303) {
    let receipt;
    try { receipt = new URL(response.headers?.get('location')); } catch { fail('REDIRECT_UNVERIFIED'); }
    if (receipt.origin !== 'https://script.googleusercontent.com' ||
        receipt.pathname !== '/macros/echo' || receipt.username || receipt.password ||
        receipt.hash || !receipt.searchParams.get('user_content_key') ||
        !receipt.searchParams.get('lib') || receipt.searchParams.size !== 2 ||
        receipt.href.includes(token) || [...receipt.searchParams.values()].some(v=>v.includes(token)))
      fail('REDIRECT_UNVERIFIED');
    // Google Apps Script ContentService returns a one-time response URL.
    // This GET carries no credential, form data, or auth headers.
    response = await call(receipt.href, {method:'GET'});
  }
  if (!response?.ok || response.status !== 200) fail('HTTP_UNVERIFIED');
  let json;
  try { json = await response.json(); } catch { fail('JSON_UNVERIFIED'); }
  return classifyJan12Evidence(json);
}
