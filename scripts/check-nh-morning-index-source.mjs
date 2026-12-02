import assert from 'node:assert/strict';
import {readNhMorningIndexes} from './nh-morning-index-source.mjs';
import {collectNhIndexPrefetch,loadPrefetchedNhIndexes} from './telegram-morning-prefetch.mjs';
import {collectMorningSeries,formatFullMorningBriefing} from './telegram-morning-report.mjs';
import {mergeMorningSourceRows,NH_ONLY_INDEX_SYMBOLS} from './telegram-morning-master.mjs';
import {runTelegramMorning} from './telegram-morning-briefing.mjs';

const day='2026-10-30',url='https://script.google.com/macros/s/EXAMPLE123456/exec';
const prices={SP500:['SPX',7720.39,7680.12],NASDAQ:['COMP',26184.72,26000],
 NASDAQ100:['NDX',29402.51,29300]};
function validPayload(){
 const series={},seriesMeta={};
 for(const [type,[code,last,previous]] of Object.entries(prices)){
  seriesMeta[type]={source:'NH_INDEX_DAILY',providerCode:code};
  series[type]=[
    {date:'2026-10-28',sourceDate:'2026-10-28',value:previous,source:'NH_INDEX_DAILY',
      status:'CONFIRMED',priceType:'REGULAR_CLOSE'},
    {date:'2026-10-29',sourceDate:'2026-10-29',value:last,source:'NH_INDEX_DAILY',
      status:'CONFIRMED',priceType:'REGULAR_CLOSE'}
  ];
 }
 return {status:'ok',series,seriesMeta};
}
let calls=0;
const fetchImpl=async(target,{body,method})=>{
 calls++;
 assert.equal(target,url);
 assert.equal(method,'POST');
 const query=new URLSearchParams(body);
 assert.equal(query.get('action'),'getBenchmarks');
 assert.equal(query.get('accessToken'),'TEST-GAS-ACCESS');
 assert.equal(query.get('benchmarks'),'SP500,NASDAQ,NASDAQ100');
 assert.equal(query.get('to'),'2026-10-29');
 assert.equal(query.get('fresh'),'0');
 assert.ok(!query.has('NHPLUG_APP_KEY')&&!query.has('NHPLUG_APP_SECRET'));
 return {ok:true,json:async()=>validPayload()};
};
const nh=await readNhMorningIndexes(day,{url,token:'TEST-GAS-ACCESS',fetchImpl});
assert.equal(calls,1,'one GAS request for three index series');
assert.equal(nh.length,3);
assert.deepEqual(nh.map(r=>r.symbol),['^GSPC','^IXIC','^NDX']);
assert.deepEqual(nh.map(r=>r.value),[7720.39,26184.72,29402.51]);
assert.ok(nh.every(r=>r.date==='2026-10-29'&&r.source==='NH_INDEX_DAILY'&&Number.isFinite(r.changePercent)));
// A stale saved sheet must not veto an independently dated, NH-confirmed
// fresh getBenchmarks read. No Yahoo number becomes an NH observation.
const attempts=[];
const recovered=await readNhMorningIndexes(day,{
 url,token:'TEST-GAS-ACCESS',onDiagnostic:()=>{},
 fetchImpl:async(_target,{body})=>{
  const fresh=new URLSearchParams(body).get('fresh');
  attempts.push(fresh);
  const payload=validPayload();
  if(fresh==='0')payload.series.NASDAQ100.pop();
  return {ok:true,json:async()=>payload};
 }
});
assert.deepEqual(attempts,['0','1']);
assert.equal(recovered.length,3);
assert.ok(recovered.every(r=>r.source==='NH_INDEX_DAILY'&&r.date==='2026-10-29'));
let partialModes=[];
const partial=await readNhMorningIndexes(day,{
 url,token:'TEST-GAS-ACCESS',onDiagnostic:()=>{},
 fetchImpl:async(_target,{body})=>{
  const mode=new URLSearchParams(body).get('fresh');
  partialModes.push(mode);
  const payload=validPayload();
  payload.series.NASDAQ100.pop();
  if(mode==='1')payload.series.SP500.pop();
  return {ok:true,json:async()=>payload};
 }
});
assert.deepEqual(partialModes,['0','1']);
assert.equal(partial.length,2,'never lose accepted NH cached rows to an inferior refresh');
const complementary=await readNhMorningIndexes(day,{
 url,token:'TEST-GAS-ACCESS',onDiagnostic:()=>{},
 fetchImpl:async(_target,{body})=>{
  const mode=new URLSearchParams(body).get('fresh');
  const payload=validPayload();
  if(mode==='0')payload.series.NASDAQ100.pop();
  else {
   payload.series.SP500.pop();
   payload.series.NASDAQ[1].value=26200;
  }
  return {ok:true,json:async()=>payload};
 }
});
assert.deepEqual(complementary.map(r=>r.symbol),['^GSPC','^IXIC','^NDX'],
 'complementary verified NH responses must retain all three indices');
assert.equal(complementary[0].value,7720.39);
assert.equal(complementary[1].value,26200,'verified fresh series supersedes its own cached series');
assert.equal(complementary[1].previousClose,26000);
assert.equal(complementary[2].value,29402.51);
const missingPrior=await readNhMorningIndexes(day,{
 url,token:'TEST-GAS-ACCESS',onDiagnostic:()=>{},
 fetchImpl:async()=>{
  const payload=validPayload();
  payload.series.SP500[0].date='2026-10-27';
  payload.series.SP500[0].sourceDate='2026-10-27';
  return {ok:true,json:async()=>payload};
 }
});
assert.deepEqual(missingPrior.map(r=>r.symbol),['^IXIC','^NDX'],
 'an older close is not the previous trading session');

let yahooCalls=0;
const yahoo=await collectMorningSeries(day,{
 skipSymbols:new Set(nh.map(x=>x.symbol)),
 fetchDaily:async(label,symbol)=>{yahooCalls++;return {label,symbol,date:'2026-10-29',value:1,changePercent:0,source:'Yahoo Finance 일봉'};}
});
assert.equal(yahooCalls,18);
assert.equal(yahoo.length,18);
const combined=mergeMorningSourceRows(yahoo,[],nh);
const text=formatFullMorningBriefing(day,null,combined);
assert.match(text,/S&P 500: 7,720.39.*\[2026-10-29\]/);
assert.match(text,/NASDAQ: 26,184.72.*\[2026-10-29\]/);
assert.match(text,/NASDAQ100: 29,402.51.*\[2026-10-29\]/);
const yy=[{label:'S&P 500',symbol:'^GSPC',date:'2026-10-29',value:7000,source:'Yahoo Finance 일봉'}];
assert.equal(mergeMorningSourceRows(yy,[],nh)[0].value,7720.39);
assert.deepEqual(NH_ONLY_INDEX_SYMBOLS,['^GSPC','^IXIC','^NDX']);
assert.deepEqual(mergeMorningSourceRows(yy,[],[]),[],
 'NH missing must not silently fall back to Yahoo for the same index');
assert.deepEqual(mergeMorningSourceRows([],[
 {label:'NASDAQ',symbol:'^IXIC',date:'2026-10-29',value:26000,source:'MARKET_MASTER'}
],[]),[],'unverified market master cannot override missing NH');
let sentMessage='',requestedYahoo=[];
const outage=await runTelegramMorning({
 now:()=>new Date('2026-10-30T07:45:00+09:00'),event:'schedule',attempt:1,
 token:'test',chatId:'test',referenceFetch:async()=>null,
 fetchImpl:async target=>{
  const requestUrl=String(target);
  if(requestUrl.includes('/v8/finance/chart/'))
   requestedYahoo.push(decodeURIComponent(new URL(requestUrl).pathname.split('/').at(-1)));
  return {ok:false};
 },
 send:async(_token,_chat,text)=>{sentMessage=text;}
});
assert.equal(outage.status,'SENT_SOURCE_MISSING');
assert.equal(new Set(requestedYahoo).size,22,'15 primary Yahoo daily series plus three US reference reads and four delayed futures');
assert.ok(requestedYahoo.length<=44,
 '15 primary daily series, 3 public fallback indices, 4 futures (up to two hosts each)');
assert.ok([...new Set(requestedYahoo)].every(symbol=>
 requestedYahoo.filter(x=>x===symbol).length<=2),'per-series bounded Yahoo retry');
assert.ok(NH_ONLY_INDEX_SYMBOLS.every(symbol=>requestedYahoo.includes(symbol)),
 'missing NH indices may be queried only as separate reference-only candidates');
assert.match(sentMessage,/S&P 500: 미확보/);
assert.match(sentMessage,/NASDAQ: 미확보/);
assert.match(sentMessage,/NASDAQ100: 미확보/);

// End-to-end morning path: stored NH closes must bypass Yahoo stock queries,
// while their source is visibly labeled (no live NH OAuth or financial writes).
const priorUrl=process.env.GAS_WEB_APP_URL,priorToken=process.env.GAS_ACCESS_TOKEN;
process.env.GAS_WEB_APP_URL=url;
process.env.GAS_ACCESS_TOKEN='TEST-GAS-ACCESS';
let actualText='',yahooTargets=[],historyCalls=0;
try{
 const result=await runTelegramMorning({
  now:()=>new Date('2026-10-30T07:45:00+09:00'),event:'schedule',attempt:1,
  referenceFetch:async()=>null,token:'test',chatId:'test',
  fetchImpl:async(target,options={})=>{
   const targetUrl=String(target);
   if(targetUrl===url){
     const action=new URLSearchParams(options.body).get('action');
     if(action==='getBenchmarks')return {ok:true,json:async()=>validPayload()};
     if(action==='getMarketBriefingMaster')return {ok:true,json:async()=>({status:'ok',observations:[]})};
     if(action==='getPriceHistory'){
       historyCalls++;
       return {ok:true,json:async()=>({status:'ok',prices:{
        '005930':[{date:'2026-10-29',price:120,source:'NH_REGULAR_CLOSE'}],
        '000660':[{date:'2026-10-29',price:220,source:'NH_REGULAR_CLOSE'}],
        NVDA:[{date:'2026-10-29',price:210,source:'NH_REGULAR_CLOSE'}],
        MU:[{date:'2026-10-29',price:180,source:'NH_REGULAR_CLOSE'}]}})};
     }
     throw Error('unexpected GAS action');
   }
   if(targetUrl.includes('/v8/finance/chart/'))
     yahooTargets.push(decodeURIComponent(new URL(targetUrl).pathname.split('/').at(-1)));
   return {ok:false};
  },
  send:async(_token,_chat,message)=>{actualText=message;}
 });
 assert.equal(result.status,'SENT_SOURCE_MISSING');
 assert.equal(historyCalls,1,'one stored NH history batch');
 for(const s of ['005930.KS','000660.KS','NVDA','MU'])
   assert.ok(!yahooTargets.includes(s),'valid NH close skips duplicate Yahoo '+s);
 assert.match(actualText,/삼성전자: 120 .*2026-10-29/);
 assert.match(actualText,/SK하이닉스: 220 .*2026-10-29/);
 assert.match(actualText,/엔비디아: 210 .*2026-10-29/);
 assert.match(actualText,/마이크론: 180 .*2026-10-29/);
}finally{
 if(priorUrl===undefined)delete process.env.GAS_WEB_APP_URL;
 else process.env.GAS_WEB_APP_URL=priorUrl;
 if(priorToken===undefined)delete process.env.GAS_ACCESS_TOKEN;
 else process.env.GAS_ACCESS_TOKEN=priorToken;
}
async function altered(change){
 return readNhMorningIndexes(day,{url,token:'TEST-GAS-ACCESS',
  fetchImpl:async()=>{const obj=validPayload();change(obj);return {ok:true,json:async()=>obj};}});
}
assert.equal((await altered(o=>{o.seriesMeta.SP500.providerCode='WRONG';})).length,2);
assert.equal((await altered(o=>{o.series.NASDAQ.pop();})).length,2);
assert.equal((await altered(o=>{o.series.NASDAQ100[1].source='YAHOO_FINANCE';})).length,2);
assert.equal((await altered(o=>{o.series.SP500[1].date='2026-10-28';})).length,2);
assert.equal((await altered(o=>{o.seriesMeta.NASDAQ.source='YAHOO_FINANCE';})).length,2);
assert.deepEqual(await readNhMorningIndexes(day,{url:'https://example.com/exec',
 token:'TEST-GAS-ACCESS',fetchImpl:async()=>{throw Error('UNEXPECTED_REQUEST');}}),[]);
assert.deepEqual(await readNhMorningIndexes(day,{url,token:'',fetchImpl:async()=>{throw Error('UNEXPECTED_REQUEST');}}),[]);
console.log('NH morning: centralized GAS, dated sources, three-series priority, skip duplicate Yahoo, spoof/stale fallback PASS');

 // Early-arm source capture uses the same authenticated reader and a single
 // cold-cache read, then avoids duplicate live delivery requests.
const prefetchEnv={GITHUB_REPOSITORY:'cyyoung111-dev/portfolio',GITHUB_REF:'refs/heads/main',
 GITHUB_RUN_ATTEMPT:'1',GITHUB_EVENT_NAME:'schedule',GITHUB_RUN_ID:'123456',
 GAS_WEB_APP_URL:url,GAS_ACCESS_TOKEN:'TEST-GAS-ACCESS'};
const earlyEvent={schedule:'20 22 * * 0-4',repository:{full_name:prefetchEnv.GITHUB_REPOSITORY}};
const earlyClock=t=>()=>new Date(day+'T'+t+'+09:00');
let savedIndexFile='',earlyRequests=0;
const early=await collectNhIndexPrefetch({now:earlyClock('07:31:00'),env:prefetchEnv,event:earlyEvent,
 reader:(date,options)=>readNhMorningIndexes(date,{...options,onDiagnostic:()=>{},
  fetchImpl:async(_url,{body})=>{
   earlyRequests++;assert.equal(body.get('fresh'),'0');return {ok:true,json:async()=>validPayload()};
  }}),
 mkdir:()=>{},writeFile:(path,contents,opts)=>{
  assert.equal(path,'.telegram-runtime/nh-index-prefetch.json');assert.equal(opts.flag,'wx');savedIndexFile=contents;
 }});
assert.equal(early.status,'INDEX_PREFETCH_VERIFIED');assert.equal(early.verified,3);assert.equal(earlyRequests,1);
const load=(contents=savedIndexFile,runId='123456',at='07:40:00')=>loadPrefetchedNhIndexes(day,{
 runId,now:earlyClock(at),readFile:()=>contents});
const retained=load();assert.equal(retained.length,3);
const reuse=await readNhMorningIndexes(day,{url,token:'TEST-GAS-ACCESS',initialRows:retained,
 fetchImpl:async()=>assert.fail('verified early capture must avoid delivery GAS call')});
assert.deepEqual(reuse,nh);
assert.deepEqual(load(savedIndexFile,'999999'),[]);
assert.deepEqual(load(savedIndexFile,'123456','07:39:59'),[]);
assert.deepEqual(load(savedIndexFile,'123456','08:10:00'),[]);
for(const mutate of [x=>x.date='2026-10-29',x=>x.receivedAt=day+'T07:39:01+09:00',
 x=>x.rows[0].source='YAHOO_FINANCE',x=>x.rows[0].changePercent+=1,x=>x.rows.push(x.rows[0])]){
 const body=JSON.parse(savedIndexFile);mutate(body);assert.deepEqual(load(JSON.stringify(body)),[]);
}
let lateCalls=0;
const late=await collectNhIndexPrefetch({now:earlyClock('07:37:00'),env:prefetchEnv,event:earlyEvent,
 reader:async()=>{lateCalls++;return nh;},mkdir:()=>{},writeFile:()=>assert.fail('late write')});
assert.equal(lateCalls,0);assert.notEqual(late.status,'INDEX_PREFETCH_VERIFIED');
const partialSeed=await readNhMorningIndexes(day,{url,token:'TEST-GAS-ACCESS',initialRows:retained.slice(0,2),
 onDiagnostic:()=>{},fetchImpl:async()=>{const e=Error('private transport');e.name='TimeoutError';throw e;}});
assert.deepEqual(partialSeed,nh.slice(0,2),'verified early partial survives delivery transport failure');
const transport=[];
await readNhMorningIndexes(day,{url,token:'TEST-GAS-ACCESS',prefetch:true,onDiagnostic:x=>transport.push(x),
 fetchImpl:async()=>{const e=Error('private error never logged');e.name='TimeoutError';throw e;}});
assert.equal(transport.length,1);assert.equal(transport[0].failurePhase,'FETCH_TIMEOUT');
assert.equal(transport[0].freshMode,'0');assert.ok(!JSON.stringify(transport).includes('private error'));
const parse=[];
await readNhMorningIndexes(day,{url,token:'TEST-GAS-ACCESS',prefetch:true,onDiagnostic:x=>parse.push(x),
 fetchImpl:async()=>({ok:true,json:async()=>{throw Error('private payload');}})});
assert.equal(parse[0].failurePhase,'JSON_PARSE_FAILED');
console.log('NH early-arm exact-session prefetch, no duplicate delivery read, partial retention and transport evidence PASS');

const {fetchDatedDaily}=await import('./telegram-morning-briefing.mjs');
const chartAt=d=>Date.parse(d+'T09:30:00-04:00')/1000;
const yahooChart=dates=>({chart:{result:[{meta:{symbol:'^GSPC',exchangeTimezoneName:'America/New_York'},
 timestamp:dates.map(chartAt),indicators:{quote:[{close:dates.map((_d,i)=>100+i)}]}}]}});
const dateArgs={now:new Date(day+'T07:40:00+09:00'),expectedSessionDate:'2026-10-29'};
const exact=await fetchDatedDaily('S&P 500','^GSPC',day,{...dateArgs,
 fetchImpl:async()=>({ok:true,json:async()=>yahooChart(['2026-10-28','2026-10-29'])})});
assert.equal(exact.date,'2026-10-29');assert.equal(exact.previousClose,100);
assert.equal(exact.value,101);
const stalePrior=await fetchDatedDaily('S&P 500','^GSPC',day,{...dateArgs,
 fetchImpl:async()=>({ok:true,json:async()=>yahooChart(['2026-10-27','2026-10-29'])})});
assert.equal(stalePrior.value,101);assert.equal(stalePrior.changePercent,null);
const missingDate=await fetchDatedDaily('S&P 500','^GSPC',day,{...dateArgs,
 fetchImpl:async()=>({ok:true,json:async()=>yahooChart(['2026-10-27','2026-10-28'])})});
assert.equal(missingDate,null);
console.log('Exact Yahoo fallback session and prior close PASS');
