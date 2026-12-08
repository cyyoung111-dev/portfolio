import assert from 'node:assert/strict';

const NH = 'NH_REGULAR_CLOSE';
const KRX = new Set(['KRX', 'KRX_OTP', 'KRX_OFFICIAL']);
const DAY = 86400000;
const validDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().slice(0,10) === s;
const validCode = c => typeof c === 'string' && /^[A-Z0-9]{6}$/.test(c);
const maxSpanDays = 180;
const normalizedDay = s => typeof s === 'string' && /^\d{8}$/.test(s) ? s.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : s;
const krw = x => {
  const cleaned = typeof x === 'string' ? x.trim() : x;
  return (typeof cleaned === 'number' || (typeof cleaned === 'string' && /^\d+$/.test(cleaned))) &&
    Number.isSafeInteger(Number(cleaned)) && Number(cleaned) > 0 ? Number(cleaned) : null;
};

export function planNhKrxRegularClose({code, currency, market, dates, asOf, sessions}) {
  assert(validCode(code) && !/^F\d{5}$/.test(code) && currency === 'KRW' && ['KRX','KOSPI','KOSDAQ','ETF'].includes(market), 'DOMESTIC_EXCHANGE_PRICE_ONLY');
  assert(validDay(asOf) && Array.isArray(dates) && dates.length > 0 && dates.length <= maxSpanDays, 'INVALID_SCOPE');
  assert(dates.every(d=>validDay(d) && d < asOf) && new Set(dates).size === dates.length, 'HISTORICAL_EXACT_DATES_ONLY');
  const days = dates.slice().sort();
  const from = days[0], to = days.at(-1);
  const span = (Date.parse(to) - Date.parse(from))/DAY+1;
  assert(Number.isSafeInteger(span) && span <= maxSpanDays, 'BOUNDED_SCOPE_ONLY');
  const target = days.filter(d=>sessions?.[d] === 'OPEN');
  // Bars are newest first. A count equal to the inclusive calendar span
  // covers the requested range without recent-history or holiday assumptions.
  const parameters = {market_cd:'KRX',iem_cd:code,view_main_yn:'Y',gubun:'1',
    edate:to.replace(/-/g,''),array_cnt:String(span)};
  return {code, from, to, days, target, sessions,
    request:target.length?{path:'/krstock/quote/v1/period',parameters}:null};
}

const exactKrx = (p, plan, date) => p && typeof p === 'object' && KRX.has(p.source) && p.code === plan.code &&
  p.usedDate === date && (p.marketDate === undefined || p.marketDate === date) &&
  p.status === 'CONFIRMED' && p.priceType === 'REGULAR_CLOSE' && krw(p.price) !== null;

export async function readDomesticHistoricalCloseReview(input, {nhRead,krxRead,existingConfirmed={}}={}) {
  const plan = planNhKrxRegularClose(input);
  const exact = new Map(), conflicted = new Set();
  let nhCalls=0, krxCalls=0, nhReadback='NO_OPEN_DATES';
  if(plan.request) {
    try {
      ++nhCalls;
      const response = await nhRead(plan.request);
      const body = response?.body;
      const id = body?.Output_0?.iem_cd;
      // A field named "current price" on a daily candle is the candidate
      // close. Do not assume production has unadjusted regular-session semantics
      // until the authenticated adapter has independently confirmed that basis.
      if (response?.unadjustedKrxRegularCloseVerified===true &&
          response?.market==='KRX' && response?.regularSession===true && response?.daily===true &&
          typeof id==='string' && id.trim()===plan.code && Array.isArray(body.Output_1) &&
          body.Output_1.length<=Number(plan.request.parameters.array_cnt)) {
        nhReadback='VERIFIED_RESPONSE';
        for (const row of body.Output_1) {
          const d=normalizedDay(row?.bsop_date);
          if (!plan.target.includes(d)) continue;
          if (row?.iem_cd!==undefined && String(row.iem_cd).trim()!==plan.code) {conflicted.add(d);continue;}
          if (exact.has(d)) {conflicted.add(d);continue;}
          exact.set(d,krw(row?.stck_prpr));
        }
      } else nhReadback='UNVERIFIED_RESPONSE';
    } catch { nhReadback='READ_FAILED'; }
  }
  const rows=[], deferred=[], closed=[];
  for (const date of plan.days) {
    if(plan.sessions?.[date]==='CLOSED'){closed.push(date);continue;}
    if(plan.sessions?.[date]!=='OPEN'){deferred.push({date,reason:'SESSION_UNVERIFIED'});continue;}
    const prior=existingConfirmed?.[date];
    const nh=exact.get(date);
    if(conflicted.has(date)) {deferred.push({date,reason:'NH_DUPLICATE_OR_IDENTITY_CONFLICT'});continue;}
    if(nh!=null) {
      if(prior && (!exactKrx(prior,plan,date)||nh!==krw(prior.price))) {
        deferred.push({date,reason:'CONFIRMED_CLOSE_CONFLICT'});continue;
      }
      rows.push({date,code:plan.code,price:nh,source:prior?prior.source:NH,verifiedBy:NH,writeNeeded:!prior});continue;
    }
    if(prior) {
      if(exactKrx(prior,plan,date)) rows.push({date,code:plan.code,price:krw(prior.price),source:prior.source,writeNeeded:false});
      else deferred.push({date,reason:'STORED_CLOSE_UNVERIFIED'});
      continue;
    }
    try{
      ++krxCalls;
      const candidate=await krxRead({code:plan.code,date});
      if(exactKrx(candidate,plan,date)) {
        rows.push({date,code:plan.code,price:krw(candidate.price),source:candidate.source,writeNeeded:true});continue;
      }
    }catch{ /* a transport failure is not proof of a price */ }
    deferred.push({date,reason:'EXACT_CLOSE_UNAVAILABLE'});
  }
  return {reviewOnly:true,sourcePolicy:'NH_FIRST_KRX_ONLY_FALLBACK',nhReadback,nhCalls,krxCalls,rows,deferred,closed};
}
