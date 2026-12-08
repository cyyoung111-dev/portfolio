import assert from 'node:assert/strict';
import source from '../src/web/domain/market/domestic_index_eod.js';
import {loadMorningDomesticDailyIndexes,runTelegramMorning} from './telegram-morning-briefing.mjs';
import {mergeMorningSourceRows} from './telegram-morning-master.mjs';
const day='2026-10-30';
const csv='\uFEFFDate,Close,UpDown,Comp\n2026-10-28,6012.44,1,374.1\n2026-10-29,5937.66,2,-74.78\n2026-10-30,5668.26,2,-269.4\n';
assert.deepEqual(source.parseYearCsv(csv,2026).map(x=>x.date),
 ['2026-10-28','2026-10-29','2026-10-30']);
assert.equal(source.approvedRows(source.parseYearCsv(csv,2026),'2026-10-30T04:19:16Z',day).length,2,
 '13:19 KST update is intraday; current date must be rejected');
assert.equal(source.approvedRows(source.parseYearCsv(csv,2026),'2026-10-30T10:58:41Z',day).length,3);
assert.equal(source.approvedRows(source.parseYearCsv(csv,2026),'2026-10-30T06:39:59Z',day).length,2);
assert.equal(source.approvedRows(source.parseYearCsv(csv,2026),'2026-10-30T06:40:00Z',day).length,3);
assert.equal(source.approvedRows(source.parseYearCsv(csv,2026),'no-time',day).length,0);
for(const invalid of [
 csv+'2026-10-29,5888,1,20\n',csv.replace('5668.26','0'),
 csv.replace('2026-10-30','2026-02-30'),
 csv.replace('Date,Close','Day,Close')])
 assert.throws(()=>source.parseYearCsv(invalid,2026),/INDEX_CSV/);
const now=()=>new Date('2026-10-30T16:30:00+09:00');
const nowLate=()=>new Date('2026-10-30T20:10:00+09:00');
function stub(stamp,{broken=false}={}){
 const seen=[];
 const fetchImpl=async url=>{
  seen.push(url);
  if(url.includes('raw.githubusercontent.com'))return {
   ok:true,text:async()=>broken?'bad,fields\n':csv
  };
  if(url.startsWith('https://api.github.com/repos/FinanceData/fdr_krx_data_cache/commits'))
   return {ok:true,json:async()=>[{sha:'a'.repeat(40),commit:{committer:{date:stamp}}}]};
  throw Error('unapproved source');
 };
 return {seen,fetchImpl};
}
{
 const mock=stub('2026-10-30T04:19:16Z');
 const out=await source.loadSeries(['KOSPI'],'2026-10-28',day,{fetchImpl:mock.fetchImpl,now});
 assert.deepEqual(out.seriesMap.KOSPI.map(x=>x.date),['2026-10-28','2026-10-29']);
 assert.ok(out.seriesMap.KOSPI.every(x=>x.source==='FDR_KRX_CACHE'
   && x.role==='NON_NH_DAILY_INDEX'&&x.priceType==='PUBLISHED_EOD_REFERENCE'));
 assert.equal(mock.seen.length,2,'one pinned raw public CSV and one public provenance check');
 assert.ok(mock.seen[0].startsWith('https://api.github.com/'));
 assert.ok(mock.seen[1].includes('/'+'a'.repeat(40)+'/data/index/'),'CSV must be read at verified commit');
 assert.equal(mock.seen.filter(u=>u.includes('/oauth')||u.includes('nhplug')).length,0);
}
{
 const mock=stub('2026-10-30T10:58:41Z');
 const out=await source.loadSeries(['KOSPI'],'2026-10-28',day,{fetchImpl:mock.fetchImpl,now:nowLate});
 assert.deepEqual(out.seriesMap.KOSPI.map(x=>x.value),[6012.44,5937.66,5668.26]);
 assert.deepEqual((await source.loadSeries(['KOSPI'],'2026-10-28',day,
   {fetchImpl:mock.fetchImpl,now})).seriesMap.KOSPI,[],
   'a future metadata timestamp must never be approved at 16:30');
}
{
 const mock=stub('2026-10-30T10:58:41Z',{broken:true});
 const out=await source.loadSeries(['KOSPI200'],'2026-10-28',day,{fetchImpl:mock.fetchImpl,now});
 assert.deepEqual(out.seriesMap.KOSPI200,[]);
 assert.ok(out.errors.KOSPI200);
}
await assert.rejects(source.loadSeries(['KOSPI'],'2026-02-30',day,{now}),/INDEX_RANGE_INVALID/);
await assert.rejects(source.loadSeries(['KOSPI'],'2026-10-31','2026-10-31',{now}),/INDEX_RANGE_INVALID|INDEX_RANGE_TOO_WIDE/);
const monday='2026-11-02';
const mondayMorning=()=>new Date('2026-11-02T07:45:00+09:00');
const indexCalls=[];
const mondayFetch=async url=>{
 indexCalls.push(url);
 if(url.includes('raw.githubusercontent.com'))return {ok:true,text:async()=>csv};
 if(url.includes('api.github.com/repos/FinanceData/fdr_krx_data_cache/commits'))
  return {ok:true,json:async()=>[{sha:'b'.repeat(40),commit:{committer:{date:'2026-10-30T10:58:41Z'}}}]};
 return {ok:false,status:503};
};
const priorIndexes=await loadMorningDomesticDailyIndexes(monday,{fetchImpl:mondayFetch,now:mondayMorning});
assert.equal(priorIndexes.length,3);
assert.deepEqual(priorIndexes.map(x=>x.date),['2026-10-30','2026-10-30','2026-10-30']);
assert.ok(priorIndexes.every(x=>x.source==='FDR_KRX_CACHE'&&x.role==='NON_NH_DAILY_INDEX'));
const merged=mergeMorningSourceRows([
 {label:'KOSPI',symbol:'^KS11',date:'2026-10-30',value:9999,source:'Yahoo Finance 일봉'}
],[],[],priorIndexes);
assert.equal(merged.find(x=>x.symbol==='^KS11').value,5668.26);
assert.deepEqual(mergeMorningSourceRows([],[],[],[priorIndexes[0],priorIndexes[0]]),[]);
let delivered='',yahooIndexRequested=false;
const morning=await runTelegramMorning({event:'schedule',now:mondayMorning,attempt:1,
 token:'dummy',chatId:'dummy',referenceFetch:async()=>null,
 send:async(_token,_chat,body)=>{delivered=body;},
 fetchImpl:async(url,options)=>{
  if(String(url).includes('finance.yahoo.com/v8/finance/chart/')){
   const name=decodeURIComponent(new URL(url).pathname.split('/').at(-1));
   if(['^KS11','^KQ11','^KS200'].includes(name))yahooIndexRequested=true;
  }
  return mondayFetch(url,options);
 }});
assert.equal(morning.status,'SENT_SOURCE_MISSING');
assert.equal(yahooIndexRequested,false,'NH-missing domestic indexes must not query Yahoo');
assert.match(delivered,/KOSPI: 5,668.26.*FDR 참고/);
assert.match(delivered,/KOSDAQ: 5,668.26.*FDR 참고/);
assert.match(delivered,/KOSPI200: 5,668.26.*FDR 참고/);
console.log('Domestic index EOD: date, post-close provenance, intraday exclusion, source labels PASS');

// December 8 07:40 KST: the verified public revision was available before
// send. All prices and tokens below are synthetic. No network path is real.
const incident='2026-12-08';
const cutoff=()=>new Date(incident+'T07:40:00+09:00');
const revision='a'.repeat(40);
const fixtureToken='synthetic-do-not-log';
const published='2026-12-07T19:06:52Z';
const expected='2026-12-07',prior='2026-12-04';
const fixtureCsv=`Date,Close
${prior},1000
${expected},1250
`;
const api='/repos/FinanceData/fdr_krx_data_cache';
let cases=0;
const meta=(date=published,sha=revision)=>({ok:true,json:async()=>[{sha,commit:{committer:{date}}}]});
const data=(payload=fixtureCsv)=>({ok:true,text:async()=>payload});
function fixture(handler){
 const calls=[],events=[];
 return {calls,events,onDiagnostic:x=>events.push(x),
  fetchImpl:async(url,options)=>{
   const u=new URL(url);
   const phase=u.hostname==='raw.githubusercontent.com'?'RAW'
    :u.hostname!=='api.github.com'?'OTHER'
    :u.pathname===api+'/commits'?'META':u.pathname.startsWith(api+'/contents/')?'CONTENTS':'OTHER';
   const entry={u,phase,headers:options.headers,redirect:options.redirect,signal:options.signal};
   calls.push(entry);
   return handler(entry);
  }};
}
const statuses=f=>f.events.find(x=>x.kind==='MORNING_DOMESTIC_INDEX_REASONS')?.results.map(x=>x.status);
async function runFixture(f,token=fixtureToken){
 return loadMorningDomesticDailyIndexes(incident,{fetchImpl:f.fetchImpl,now:cutoff,githubToken:token,onDiagnostic:f.onDiagnostic});
}
{
 const good=fixture(({phase,u,headers,redirect})=>{
  assert.equal(redirect,'error');
  assert.equal(headers.authorization,undefined);
  if(phase==='META'){
   assert.equal(u.searchParams.get('until'),'2026-12-07T22:40:00.000Z');
   assert.equal(u.searchParams.get('per_page'),'1');
   return meta();
  }
  assert.equal(phase,'RAW');assert.match(u.pathname,new RegExp('/'+revision+'/data/index/'));
  return data();
 });
 const rows=await runFixture(good);
 assert.deepEqual(rows.map(r=>[r.date,r.changePercent]),[[expected,25],[expected,25],[expected,25]]);
 assert.deepEqual(statuses(good),Array(3).fill('VERIFIED'));
 assert.equal(good.calls.length,6);
 const printed=JSON.stringify(good.events);
 assert.doesNotMatch(printed,/1250|1000|fixture|authorization|https?|headers|previousClose|value/);
 cases++;
}
{
 const retry=fixture(({phase,headers,redirect,u})=>{
  assert.equal(redirect,'error');
  if(phase==='META'){
   if(!headers.authorization)return {ok:false,status:403};
   assert.equal(headers.authorization,'Bearer '+fixtureToken);return meta();
  }
  assert.equal(phase,'RAW');
  assert.equal(headers.authorization,undefined);
  assert.ok(u.pathname.includes('/'+revision+'/'));
  return data();
 });
 assert.equal((await runFixture(retry)).length,3);
 assert.deepEqual(statuses(retry),Array(3).fill('VERIFIED'));
 assert.ok(retry.events[0].results.every(x=>x.metadataRetry===true&&x.csvFallback===false));
 assert.equal(retry.calls.length,9);
 cases++;
}
{
 const fall=fixture(({phase,headers,u})=>{
  if(phase==='META')return meta();
  if(phase==='RAW'){assert.equal(headers.authorization,undefined);return {ok:false,status:503};}
  assert.equal(phase,'CONTENTS');assert.equal(u.searchParams.get('ref'),revision);
  assert.equal(headers.authorization,'Bearer '+fixtureToken);assert.equal(headers.accept,'application/vnd.github.raw+json');
  return data();
 });
 assert.equal((await runFixture(fall)).length,3);
 assert.equal(fall.calls.length,9);
 assert.ok(fall.events[0].results.every(x=>x.metadataRetry===false&&x.csvFallback===true));
 cases++;
}
for(const [name,stub,out,count] of [
 ['both provenance attempts limited',()=>({ok:false,status:429}),'METADATA_DENIED_OR_LIMITED',6],
 ['metadata transport',()=>{throw Error(fixtureToken);},'METADATA_TRANSPORT_ERROR',6],
 ['malformed metadata',()=>({ok:true,json:async()=>{throw Error(fixtureToken);}}),'METADATA_BODY_INVALID',3],
 ['unknown metadata revision',()=>meta(published,'master'),'PROVENANCE_INVALID',3],
 ['future publication',()=>meta('2026-12-07T22:40:01Z'),'PROVENANCE_INVALID',3],
 ['invalid publication date',()=>meta('2026-02-30T12:00:00Z'),'PROVENANCE_INVALID',3],
 ['raw missing and contents unavailable',({phase})=>phase==='META'?meta():{ok:false,status:404},'CSV_HTTP_UNAVAILABLE',9],
 ['CSV broken schema',({phase})=>phase==='META'?meta():data('wrong,values\nold,1'),'CSV_INVALID',6],
 ['old price only',({phase})=>phase==='META'?meta():data(`Date,Close\n${prior},1000\n2026-12-03,999\n`),'EXPECTED_CLOSE_MISSING',6],
 ['prior absent',({phase})=>phase==='META'?meta():data(`Date,Close\n${expected},1250\n2026-12-03,999\n`),'PRIOR_CLOSE_MISSING',6],
 ['both dates absent',({phase})=>phase==='META'?meta():data('Date,Close\n2026-12-03,999\n'),'BOTH_CLOSES_MISSING',6],
 ['current intraday timestamp',({phase})=>phase==='META'?meta('2026-12-07T06:39:59Z'):data(),'EXPECTED_CLOSE_UNVERIFIED',6],
 ['body parse error',({phase})=>phase==='META'?meta():({ok:true,text:async()=>{throw Error(fixtureToken);}}),'CSV_BODY_INVALID',6]
]){
 const f=fixture(stub);
 assert.deepEqual(await runFixture(f),[],name);
 assert.deepEqual(statuses(f),Array(3).fill(out),name);
 assert.equal(f.calls.length,count,name);
 assert.doesNotMatch(JSON.stringify(f.events),new RegExp(fixtureToken));
 cases++;
}
{
 const noToken=fixture(()=>({ok:false,status:403}));
 assert.deepEqual(await runFixture(noToken,null),[]);
 assert.equal(noToken.calls.length,3);
 assert.deepEqual(statuses(noToken),Array(3).fill('METADATA_DENIED_OR_LIMITED'));
 cases++;
}
{
 // Even on a year boundary both exact days are pinned to immutable
 // provenance. Mutable master from a previous year is never read.
 const cross=fixture(({phase,u})=>{
  if(phase==='META')return meta(u.searchParams.get('path').endsWith('2026.csv')
    ?'2026-12-30T07:00:00Z':'2027-01-04T07:00:00Z');
  assert.equal(phase,'RAW');assert.ok(u.pathname.includes('/'+revision+'/'));
  return data(u.pathname.endsWith('2026.csv')?'Date,Close\n2026-12-30,1000\n':'Date,Close\n2027-01-04,1250\n');
 });
 const rows=await loadMorningDomesticDailyIndexes('2027-01-05',{fetchImpl:cross.fetchImpl,
  now:()=>new Date('2027-01-05T07:40:00+09:00'),onDiagnostic:cross.onDiagnostic});
 assert.equal(rows.length,3);
 assert.equal(cross.calls.length,12);
 assert.ok(cross.events[0].results.every(x=>x.expected==='2027-01-04'&&x.prior==='2026-12-30'));
 cases++;
}
{
 // Production run's actual caller and formatter. Transport mocked for every host,
 // no browser/Google/Telegram/external requests can be made.
 const report=fixture(({phase,headers})=>{
  if(phase==='META')return headers.authorization?meta():{ok:false,status:403};
  if(phase==='RAW')return data();
  return {ok:false,status:503};
 });
 const sent=[];
 await runTelegramMorning({event:'schedule',now:cutoff,attempt:1,domesticIndexGithubToken:fixtureToken,
  referenceFetch:async()=>null,send:async(_token,_chat,body)=>sent.push(body),
  fetchImpl:report.fetchImpl,onSourceDiagnostic:report.onDiagnostic});
 assert.equal(sent.length,1);
 for(const id of ['KOSPI','KOSDAQ','KOSPI200'])assert.match(sent[0],
  new RegExp(id+': 1,250 .*2026-12-07 · FDR 참고'));
 assert.deepEqual(statuses(report),Array(3).fill('VERIFIED'));
 assert.ok(!report.calls.some(x=>x.u.hostname.includes('finance.yahoo.com')&&
  ['^KS11','^KQ11','^KS200'].some(sym=>decodeURIComponent(x.u.pathname).endsWith(sym))));
 assert.doesNotMatch(JSON.stringify(report.events),new RegExp(fixtureToken));
 cases++;
}
{
 // HTML/JSON redirect is a hard error, never passed to raw after HTTP success
 // with an untrusted origin and never issued with a redirect-following client.
 const f=fixture(({redirect})=>{assert.equal(redirect,'error');return {ok:false,status:302};});
 assert.deepEqual(await runFixture(f),[]);
 assert.equal(f.calls.length,3);
 assert.deepEqual(statuses(f),Array(3).fill('METADATA_HTTP_UNAVAILABLE'));
 cases++;
}
{
 // Body parsing is subject to the same per-attempt deadline as connection.
 // Abort the unresolved raw body and fetch the same pinned SHA via Contents.
 const expired=[];
 const f=fixture(({phase,signal,u})=>{
  if(phase==='META')return meta();
  if(phase==='RAW'){
   signal.addEventListener('abort',()=>expired.push(u.pathname),{once:true});
   return {ok:true,text:()=>new Promise(()=>{})};
  }
  assert.equal(u.searchParams.get('ref'),revision);
  return data();
 });
 assert.equal((await runFixture(f)).length,3);
 assert.equal(expired.length,3);
 assert.equal(f.calls.length,9);
 assert.ok(f.events[0].results.every(x=>x.csvFallback===true));
 cases++;
}
console.log('Morning domestic EOD recovery: '+cases+' isolated cases PASS');
