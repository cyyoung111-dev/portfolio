// Optional read-only AI event scan while the early-arm runner is waiting.
// Never writes GAS, market history, snapshots, GitHub or Telegram.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {fetchDatedDaily} from './telegram-morning-briefing.mjs';
import {expectedMorningDate} from './telegram-morning-report.mjs';
import {krxSessionStatus} from './krx-session-calendar.mjs';
import {aiWatchOnDate,selectAiEventHighlights,AI_MOVE_THRESHOLD} from './briefing-ai-event-watch.mjs';
import {readNasdaqDailyHistorical} from './briefing-nasdaq-daily-reference.mjs';
import {verifiedSkhyQuote} from './briefing-skhy-adr-parity.mjs';
import {addOfficialSecFilings,verifiedSecFiling} from './briefing-ai-official-sec-events.mjs';

export const WATCH_PATH='.telegram-runtime/ai-watch-morning.json';
export const CLOSE_WATCH_PATH='.telegram-close-runtime/ai-watch-close.json';
function kstClock(now){
 const obj=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(now).map(x=>[x.type,x.value]));
 return {date:obj.year+'-'+obj.month+'-'+obj.day,
  minutes:Number(obj.hour)*60+Number(obj.minute)};
}
function usMarketComplete(date,now){
 if(!date||!Number.isFinite(now.getTime()))return false;
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
  timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(now).map(x=>[x.type,x.value]));
 const nyDate=p.year+'-'+p.month+'-'+p.day;
 return nyDate>date||(nyDate===date&&Number(p.hour)*60+Number(p.minute)>=975);
}
async function bounded(work,ms){
 const controller=new AbortController();let timer;
 try{await Promise.race([work(controller.signal),new Promise(resolve=>{timer=setTimeout(resolve,ms);})]);}
 finally{clearTimeout(timer);controller.abort();}
}
export async function collectEarlyAiWatch({now=()=>new Date(),fetchDaily=fetchDatedDaily,
 fetchImpl=fetch,writeFile=fs.writeFileSync,mkdir=fs.mkdirSync,
 mode='morning',path=mode==='close'?CLOSE_WATCH_PATH:WATCH_PATH}={}){
 const instant=now(),clock=kstClock(instant);
 // After the existing NH prefetch, or on the early close arm. End well before send.
 if(!['morning','close'].includes(mode)||krxSessionStatus(clock.date)!=='OPEN'
  ||(mode==='morning'?(clock.minutes<440||clock.minutes>=457):(clock.minutes<995||clock.minutes>=1015)))
  return {status:'WATCH_WINDOW_SKIPPED'};
 const usDate=expectedMorningDate('NVDA',clock.date);
 const prior=expectedMorningDate('NVDA',usDate);
 if(!prior||!usMarketComplete(usDate,instant))return {status:'WATCH_US_SESSION_UNVERIFIED'};
 const active=aiWatchOnDate(usDate);
 const prices=Array(active.length).fill(null);
 let cursor=0;
 await bounded(async signal=>{
  const limitedFetch=(url,options={})=>fetchImpl(url,{
   ...options,signal:AbortSignal.any([signal,AbortSignal.timeout(1600),...(options.signal?[options.signal]:[])])});
  await Promise.all(Array.from({length:10},async()=>{
   while(cursor<active.length&&!signal.aborted){
    const index=cursor++,item=active[index];
    for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
     if(signal.aborted)break;
     try{
      const row=await fetchDaily(item.label,item.symbol,clock.date,
       {host,fetchImpl:limitedFetch,now:instant,expectedSessionDate:usDate,requireUsd:true,watchPriorDate:prior});
      if(signal.aborted||row?.label!==item.label||row.symbol!==item.symbol
       ||row.date!==usDate||row.source!=='Yahoo Finance 일봉'||!(row.value>0)||!Number.isFinite(row.value)
       ||!(row.previousClose>0)||!Number.isFinite(row.changePercent))continue;
      prices[index]={symbol:item.symbol,label:item.label,date:row.date,value:row.value,
       changePercent:row.changePercent,unit:'USD',source:'YAHOO_DAILY_REFERENCE'};
      break;
     }catch{/* optional source unavailable */}
    }
    if(!prices[index]&&!signal.aborted)try{
     const row=await readNasdaqDailyHistorical(item.symbol,usDate,{now:instant,fetchImpl:limitedFetch,watchPriorDate:prior});
     if(row&&!signal.aborted)prices[index]={...row,label:item.label,unit:'USD'};
    }catch{}
   }
  }));
 },7500);
 const verified=prices.filter(Boolean);
 const selected=selectAiEventHighlights({expectedUsDate:usDate,prices:verified,limit:active.length});
 let events=selected.map(x=>({...x,causeStatus:'NOT_CHECKED'}));
 await bounded(async signal=>{
  const result=await addOfficialSecFilings(selected,{usDate,now:instant,fetchImpl,inspectAll:true,budgetSignal:signal,
    onProgress:(i,item)=>{if(!signal.aborted)events[i]=item;}});
  if(!signal.aborted)events=result;
 },6500);
 const payload={schemaVersion:2,mode,date:clock.date,expectedUsDate:usDate,
  verified:verified.length,total:active.length,events,skhyQuote:verifiedSkhyQuote(verified,usDate)};
 try{
  mkdir(mode==='close'?'.telegram-close-runtime':'.telegram-runtime',{recursive:true});
  writeFile(path,JSON.stringify(payload),{flag:'wx',mode:0o600});
  return {status:'WATCH_VERIFIED_OPTIONAL',verified:verified.length,total:active.length,selected:events.length};
 }catch{return {status:'WATCH_FILE_UNAVAILABLE'};}
}
export function loadEarlyAiWatch(date,{mode='morning',path=mode==='close'?CLOSE_WATCH_PATH:WATCH_PATH,
 now=()=>new Date(),readFile=fs.readFileSync}={}){
 try{
  const clock=kstClock(now()),raw=readFile(path,'utf8');
  if(clock.date!==date||!['morning','close'].includes(mode)
   ||(mode==='morning'?(clock.minutes<460||clock.minutes>=490):(clock.minutes<1020||clock.minutes>=1050))
   ||typeof raw!=='string'||raw.length>26000)return null;
  const value=JSON.parse(raw),usDate=expectedMorningDate('NVDA',date),active=aiWatchOnDate(usDate);
  const statuses=['OFFICIAL_EVENT','CHECKED_NO_DIRECT_REASON','SOURCE_UNAVAILABLE','NOT_CHECKED'];
  if(value?.schemaVersion!==2||value.mode!==mode||value.date!==date||value.expectedUsDate!==usDate
   ||!Array.isArray(value.events)||value.events.length>value.verified
   ||new Set(value.events.map(x=>x?.symbol)).size!==value.events.length
   ||!Number.isInteger(value.verified)||value.total!==active.length||value.verified<0||value.verified>value.total
   ||value.events.some(x=>x?.date!==usDate||!Number.isFinite(x.value)||x.value<=0||
    !Number.isFinite(x.changePercent)||Math.abs(x.changePercent)<AI_MOVE_THRESHOLD||Math.abs(x.changePercent)>300||
    !['YAHOO_DAILY_REFERENCE','NASDAQ_DAILY_REFERENCE'].includes(x.source)||!statuses.includes(x.causeStatus)||
    !active.some(item=>item.symbol===x.symbol&&item.label===x.label)
    ||(x.causeStatus==='OFFICIAL_EVENT')!==Boolean(verifiedSecFiling(x.filing,{symbol:x.symbol,usDate}))
    ||(x.filing!=null&&!verifiedSecFiling(x.filing,{symbol:x.symbol,usDate})))
   ||(value.skhyQuote!=null&&!verifiedSkhyQuote([value.skhyQuote],usDate)))return null;
  return {expectedUsDate:usDate,events:value.events,verified:value.verified,total:value.total,
   skhyQuote:value.skhyQuote||null};
 }catch{return null;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const result=await collectEarlyAiWatch({mode:process.argv[2]==='close'?'close':'morning'});
  console.log(JSON.stringify({kind:'AI_WATCH_OPTIONAL',...result}));
 }catch{
  console.log(JSON.stringify({kind:'AI_WATCH_OPTIONAL',status:'WATCH_UNAVAILABLE'}));
 }
}
