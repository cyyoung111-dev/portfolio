import {collectFive} from './usd-dividend-seven-sources.mjs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const BCI_SOURCE = 'https://www.aberdeeninvestments.com/docs?editionId=5e9e5fb4-6a81-48af-9324-b3950138c02c';
const BCI_CAL = 'https://www.aberdeeninvestments.com/docs?editionId=b8431c66-0010-4359-bcd7-b097010a32cc';
const LTPZ_SOURCE = 'https://massive.com/docs/rest/stocks/corporate-actions/dividends';
const LTPZ_IQ = 'https://etfiq.com/data/dividends/ltpz.json';
const LTPZ_IQ_PAGE = 'https://etfiq.com/funds/ltpz/dividends/';
const LTPZ_CAL = 'https://www.pimco.com/us/en/documents/e6f1d8cec7723afc8f4445cbb5ee03540f9fa655a38d97a9872f5f6fdfe82d4ab2351b3bb59dbad7114f3bcfb0137eb9281a838ba9376bc6a5556aef2c678e542641d7615dabcae5cccc71f1d24e78c6220256edfd6e7a80319ed6c186a61e35?app=dot';
const LTPZ_API = 'https://api.massive.com/stocks/v1/dividends';
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === s;
}
function us(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(s);
  if (!m) throw Error('unexpected issuer date');
  const d = (m[3].length === 2 ? '20'+m[3] : m[3])+'-'+m[1]+'-'+m[2];
  if (!validDate(d)) throw Error('invalid issuer date');
  return d;
}
export function parseBci2026(estimate, schedule) {
  if (!/Estimated Capital Gain Distributions/i.test(estimate) || !/Amounts are estimates/i.test(estimate)
      || !/December\s+2026/i.test(schedule)) throw Error('unexpected Aberdeen documents');
  const exact = /^\s*abrdn Bloomberg All Commodity Strategy K-1 Free ETF\s+(.*)$/gmi;
  const amounts = [...estimate.matchAll(exact)];
  const dates = [...schedule.matchAll(exact)];
  if (amounts.length !== 1 || dates.length !== 1) throw Error('BCI row missing or ambiguous');
  const price = /^(\$[\d,]+\.\d+)\s+\d+(?:\.\d+)?%\s+-\s+-\s+(\S+)\s+(\S+)\s+(\S+)\s*$/.exec(amounts[0][1]);
  const cal = /^BCI\s+(\S+)\s+(\S+)\s+(\S+)\s*$/.exec(dates[0][1]);
  if (!price || !cal) throw Error('BCI columns changed');
  const [recordDate,exDate,payDate] = price.slice(2).map(us);
  const [calEx,calRecord,calPay] = cal.slice(1).map(us);
  const amount = Number(price[1].replace(/[$,]/g,''));
  if (!(amount > 0) || !Number.isFinite(amount) || exDate !== calEx || recordDate !== calRecord || payDate !== calPay
      || exDate > payDate || recordDate > payDate || payDate.slice(0,4) !== '2026') throw Error('BCI documents disagree');
  return {ticker:'BCI',status:'estimate',currency:'USD',amount,exDate,payDate,source:BCI_SOURCE};
}
export function parseLtpzEtfiq(payload, calendar, now = new Date()) {
  if (!/PIMCO ETFs - 2026 Dividend Calendar/.test(calendar)
      || !/^\s*LTPZ:\s+PIMCO 15\+ Year U\.S\. TIPS Index Exchange-Traded Fund\s*$/m.test(calendar))
    throw Error('unexpected PIMCO calendar');
  // First rows belong to MONTHLY DISTRIBUTION, not the quarterly table.
  const field = name => {
    const row = calendar.match(new RegExp('^\\s*'+name+'[ \\t]+([^\\r\\n]+)$','m'));
    const dates = row?.[1].match(/\d{2}\/\d{2}\/\d{2}\b/g)?.map(us);
    if (dates?.length !== 13) throw Error('unexpected monthly calendar columns');
    return dates;
  };
  const exDates = field('Ex-Dividend Date');
  const recordDates = field('Record Date');
  const payDates = field('Payable Date');
  const asOf = payload?.asOf;
  const dateNow = now.toISOString().slice(0,10);
  // The publisher's as-of date is a data date, not the time we downloaded it.
  if (payload?.schemaVersion !== 1 || payload?.ticker !== 'LTPZ' || payload?.cite?.publisher !== 'ETFIQ'
      || payload?.cite?.as_of !== asOf || !validDate(asOf) || asOf > dateNow
      || +new Date(dateNow) - +new Date(asOf) > 9 * 86400000 || !Array.isArray(payload.payments))
    throw Error('unexpected or stale ETFIQ payload');
  const declared = payload.v2?.declared;
  const row = declared?.last;
  if (!row || declared?.held?.length !== 0 || !Array.isArray(row.disagree) || row.disagree.length
      || !['ex, pay date ahead','paid'].includes(row.status)
      || !validDate(row.ex) || row.ex > asOf || payload.last !== row.ex
      || !Number.isFinite(row.amount) || row.amount <= 0
      || row.feed !== 'Tiingo end-of-day distributions' || row.payFrom !== 'Tiingo corporate actions'
      || !Array.isArray(row.confirmedBy) || !row.confirmedBy.some(x=>x.kind === 'Tiingo corporate actions' && x.amount === row.amount))
    throw Error('unverified source event');
  const exact = payload.payments.filter(p=>p?.ex === row.ex);
  const slot = exDates.indexOf(row.ex);
  if (exact.length !== 1 || exact[0].amount !== row.amount || slot < 0 || row.record !== recordDates[slot]
      || row.pay !== payDates[slot] || row.pay < row.ex) throw Error('ETFIQ/PIMCO event mismatch');
  // This exact fund is a US-listed USD share class; this JSON has no currency field.
  return {ticker:'LTPZ',status:'provider_review',currency:'USD',amount:row.amount,exDate:row.ex,payDate:row.pay,
    source:LTPZ_IQ_PAGE,calendarSource:LTPZ_CAL,asOf};
}
export function parseLtpzTrial(payload) {
  if (payload?.status !== 'OK' || !Array.isArray(payload.results) || payload.next_url) throw Error('unexpected or incomplete Massive response');
  const rows = payload.results.filter(r => r?.ticker === 'LTPZ' && r.ex_dividend_date === '2026-12-01');
  if (rows.length !== 1) throw Error('LTPZ reference event missing or ambiguous');
  const r = rows[0];
  if (r.pay_date !== '2026-12-03' || r.currency !== 'USD' || r.cash_amount !== 0.43 || r.declaration_date !== '2026-11-30')
    throw Error('LTPZ reference event did not match');
  return {ticker:'LTPZ',status:'provider_review',currency:'USD',amount:r.cash_amount,exDate:r.ex_dividend_date,payDate:r.pay_date,source:LTPZ_SOURCE};
}
async function downloadPdfText(url) {
  const r = await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
  if (!r.ok || !/application\/pdf/i.test(r.headers.get('content-type')||'')) throw Error('Aberdeen PDF unavailable');
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length > 2_000_000 || bytes.subarray(0,5).toString() !== '%PDF-') throw Error('unexpected PDF payload');
  return execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8',timeout:10000,maxBuffer:650000});
}
export async function collectPreview(key, deps = {}) {
  const pdf = deps.pdf ?? downloadPdfText;
  const request = deps.request ?? fetch;
  const publicRequest = deps.publicRequest ?? fetch;
  const now = deps.now ?? new Date();
  const publicText=async(url,type)=>{
    const r=await publicRequest(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
    if (!r.ok || !(r.headers.get('content-type')||'').includes(type)) throw Error('public data unavailable');
    const value=await r.text();
    if(value.length>700000) throw Error('public response too large');
    return value;
  };
  const extraPromise=deps.includePortfolio ? collectFive({pdf,now,json:async u=>JSON.parse(await publicText(u,'application/json')),html:u=>publicText(u,'text/html')}) : null;
  const unavailable = (ticker,source,reason) => ({ticker,status:'unavailable',source,reason});
  const [bci,ltpz] = await Promise.all([
    Promise.all([pdf(BCI_SOURCE),pdf(BCI_CAL)]).then(x=>parseBci2026(...x)).catch(()=>unavailable('BCI',BCI_SOURCE,'ISSUER_DOC_UNVERIFIED')),
    (async()=>{
      try {
        const result = await publicRequest(LTPZ_IQ,{signal:AbortSignal.timeout(12000),redirect:'error'});
        if (!result.ok || !/application\/json/i.test(result.headers.get('content-type')||'')) throw Error('ETFIQ JSON unavailable');
        const payload = await result.text();
        if (payload.length > 100000) throw Error('ETFIQ payload cap');
        return parseLtpzEtfiq(JSON.parse(payload),await pdf(LTPZ_CAL),now);
      } catch {
        if (!key) return unavailable('LTPZ',LTPZ_IQ_PAGE,'PUBLIC_EVENT_UNVERIFIED');
      }
      try {
        const url = new URL(LTPZ_API);
        url.search = new URLSearchParams({ticker:'LTPZ',ex_dividend_date:'2026-12-01',limit:'10'});
        const r = await request(url,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(12000),redirect:'error'});
        if (!r.ok) return unavailable('LTPZ',LTPZ_SOURCE,'PROVIDER_REQUEST_FAILED');
        return parseLtpzTrial(await r.json());
      } catch { return unavailable('LTPZ',LTPZ_SOURCE,'PROVIDER_EVENT_UNVERIFIED'); }
    })()
  ]);
  return {schema:'usd-dividend-preview-v1',checkedAt:now.toISOString(),events:[bci,ltpz,...(extraPromise ? [...await extraPromise,{ticker:'IAU',status:'no_regular_distribution',source:'https://www.ishares.com/us/literature/fact-sheet/iau-ishares-gold-trust-fund-fact-sheet-en-us.pdf'}] : [])]};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await collectPreview(process.env.MASSIVE_API_KEY?.trim(),{includePortfolio:true});
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
  // Partial preview is usable, but scripts must never interpret it as both sources verified.
  if (result.events.some(e=>e.status==='unavailable')) process.exitCode=2;
}
