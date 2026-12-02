import {formatMarketMovement,formatExactMarketMovement} from './briefing-market-movement.mjs';
// Presentation-only morning supplements. Never replace NH operating closes,
// snapshots, trades, dividends or dated claim/SENT logic.
import {expectedMorningDate,MORNING_SERIES} from './telegram-morning-report.mjs';
import {readTreasuryCurve,verifyTreasuryCurve} from './closing-us-treasury-curve.mjs';
import {FUTURES} from './closing-current-futures.mjs';
import {selectClosingVkospi,verifyClosingVkospi} from './closing-vkospi-reference.mjs';
import {readOfficialKrxVkospiDaily} from './krx-vkospi-daily.mjs';
import {verifyOfficialKrxTurnover,fetchOfficialKrxTurnover} from './closing-krx-turnover.mjs';
import {validateGasEndpoint} from './nh-gas-proxy.mjs';
import {readKofiaLiquidity} from './briefing-kofia-liquidity.mjs';
import {readInvestorTrends} from './briefing-krx-investor-trends.mjs';
import {readMorningBreadth,formatMorningBreadth,morningBreadthPublishedDate} from './telegram-morning-breadth.mjs';
export {formatMorningBreadth};

const US=Object.freeze(['SPX','NASDAQ','NDX']);
const SESSION_MS=90*60000; // 07:40 KST overlaps CME's daily maintenance halt.
function kst(d){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  .formatToParts(d).map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,minute:Number(p.hour)*60+Number(p.minute),
  hhmm:p.hour+':'+p.minute};
}
function validDay(date){return /^\d{4}-\d{2}-\d{2}$/.test(date)
 &&Number.isFinite(Date.parse(date+'T00:00:00Z'))
 &&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;}
function num(v){return Number.isFinite(v)&&v>0&&v<10000000;}
// The 90-minute last-trade rule is intentional during ordinary daily maintenance.
// Only confirmed prolonged closures can waive the expectation of a recent trade.
// CME 2026 Thanksgiving ES/NQ/YM/RTY: 11/26 12:00–17:00 Chicago (18:00–23:00 UTC).
// https://www.cmegroup.com/trading-hours.html ; https://www.discounttrading.com/futures-holiday-schedule.html
export function morningFuturesExpectation(date,instant){
 if(!(instant instanceof Date)||!Number.isFinite(instant.getTime())||!validDay(date)||kst(instant).date!==date)return 'UNVERIFIED';
 const ms=instant.getTime(),halt=Date.parse('2026-11-26T18:00:00Z'),reopen=Date.parse('2026-11-26T23:00:00Z');
 if(ms>halt+SESSION_MS&&ms<reopen)return 'HOLIDAY_HALT';
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(x=>[x.type,x.value]));
 const minute=Number(p.hour)*60+Number(p.minute);
 if(p.weekday==='Sat'||p.weekday==='Sun'&&minute<17*60||p.weekday==='Fri'&&minute>17*60+30)return 'WEEKEND_CLOSED';
 return 'RECENT_QUOTE_EXPECTED';
}
export function validateMorningFuturesQuote(date,id,payload,now){
 const info=FUTURES.find(x=>x.id===id);
 if(!info||!(now instanceof Date)||!Number.isFinite(now.getTime())
  ||kst(now).date!==date||kst(now).minute<390||kst(now).minute>=490)return null;
 const found=payload?.chart?.result;
 if(payload?.chart?.error||!Array.isArray(found)||found.length!==1)return null;
 const chart=found[0],timestamps=chart?.timestamp,closes=chart?.indicators?.quote?.[0]?.close;
 if(chart?.meta?.symbol!==info.symbol||!Array.isArray(timestamps)||!Array.isArray(closes)
  ||timestamps.length!==closes.length||timestamps.length<1||timestamps.length>1000)return null;
 // CME maintenance can append untraded 5-minute bars with null closes.
 // Select the most recent ACTUAL positive trade, not the latest empty slot.
 // Never reuse an older date, malformed positive bar or >90m stale trade.
 let selected=closes.length-1;
 for(let i=0;i<timestamps.length;i++){
  if(!Number.isSafeInteger(timestamps[i])||
    (i>0&&timestamps[i]<=timestamps[i-1]))return null;
 }
 while(selected>=0&&closes[selected]===null)selected--;
 if(selected<0||closes.length-1-selected>18)return null;
 const stamp=timestamps[selected],value=closes[selected];
 if(!num(value)||timestamps.at(-1)*1000>now.getTime()+30000)return null;
 const age=now.getTime()-stamp*1000;
 if(age<0||age>SESSION_MS||kst(new Date(stamp*1000)).date!==date)return null;
 // Compare the same futures symbol to Yahoo's chart reference only.
 // Maintenance bars are not settlement prices; conflicting metadata leaves
 // the last valid traded price visible without a return.
 const reference=chart.meta.chartPreviousClose,alternate=chart.meta.previousClose;
 const comparable=Number.isFinite(reference)&&reference>0
  &&(alternate===undefined||alternate===null
    ||(Number.isFinite(alternate)&&Math.abs(alternate-reference)<=0.000001));
 const changePercent=comparable?(value/reference-1)*100:NaN;
 const movement=Number.isFinite(changePercent)?{previousClose:reference,
  changePercent,changeBasis:'YAHOO_CHART_PREVIOUS_CLOSE'}:{};
 return {id,symbol:info.symbol,value,asOf:new Date(stamp*1000).toISOString(),
  source:'YAHOO_DELAYED_FUTURES_REFERENCE',...movement};
}
export async function readMorningFutures(date,{now=()=>new Date(),fetchImpl=fetch}={}){
 const expectation=morningFuturesExpectation(date,now());
 if(expectation!=='RECENT_QUOTE_EXPECTED')return [];
 return (await Promise.all(FUTURES.map(async info=>{
  for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
   try{
    const target=new URL('https://'+host+'/v8/finance/chart/'+encodeURIComponent(info.symbol));
    target.searchParams.set('interval','5m');target.searchParams.set('range','1d');
    const response=await fetchImpl(target.href,{headers:{accept:'application/json'},
     redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!response?.ok)continue;
    const row=validateMorningFuturesQuote(date,info.id,await response.json(),now());
    if(row)return row;
   }catch{/* fail closed */ }
  }
  return null;
 }))).filter(Boolean);
}
export function formatMorningFutures(date,rows=[],now=new Date(date+'T07:40:00+09:00')){
 const safe=FUTURES.flatMap(info=>{
  const match=rows.filter(r=>r?.id===info.id&&r?.symbol===info.symbol
    &&r?.source==='YAHOO_DELAYED_FUTURES_REFERENCE');
  if(match.length!==1)return [];
  const v=match[0],time=Date.parse(v.asOf);
  if(!num(v.value)||!Number.isFinite(time)||time>now.getTime()
   ||now.getTime()-time>SESSION_MS||kst(new Date(time)).date!==date)return [];
  const {previousClose,changePercent,changeBasis,...quote}=v;
  const comparable=changeBasis==='YAHOO_CHART_PREVIOUS_CLOSE'
   &&Number.isFinite(previousClose)&&previousClose>0&&Number.isFinite(changePercent)
   &&Math.abs(changePercent-(v.value/previousClose-1)*100)<0.000001;
  return [{...quote,...(comparable?{previousClose,changePercent}:{})}];
 });
 if(!safe.length){
  const state=morningFuturesExpectation(date,now);
  if(state==='HOLIDAY_HALT')return '미국 선물 ES/NQ/YM/RTY: CME 휴일 거래 중단 (최근 시세 비대상)';
  if(state==='WEEKEND_CLOSED')return '미국 선물 ES/NQ/YM/RTY: CME 주말 거래 종료 (최근 시세 비대상)';
  return '미국 선물 ES/NQ/YM/RTY: 최근 검증된 시세 미확보';
 }
 return '미국 선물 참고: '+safe.map(r=>r.id+' '+r.value.toLocaleString('en-US',
  {maximumFractionDigits:2})+'pt'+formatMarketMovement(r,'pt')
  +' ('+kst(new Date(r.asOf)).hhmm+')').join(' · ')
  +' [KST · Yahoo 지연 시세, CME 점검시간에는 최종 체결값 · '+safe.length+'/4'
  +(safe.some(r=>Number.isFinite(r.changePercent))?' · 등락률 Yahoo 비교 기준':'')+']';
}
export function formatMorningTreasury(date,rows=[]){
 const safe=verifyTreasuryCurve(date,rows);
 const pick=id=>safe.find(x=>x.id===id);
 const a=pick('UST2Y'),b=pick('UST3Y'),c=pick('UST10Y_FRED');
 const expected=expectedMorningDate('SPX',date);
 const pct=x=>!x?'미확보':x.value.toFixed(2)+'%'+formatExactMarketMovement(x.value,x.previousClose,'',{yieldRate:true})+' ['+x.date
   +(x.date===expected?'':' · 발표 지연')+']'
   +(x.source==='US_TREASURY_PAR_DAILY'?' (미 재무부 Par)':'');
 return '미 국채 2Y '+pct(a)+' · 3Y '+pct(b)
   +' · 10Y '+pct(c)+' · 10Y-2Y '
   +(a&&c&&a.date===c.date&&a.source===c.source?(Math.round((c.value-a.value)*100)>=0?'+':'')
     +Math.round((c.value-a.value)*100)+'bp ['+a.date+']':'기준일 불일치 또는 미확보')
   +' [FRED H.15 / 미 재무부 Par 참고]';
}
export function formatMorningVkospi(rows=[]){
 const x=rows.length===1?rows[0]:null;
 return 'VKOSPI: '+(x&&x.id==='VKOSPI'&&num(x.value)
   ?x.value.toFixed(2)+formatMarketMovement(x,'pt')+' ['+x.date+' · KRX 참고]':'확정 기준일 자료 미확보');
}
export function formatMorningTurnover(date,rows=[]){
 const valid=verifyOfficialKrxTurnover(date,rows);
 if(!valid.length)return 'KOSPI·KOSDAQ 거래대금: 공식 기준일 자료 미확보';
 return '지수 구성종목 거래대금: '+valid.map(x=>x.market+' '
  +(x.valueKrw/1e12).toFixed(2)+'조원').join(' · ')+' ['+date+' · KRX]';
}
async function readGas(date,action,params,{url,token,fetchImpl,gasBudgetMs=16000}){
 if(!url||typeof token!=='string'||token.length<12)return null;
 try{
  const endpoint=validateGasEndpoint(url);
  const response=await fetchImpl(endpoint,{method:'POST',
   headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
   body:new URLSearchParams({action,accessToken:token,...params}),
   redirect:'follow',signal:AbortSignal.timeout(gasBudgetMs)});
  return response?.ok?await response.json():null;
 }catch{return null;}
}
// Read the official dated index constituent turnover from GAS first.
// GitHub's already-authorized KRX key is an independent read-only backup,
// used only when GAS returns less than two exact-date market rows.
// The synthetic prior close timestamp only opens the provider's historical
// read gate; it does not assert when the response was actually published.
export async function readMorningTurnover(expectedKr,{url,token,authKey,fetchImpl=fetch,
 fetchDirect=fetchOfficialKrxTurnover,onDiagnostic=()=>{},gasBudgetMs=16000}={}){
 const emit=(status,market=null)=>{try{onDiagnostic({source:'TURNOVER',status,
  ...(market?{market}:{})});}catch{}};
 if(!validDay(expectedKr)){emit('DATE_UNVERIFIED');return [];}
 const data=await readGas(expectedKr,'getKrxMarketTurnover',{date:expectedKr},
  {url,token,fetchImpl,gasBudgetMs});
 const primary=data?.status==='ok'&&data.date===expectedKr&&data.readOnly===true
  &&data.source==='KRX_OFFICIAL_INDEX_DAILY'&&Array.isArray(data.rows)
  ?verifyOfficialKrxTurnover(expectedKr,data.rows):[];
 if(primary.length===2){emit('GAS_BOTH_VERIFIED');return primary;}
 emit(!data?'GAS_UNAVAILABLE':data.status==='ok'?'GAS_PARTIAL_OR_EMPTY':'GAS_STATUS_UNVERIFIED');
 if(typeof authKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(authKey)){
  emit('KEY_UNAVAILABLE');return primary;
 }
 let reported=false;
 const allowed=new Set(['KRX_DIRECT_CONFIG_OR_SESSION_UNVERIFIED',
  'KRX_DIRECT_ACCESS_DENIED','KRX_DIRECT_HTTP_UNAVAILABLE',
  'KRX_DIRECT_PAYLOAD_UNVERIFIED','KRX_DIRECT_NO_EXACT_ROW',
  'KRX_DIRECT_NETWORK_OR_PARSE_FAILED','KRX_DIRECT_VERIFIED']);
 try{
  const direct=verifyOfficialKrxTurnover(expectedKr,await fetchDirect(expectedKr,{
   authKey,fetchImpl,now:()=>new Date(expectedKr+'T17:08:00+09:00'),
   onDiagnostic:({market,status}={})=>{
    if(allowed.has(status)&&['KOSPI','KOSDAQ'].includes(market)){
     reported=true;emit(status,market);
    }
   }
  }));
  if(direct.length===2){emit('DIRECT_BOTH_VERIFIED');return direct;}
  if(!reported)emit('DIRECT_UNVERIFIED');
  return primary;
 }catch{emit('DIRECT_EXCEPTION');return primary;}
}
// Prefer exact-date GAS readback; if missing, query the already-approved
// derivative KRX daily index directly with the Actions-only credential.
export async function readMorningVkospi(date,{
 url,token,authKey=process.env.KRX_AUTH_KEY,fetchImpl=fetch,
 now=()=>new Date(),fetchDirect=readOfficialKrxVkospiDaily,
 onDiagnostic=()=>{},gasBudgetMs=16000
}={}){
 const emit=status=>{try{onDiagnostic({source:'VKOSPI',status});}catch{}};
 if(!validDay(date)){emit('DATE_UNVERIFIED');return [];}
 const gas=await readGas(date,'getBenchmark',{benchmark:'VKOSPI',from:date,to:date},
  {url,token,fetchImpl,gasBudgetMs});
 const primary=selectClosingVkospi(date,gas);
 if(primary.length===1){emit('GAS_VERIFIED');return primary;}
 emit(!gas?'GAS_UNAVAILABLE':gas.status==='error'
   ?'GAS_STATUS_UNVERIFIED':'GAS_NO_EXACT_VALID_ROW');
 const allowed=new Set(['KRX_DIRECT_CONFIG_OR_SESSION_UNVERIFIED',
  'KRX_DIRECT_SESSION_UNVERIFIED','KRX_DIRECT_ACCESS_DENIED',
  'KRX_DIRECT_HTTP_UNAVAILABLE','KRX_DIRECT_NO_EXACT_ROW',
  'KRX_DIRECT_NETWORK_OR_PARSE_FAILED','KRX_DIRECT_VERIFIED']);
 let reported=false;
 try{
  const valid=verifyClosingVkospi(date,await fetchDirect(date,{
   authKey,fetchImpl,now,onDiagnostic:status=>{
    if(allowed.has(status)){reported=true;emit(status);}
   }
  }));
  if(!reported)emit(valid.length?'KRX_DIRECT_VERIFIED':'DIRECT_UNVERIFIED');
  return valid;
 }catch{emit('DIRECT_EXCEPTION');return [];}
}

export async function readMorningSupplements(date,{now=()=>new Date(),fetchImpl=fetch,
 fetchDaily,nhRows=[],breadthKey=process.env.KRX_AUTH_KEY,url=process.env.GAS_WEB_APP_URL,
 token=process.env.GAS_ACCESS_TOKEN}={}){
 if(!validDay(date)||typeof fetchDaily!=='function')return {};
 const krxReasons=[];
 const onKrx=entry=>{if(krxReasons.length<16)krxReasons.push(entry);};
 const expectedUs=expectedMorningDate('SPX',date);
 // KRX daily Open API can still lack yesterday's rows at 07:40 KST.
 // Reuse the conservative 08:15 release-eligibility date for official daily
 // index references (VKOSPI / index-constituent turnover), as for A/D.
 // This selects only a request date: exact official rows are still mandatory.
 const officialKrxDate=morningBreadthPublishedDate(date,now());
 const missing=US.filter(id=>!nhRows.some(r=>r?.symbol===MORNING_SERIES.find(x=>x.id===id)?.symbol
  &&r.date===expectedUs&&r.source==='NH_INDEX_DAILY'));
 const [usReferences,treasury,futures,vk,turnover,breadth,liquidity,investors]=await Promise.all([
  Promise.all(missing.map(async id=>{
   const info=MORNING_SERIES.find(x=>x.id===id);
   // Bounded backup host, only for missing NH series.
   for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
    try{
     const row=await fetchDaily(info.label,info.symbol,date,{fetchImpl,now:now(),host,
      expectedSessionDate:expectedUs});
     if(row?.date===expectedUs&&row.source==='Yahoo Finance 일봉'
       &&row.symbol===info.symbol&&row.label===info.label&&num(row.value))
       return {...row,referenceOnly:true};
    }catch{}
   }
   return null;
  })).then(x=>x.filter(Boolean)),
  readTreasuryCurve(date,{fetchImpl}).catch(()=>[]),
  readMorningFutures(date,{now,fetchImpl}).catch(()=>[]),
  readMorningVkospi(officialKrxDate,{url,token,authKey:breadthKey,fetchImpl,now,
   onDiagnostic:onKrx}).catch(()=>[]),
  readMorningTurnover(officialKrxDate,{url,token,authKey:breadthKey,fetchImpl,
   onDiagnostic:onKrx}).catch(()=>[]),
  readMorningBreadth(date,{authKey:breadthKey,now,fetchImpl,
   onDiagnostic:onKrx}).catch(()=>[]),
  readKofiaLiquidity(date,{fetchImpl}).catch(()=>null),
  readInvestorTrends(date,{mode:'morning',now,fetchImpl}).catch(()=>null)
 ]);
 return {usReferences,treasury,futures,vkospi:vk,turnover,breadth,liquidity,investors,
  turnoverDate:officialKrxDate,krxReasons};
}
