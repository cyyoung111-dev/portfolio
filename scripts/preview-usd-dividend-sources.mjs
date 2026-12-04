import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const BCI_SOURCE = 'https://www.aberdeeninvestments.com/docs?editionId=5e9e5fb4-6a81-48af-9324-b3950138c02c';
const BCI_CAL = 'https://www.aberdeeninvestments.com/docs?editionId=b8431c66-0010-4359-bcd7-b097010a32cc';
const LTPZ_SOURCE = 'https://massive.com/docs/rest/stocks/corporate-actions/dividends';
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
  return execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8',timeout:10000,maxBuffer:250000});
}
export async function collectPreview(key, deps = {}) {
  const pdf = deps.pdf ?? downloadPdfText;
  const request = deps.request ?? fetch;
  const unavailable = (ticker,source,reason) => ({ticker,status:'unavailable',source,reason});
  const [bci,ltpz] = await Promise.all([
    Promise.all([pdf(BCI_SOURCE),pdf(BCI_CAL)]).then(x=>parseBci2026(...x)).catch(()=>unavailable('BCI',BCI_SOURCE,'ISSUER_DOC_UNVERIFIED')),
    (async()=>{
      if (!key) return unavailable('LTPZ',LTPZ_SOURCE,'API_KEY_REQUIRED');
      try {
        const url = new URL(LTPZ_API);
        url.search = new URLSearchParams({ticker:'LTPZ',ex_dividend_date:'2026-12-01',limit:'10'});
        const r = await request(url,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(12000),redirect:'error'});
        if (!r.ok) return unavailable('LTPZ',LTPZ_SOURCE,'PROVIDER_REQUEST_FAILED');
        return parseLtpzTrial(await r.json());
      } catch { return unavailable('LTPZ',LTPZ_SOURCE,'PROVIDER_EVENT_UNVERIFIED'); }
    })()
  ]);
  return {schema:'usd-dividend-preview-v1',checkedAt:new Date().toISOString(),events:[bci,ltpz]};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await collectPreview(process.env.MASSIVE_API_KEY?.trim());
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
  // Partial preview is usable, but scripts must never interpret it as both sources verified.
  if (result.events.some(e=>e.status==='unavailable')) process.exitCode=2;
}
