// Private, read-only source previews. No storage, cash confirmation or work scheduling.
export const VG_CAL='https://investor.vanguard.com/content/dam/retail/us/en/pdfs/taxes/divdat-012026.pdf';
export const EMLC_CAL='https://www.vaneck.com/us/en/vaneck-etfs-distributions-schedule-2026.pdf';
export const EMLC_IQ='https://etfiq.com/data/dividends/emlc.json';
export const EMLC_PAGE='https://etfiq.com/funds/emlc/dividends/';
export const NVDA_IR='https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027';
export const NVDA_EVENT='https://smarterdividends.com/api/v1/ex-dividend/2026-12-02';
const vgCusips={VCLT:'92206C813',EDV:'921910709',VT:'922042742'};
export const vgUrl=ticker=>'https://investor.vanguard.com/irr/funds/profile/'+ticker+'.json';
const dates=/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g;
function date(s) {
  if (typeof s !== 'string') throw Error('missing date');
  if (s.includes('/')) {
    const [m,d,y] = s.split('/');
    s=(y.length===2?'20'+y:y)+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
  }
  const day=new Date(s+'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || !Number.isFinite(+day) || day.toISOString().slice(0,10)!==s)
    throw Error('invalid calendar date');
  return s;
}
function money(s) {
  if (typeof s==='string' && /^\$[\d]+\.\d+$/.test(s)) s=Number(s.slice(1));
  if (!Number.isFinite(s) || !(s>0)) throw Error('invalid distribution');
  return s;
}
function record(ticker,status,amount,exDate,payDate,source,extra={}) {
  exDate=date(exDate);payDate=date(payDate);amount=money(amount);
  if (payDate<'2026-01-01' || exDate>payDate) throw Error('outside scope');
  return {ticker,status,currency:'USD',amount,exDate,payDate,source,...extra};
}
export function parseVanguard2026(ticker,payload,calendar) {
  if (!Object.hasOwn(vgCusips,ticker) || payload?.dashboard?.ticker!==ticker || payload?.overview?.cusip!==vgCusips[ticker])
    throw Error('wrong Vanguard fund');
  const lines=calendar.split(/\r?\n/);
  const start=lines.findIndex(l=>new RegExp('\\b'+vgCusips[ticker]+'\\s+'+ticker+'\\s+').test(l));
  if (start<0) throw Error('missing Vanguard calendar row');
  const calendarRows=[(lines[start].match(dates)||[]).map(date)];
  for (const line of lines.slice(start+1,start+40)) {
    if (!line.trim()) continue;
    if (!/^\s*\d{1,2}\//.test(line)) break;
    const parts=(line.match(dates)||[]).map(date);
    if (parts.length!==3) throw Error('unexpected Vanguard dates');
    calendarRows.push(parts);
  }
  const rows=payload.distributions?.incomeCapitalGains;
  if (!Array.isArray(rows)) throw Error('missing Vanguard distributions');
  const latest=rows.filter(r=>r.type==='Dividend' && date(r.payableDate)>='2026-01-01')
    .sort((a,b)=>date(b.payableDate).localeCompare(date(a.payableDate)))[0];
  if (!latest) throw Error('no Vanguard payment within scope');
  const ref=date(latest.recordDate), pay=date(latest.payableDate);
  const matches=calendarRows.filter(([recordDate,,payDate])=>recordDate===ref && payDate===pay);
  if (matches.length!==1) throw Error('Vanguard calendar mismatch');
  return record(ticker,'provider_review',latest.share,matches[0][1],pay,vgUrl(ticker),{calendarSource:VG_CAL});
}
export function parseEmlc2026(payload,calendar,today=new Date()) {
  const asOf=date(payload?.asOf);
  const current=today.toISOString().slice(0,10);
  const r=payload?.v2?.declared?.last;
  if (payload?.ticker!=='EMLC' || payload?.schemaVersion!==1 || payload?.cite?.publisher!=='ETFIQ'
    || payload.cite.as_of!==asOf || asOf>current || +new Date(current)-+new Date(asOf)>9*86400000
    || !r || !['ex, pay date ahead','paid'].includes(r.status) || r.ex!==payload.last || r.ex>asOf
    || r.feed!=='Tiingo end-of-day distributions' || r.payFrom!=='Tiingo corporate actions'
    || r.disagree?.length!==0 || payload.v2.declared.held?.length!==0
    || !r.confirmedBy?.some(x=>x.kind==='Tiingo corporate actions' && x.amount===r.amount)
    || payload.payments?.filter(x=>x.ex===r.ex && x.amount===r.amount).length!==1)
    throw Error('unverified EMLC vendor event');
  const start=calendar.indexOf('Monthly Distribution Dates');
  const end=calendar.indexOf('Quarterly Distribution Dates',start);
  if (start<0 || end<start || !/VanEck J\.P\. Morgan EM Local Currency Bond ETF\s+EMLC\b/.test(calendar))
    throw Error('EMLC schedule missing');
  const valid=calendar.slice(start,end).split('\n').some(l=>{
    const d=l.match(dates);
    return d?.length>=4 && date(d[1])===r.ex && date(d[2])===r.record && date(d[3])===r.pay;
  });
  if (!valid) throw Error('VanEck calendar mismatch');
  return record('EMLC','provider_review',r.amount,r.ex,r.pay,EMLC_PAGE,{calendarSource:EMLC_CAL,asOf});
}
export function parseNvdaDec2026(html,payload) {
  if (!/NVIDIA Announces Financial Results for Third Quarter Fiscal 2027/.test(html)) throw Error('wrong NVIDIA release');
  const candidates=[...html.matchAll(/NVIDIA will pay its next quarterly cash dividend of (\$[\d.]+) per share on (December \d{1,2}, 2026), to all shareholders of record on (December \d{1,2}, 2026)\./g)];
  const vals=[...new Set(candidates.map(m=>m.slice(1).join('|')))];
  if (vals.length!==1 || !Array.isArray(payload?.dividends)) throw Error('unverified NVIDIA release');
  const [amount,pay,ref]=vals[0].split('|');
  const american=s=>date('12/'+s.match(/December (\d+)/)[1]+'/2026');
  const rows=payload.dividends.filter(x=>x.symbol==='NVDA');
  if (rows.length!==1 || rows[0].type!=='stock' || rows[0].special!==false || rows[0].amount!==money(amount)
      || rows[0].pay_date!==american(pay) || payload.ex_date!==american(ref)
      || !['recorded','declared'].includes(rows[0].status)) throw Error('NVIDIA calendar mismatch');
  return record('NVDA','provider_review',amount,payload.ex_date,rows[0].pay_date,NVDA_IR,{calendarSource:NVDA_EVENT});
}
export async function collectFive({pdf,json,html,now}) {
  const check=async(ticker,source,run)=>{
    try { return await run(); } catch { return {ticker,status:'unavailable',source,reason:'SOURCE_EVENT_UNVERIFIED'}; }
  };
  // One request shared by all three Vanguard tickers; no retries, no account access.
  const vgCalendar=Promise.resolve().then(()=>pdf(VG_CAL)).catch(()=>null);
  return Promise.all([
    check('EMLC',EMLC_PAGE,async()=>parseEmlc2026(...await Promise.all([json(EMLC_IQ),pdf(EMLC_CAL)]),now)),
    ...Object.keys(vgCusips).map(ticker=>check(ticker,vgUrl(ticker),async()=>parseVanguard2026(ticker,await json(vgUrl(ticker)),await vgCalendar))),
    check('NVDA',NVDA_IR,async()=>parseNvdaDec2026(...await Promise.all([html(NVDA_IR),json(NVDA_EVENT)]))),
  ]);
}
