import {krxSessionStatus} from './krx-session-calendar.mjs';
// Pair a dated Yahoo daily row returned by the existing GAS benchmark route
// with an independently published Shinhan securities post-close index page.
// These are non-NH reference indices, NOT KRX official API confirmed closes.
export const SOURCE='YAHOO_SHINHAN_CROSSCHECKED_EOD';
export const PRICE_TYPE='INDEPENDENT_CROSSCHECKED_EOD';
const labels=Object.freeze({KOSPI:'KOSPI',KOSDAQ:'KOSDAQ',KOSPI200:'KOSPI 200'});
export function verifyCrosscheckedYahooIndexes(date,gasPayload,shinhan,previousDate,seriesMap={}){
 if(!shinhan||shinhan.date!==date||shinhan.source!=='SHINHAN_PUBLIC_INDEX'
  ||gasPayload?.status!=='ok'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return [];
 const rows=[];
 for(const [type,label] of Object.entries(labels)){
  const meta=gasPayload.seriesMeta?.[type]||{};
  const daily=gasPayload.series?.[type];
  // KOSPI200 currently supplies a Yahoo-unverified row without a source
  // meta tag; refuse to infer KRX status from that missing tag.
  if(meta.confirmedClose===true||(!['YAHOO_FINANCE'].includes(meta.source)
     &&!(type==='KOSPI200'&&(!meta.source||meta.source==='NONE')))
    ||!Array.isArray(daily)||daily.length!==1)continue;
  const point=daily[0],matched=Number(shinhan.values?.[type]);
  if(point?.date!==date||point.source!=='YAHOO_UNVERIFIED_DAILY'
   ||(point.sourceDate&&point.sourceDate!==date)
   ||!Number.isFinite(point.value)||point.value<=0
   ||!Number.isFinite(matched)||matched<=0
   ||Math.abs(Math.round(point.value*100)-Math.round(matched*100))!==0)continue;
  const prior=Array.isArray(seriesMap[type])
    ?seriesMap[type].filter(r=>r?.date===previousDate&&r.source==='FDR_KRX_CACHE')
    :[];
  const changePercent=prior.length===1&&prior[0].value>0
    ?(matched/prior[0].value-1)*100:null;
  rows.push({type,label,date,value:Math.round(matched*100)/100,
   source:SOURCE,role:'NON_NH_DAILY_INDEX',priceType:PRICE_TYPE,
   comparisonSource:'SHINHAN_PUBLIC_INDEX',
   comparisonPublishedAt:shinhan.publishedAt,changePercent});
 }
 return rows;
}

// Direct public Yahoo transport only when the existing verified sources leave
// a gap. Never turn a same-day candle into an official exchange close.
const symbols=Object.freeze({KOSPI:'^KS11',KOSDAQ:'^KQ11',KOSPI200:'^KS200'});
const dateInKorea=instant=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',
 year:'numeric',month:'2-digit',day:'2-digit'}).format(instant);
function directWindow(date,instant){
 return /^\d{4}-\d{2}-\d{2}$/.test(date)&&krxSessionStatus(date)==='OPEN'
  &&Number.isFinite(instant?.getTime?.())&&dateInKorea(instant)===date
  &&instant.getTime()>=Date.parse(date+'T16:10:00+09:00');
}
function validShinhan(date,shinhan,instant){
 const stamp=Date.parse(shinhan?.publishedAt||'');
 return shinhan?.date===date&&shinhan.source==='SHINHAN_PUBLIC_INDEX'
  &&Number.isFinite(stamp)&&stamp>=Date.parse(date+'T15:40:00+09:00')
  &&stamp<=instant.getTime()&&dateInKorea(new Date(stamp))===date;
}
export function selectDirectYahooIndex(date,type,chart,shinhan,{instant=new Date(),previousDate,seriesMap={}}={}){
 if(!Object.hasOwn(symbols,type)||!directWindow(date,instant)||!validShinhan(date,shinhan,instant))return null;
 const meta=chart?.meta,ts=chart?.timestamp,closes=chart?.indicators?.quote?.[0]?.close;
 const quoteTime=meta?.regularMarketTime;
 if(meta?.symbol!==symbols[type]||meta.instrumentType!=='INDEX'||meta.currency!=='KRW'
   ||meta.exchangeTimezoneName!=='Asia/Seoul'||!Number.isSafeInteger(quoteTime)
   ||quoteTime*1000<Date.parse(date+'T15:30:00+09:00')||quoteTime*1000>instant.getTime()
   ||dateInKorea(new Date(quoteTime*1000))!==date
   ||!Array.isArray(ts)||!Array.isArray(closes)||ts.length!==closes.length||!ts.length||ts.length>30)return null;
 const exact=[];
 for(let i=0;i<ts.length;i++){
  if(!Number.isSafeInteger(ts[i])||ts[i]<=0||ts[i]*1000>instant.getTime())return null;
  if(dateInKorea(new Date(ts[i]*1000))===date)exact.push(closes[i]);
 }
 const value=exact[0],matched=shinhan.values?.[type];
 if(exact.length!==1||!Number.isFinite(value)||value<=0||!Number.isFinite(matched)||matched<=0
   ||Math.round(value*100)!==Math.round(matched*100))return null;
 const prior=Array.isArray(seriesMap[type])?seriesMap[type].filter(r=>r?.date===previousDate
   &&r.source==='FDR_KRX_CACHE'&&Number.isFinite(r.value)&&r.value>0):[];
 return {type,label:labels[type],date,value:Math.round(matched*100)/100,
  source:SOURCE,role:'NON_NH_DAILY_INDEX',priceType:PRICE_TYPE,
  comparisonSource:'SHINHAN_PUBLIC_INDEX',comparisonPublishedAt:shinhan.publishedAt,
  changePercent:prior.length===1?(matched/prior[0].value-1)*100:null};
}
export async function readDirectYahooCrosscheckedIndexes(date,types,shinhan,previousDate,seriesMap,{
 fetchImpl=fetch,now=()=>new Date()
}={}){
 const instant=now();
 if(!directWindow(date,instant)||!validShinhan(date,shinhan,instant))return [];
 const requests=[...new Set(types)].filter(t=>Object.hasOwn(symbols,t));
 return (await Promise.all(requests.map(async type=>{
  for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
   const url=new URL('https://'+host+'/v8/finance/chart/'+encodeURIComponent(symbols[type]));
   const day=Date.parse(date+'T00:00:00+09:00');
   url.searchParams.set('period1',String(Math.floor((day-8*86400000)/1000)));
   url.searchParams.set('period2',String(Math.floor((day+86400000)/1000)));
   url.searchParams.set('interval','1d');
   try{
    const response=await fetchImpl(url.href,{headers:{accept:'application/json'},redirect:'error',
      signal:AbortSignal.timeout(8000)});
    if(!response?.ok||Number(response.headers?.get?.('content-length')||0)>250000)continue;
    const body=await response.json(),charts=body?.chart?.result;
    if(body?.chart?.error||!Array.isArray(charts)||charts.length!==1)continue;
    const row=selectDirectYahooIndex(date,type,charts[0],shinhan,{instant,previousDate,seriesMap});
    if(row)return row;
   }catch{}
  }
  return null;
 }))).filter(Boolean);
}
