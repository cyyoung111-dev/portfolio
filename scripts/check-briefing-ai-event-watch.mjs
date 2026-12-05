import assert from 'node:assert/strict';
import {AI_EVENT_WATCH,selectAiEventHighlights,formatAiEventHighlights,appendAiWatchMoves,aiWatchOnDate}
 from './briefing-ai-event-watch.mjs';
import {collectEarlyAiWatch,loadEarlyAiWatch} from './telegram-ai-watch-prefetch.mjs';
import {formatFullMorningBriefing} from './telegram-morning-report.mjs';

const date='2026-11-12',usDate='2026-11-11';
assert.equal(AI_EVENT_WATCH.length,41,'38 existing plus PANW, CRM and ANT');
assert.equal(new Set(AI_EVENT_WATCH.map(x=>x.symbol)).size,AI_EVENT_WATCH.length);
for(const symbol of ['MU','SKHY','TSM','SNDK','CRWV','IREN','MSFT','AMZN','GOOGL',
 'META','SPCX','AMD','INTC','ARM','QCOM','ANET','AAPL','TSLA','PLTR','BE',
 'GEV','ORCL','ASML','NVDA','AVGO','NBIS','VRT','ETN','MRVL','ALAB',
 'CEG','APLD','COHR','LITE','LRCX','WDC','NOW','DDOG','PANW','CRM','ANT'])
 assert.ok(AI_EVENT_WATCH.some(x=>x.symbol===symbol),symbol);
const make=(symbol,changePercent,session=usDate)=>{
 const item=AI_EVENT_WATCH.find(x=>x.symbol===symbol);
 return {symbol,label:item.label,date:session,value:120,changePercent,unit:'USD',
  source:'YAHOO_DAILY_REFERENCE'};
};
const prices=[
 make('MU',12),make('SKHY',9),make('CRWV',12),make('MSFT',5),
 make('TSM',3),make('NVDA',2),make('ASML',5),make('META',1),
 make('SNDK',9,'2026-11-10')
];
const events=selectAiEventHighlights({expectedUsDate:usDate,prices,marketChangePercent:2});
assert.equal(events.length,3);
assert.ok(events.some(x=>x.symbol==='MU'));
assert.ok(selectAiEventHighlights({expectedUsDate:usDate,prices,limit:41}).some(x=>x.symbol==='TSM'));
assert.ok(!events.some(x=>x.symbol==='SNDK'));
// New primary and secondary coverage are fully selectable when their move is material.
const addedSymbols=['NBIS','VRT','ETN','MRVL','ALAB','CEG','APLD','COHR',
 'LITE','LRCX','WDC','NOW','DDOG'];
assert.equal(addedSymbols.length,13);
for(const symbol of addedSymbols){
 const item=AI_EVENT_WATCH.find(x=>x.symbol===symbol);
 const single=selectAiEventHighlights({
   expectedUsDate:usDate,prices:[make(symbol,12)],marketChangePercent:1
 });
 assert.equal(single.length,1,'new symbol must be selectable: '+symbol);
 assert.equal(single[0].sector,item.sector);
}
const optics=selectAiEventHighlights({
 expectedUsDate:usDate,prices:[make('LITE',12),make('COHR',12),make('VRT',7)]
});
assert.equal(optics.length,3);
assert.ok(optics.some(x=>x.symbol==='LITE'));
assert.ok(optics.some(x=>x.symbol==='COHR'));

assert.equal(new Set(events.map(x=>x.symbol)).size,3);
const output=formatAiEventHighlights({expectedUsDate:usDate,events});
assert.ok(output.join('\n').includes('미국 정규장'));
assert.ok(output.join('\n').includes('별도 확인'));
assert.ok(output.join('\n').includes('나스닥100 대비'));
assert.deepEqual(formatAiEventHighlights({expectedUsDate:usDate,events:[]}),[]);
assert.deepEqual(selectAiEventHighlights({expectedUsDate:usDate,prices:[
 make('MU',40,'2026-11-10'),make('MU',50,'2026-11-10')]}),[]);
assert.deepEqual(selectAiEventHighlights({expectedUsDate:usDate,prices:[
 make('MU',30),make('MU',30)]}),[],'duplicate daily quote is ambiguous');
const nowEarly=()=>new Date('2026-11-12T07:24:00+09:00');
let content='',calls=0;
const mockDaily=async(label,symbol)=>{
 calls++;
 const item=AI_EVENT_WATCH.find(x=>x.label===label&&x.symbol===symbol);
 return item?{label,symbol,date:usDate,value:100,previousClose:100,
  changePercent:symbol==='MU'?13:symbol==='CRWV'?12:1,
  source:'Yahoo Finance 일봉'}:null;
};
const early=await collectEarlyAiWatch({now:nowEarly,fetchDaily:mockDaily,
 fetchImpl:async()=>{throw Error('unused');},mkdir:()=>{},
 writeFile:(_path,value)=>{content=value;}});
assert.equal(early.status,'WATCH_VERIFIED_OPTIONAL');
assert.equal(early.verified,40);
assert.equal(calls,40);
// Partial provider coverage is explicit; investigate verified movers anyway.
let partialRaw='';
const partial=await collectEarlyAiWatch({now:nowEarly,
 fetchImpl:async()=>({ok:false,status:503}),
 fetchDaily:async(label,symbol)=>['MU','CRWV'].includes(symbol)
  ?{label,symbol,date:usDate,value:100,previousClose:80,changePercent:20,source:'Yahoo Finance 일봉'}
  :null,
 mkdir:()=>{},writeFile:(_path,value)=>{partialRaw=value;}});
assert.equal(partial.verified,2);
assert.equal(partial.selected,2);
assert.equal(JSON.parse(partialRaw).events.length,2);
const loaded=loadEarlyAiWatch(date,{now:()=>new Date('2026-11-12T07:44:00+09:00'),
 readFile:()=>content});
assert.equal(loaded.expectedUsDate,usDate);
assert.deepEqual(loaded.skhyQuote,{
 symbol:'SKHY',label:'SK하이닉스 ADR',date:usDate,value:100,
 source:'YAHOO_DAILY_REFERENCE'
});
const poisoned=JSON.parse(content);
poisoned.skhyQuote={...poisoned.skhyQuote,date:'2026-11-10'};
assert.equal(loadEarlyAiWatch(date,{
 now:()=>new Date('2026-11-12T07:44:00+09:00'),
 readFile:()=>JSON.stringify(poisoned)}),null);
assert.ok(loaded.events.some(x=>x.symbol==='MU'));
assert.equal(loadEarlyAiWatch(date,{now:nowEarly,readFile:()=>content}),null);
assert.equal(loadEarlyAiWatch(date,{now:()=>new Date('2026-11-12T07:44:00+09:00'),
 readFile:()=>content.replace('2026-11-11','2026-11-10')}),null);
const skipped=await collectEarlyAiWatch({now:()=>new Date('2026-11-12T07:39:00+09:00'),
 fetchDaily:async()=>{throw Error('not allowed');}});
assert.equal(skipped.status,'WATCH_WINDOW_SKIPPED');
assert.equal(aiWatchOnDate('2026-12-04').length,41);
assert.equal(aiWatchOnDate('2026-11-18').some(x=>x.symbol==='ANT'),false);
let closing='', closeCalls=0;
const close=await collectEarlyAiWatch({mode:'close',
 now:()=>new Date('2026-12-04T16:45:00+09:00'),
 fetchDaily:async(label,symbol,date,opts)=>{
   closeCalls++;assert.equal(opts.expectedSessionDate,'2026-12-03');assert.equal(opts.watchPriorDate,'2026-12-02');assert.equal(opts.requireUsd,true);
   return {label,symbol,date:'2026-12-03',value:103,previousClose:100,changePercent:symbol==='CRM'?-3:3,source:'Yahoo Finance 일봉'};
 },mkdir:()=>{},writeFile:(_path,v)=>{closing=v;},fetchImpl:async()=>({ok:false})});
assert.equal(close.verified,41);assert.equal(close.selected,41);assert.equal(closeCalls,41);
const closeRead=loadEarlyAiWatch('2026-12-04',{mode:'close',now:()=>new Date('2026-12-04T17:00:00+09:00'),readFile:()=>closing});
assert.equal(closeRead.events.some(x=>x.symbol==='ANT'),true);
assert.equal(closeRead.events.find(x=>x.symbol==='CRM').changePercent,-3);
assert.equal(loadEarlyAiWatch('2026-12-04',{now:()=>new Date('2026-12-04T07:41:00+09:00'),readFile:()=>closing}),null);
assert.match(appendAiWatchMoves('시장',{watch:closeRead,expectedUsDate:'2026-12-03',mode:'close'}),/오늘 밤 미국장 참고/);
assert.match(appendAiWatchMoves('시장',{watch:closeRead,expectedUsDate:'2026-12-03',mode:'close'}),/PANW/);
assert.ok(appendAiWatchMoves('시장',{watch:closeRead,expectedUsDate:'2026-12-03',mode:'close'}).split('\n').filter(x=>x.startsWith('• ')).length<=3);
assert.equal((await collectEarlyAiWatch({mode:'close',now:()=>new Date('2026-12-04T16:55:00+09:00')})).status,'WATCH_WINDOW_SKIPPED');
const rows=[
 {label:'S&P 500',symbol:'^GSPC',date:usDate,value:7600,changePercent:1.2},
 {label:'NASDAQ100',symbol:'^NDX',date:usDate,value:28000,
  changePercent:2.2,source:'NH_INDEX_DAILY'},
 {label:'SOX',symbol:'^SOX',date:usDate,value:10000,changePercent:4.2},
 {label:'VIX',symbol:'^VIX',date:usDate,value:18,changePercent:-2.0}
];
const message=formatFullMorningBriefing(date,null,rows,{
 now:new Date('2026-11-12T07:44:00+09:00'),watchEvidence:loaded});
assert.match(message,/AI 밸류체인 주요 변동/);
assert.match(message,/마이크론 \(MU\)/);
assert.match(message,/나스닥100 대비/);
assert.ok(message.length<=3900);
const noWatch=formatFullMorningBriefing(date,null,rows,{now:new Date('2026-11-12T07:44:00+09:00')});
assert.doesNotMatch(noWatch,/AI 밸류체인 주요 변동/);
console.log('AI event watch selection, provenance, optional prefetch and rendering: PASS');

const {addOfficialSecFilings}=await import('./briefing-ai-official-sec-events.mjs');
const {events:fortyOne}=closeRead;
const ids=Object.fromEntries(fortyOne.map((item,index)=>[item.symbol,index+1]));
const requests=[];
const checkedAll=await addOfficialSecFilings(fortyOne,{usDate:'2026-12-03',now:new Date('2026-12-04T16:45:00+09:00'),
 inspectAll:true,userAgent:'Portfolio contact@example.com',fetchImpl:async(url)=>{
   if(url.endsWith('/company_tickers.json'))return {ok:true,json:async()=>Object.fromEntries(fortyOne.map((item,index)=>[index,{ticker:item.symbol,cik_str:index+1}]))};
   const id=Number(url.match(/CIK(\d{10})\.json$/)?.[1]);requests.push(id);
   if(id===ids.CRM)return {ok:false};
   return {ok:true,json:async()=>({cik:id,
    filings:{recent:{form:[id===ids.PANW?'8-K':'4'],filingDate:['2026-12-03'],accessionNumber:['0000001234-26-123456']}}})};
 }});
assert.equal(requests.length,41);
assert.equal(new Set(requests).size,41);
assert.equal(checkedAll.find(x=>x.symbol==='PANW').causeStatus,'OFFICIAL_EVENT');
assert.equal(checkedAll.find(x=>x.symbol==='CRM').causeStatus,'SOURCE_UNAVAILABLE');
assert.equal(checkedAll.find(x=>x.symbol==='ANT').causeStatus,'CHECKED_NO_DIRECT_REASON');
const enriched=appendAiWatchMoves('시장',{watch:{...closeRead,events:checkedAll},expectedUsDate:'2026-12-03',mode:'close'});
assert.match(enriched,/sec\.gov\/Archives\/edgar\/data\//);
assert.match(enriched,/인과 미확인/);
assert.ok(enriched.length<=3900);
