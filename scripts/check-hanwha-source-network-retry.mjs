#!/usr/bin/env node
// Uses the actual public Hanwha C-RPe reader with fake HTTP; no GAS, Sheets or
// account access. Network retries must NOT weaken code/class/date validation.
import assert from 'node:assert/strict';
import {runPublicHanwhaSource} from './collect-hanwha-public-nav.mjs';
import {reconcileWooriNav} from './read-hanwha-woori-nav.mjs';

const clock=new Date('2026-11-09T12:00:00+09:00');
const valid={list:[
 {wkdate:'2026-11-06',price:'1,939.57'},
 {wkdate:'2026-11-07',price:'1,868.45'},
 {wkdate:'2026-11-08',price:'1,868.41'},
 {wkdate:'2026-11-09',price:'1,868.42'}
]};
const ok=()=>({ok:true,json:async()=>valid});
const checked=(url,options)=>{
 const u=new URL(url);
 assert.equal(u.hostname,'www.hanwhafund.co.kr');
 assert.equal(u.pathname,'/api/fund/dailyPrice');
 assert.equal(u.searchParams.get('fundCd'),'008942');
 assert.equal(u.searchParams.get('endDate'),'2026-11-09');
 assert.equal(options.method,'GET');
 assert.equal(options.headers.Accept,'application/json');
 assert.equal(options.headers.Referer,'https://www.hanwhafund.co.kr/ko/fund/search/008942');
 assert(options.signal);
};
let calls=0;
const normal=await runPublicHanwhaSource({now:clock,fetchImpl:async(u,o)=>{
 checked(u,o);calls++;return ok();
}});
assert.equal(calls,1);
assert.equal(normal.code,'F00001');
assert.equal(normal.classCode,'C-RPe');
assert.equal(normal.latestDate,'2026-11-08');
assert.equal(normal.rows.length,3);
assert.equal(normal.sameDayExcluded,1);
assert.equal(normal.writerInvoked,false);

calls=0;
const retry=await runPublicHanwhaSource({now:clock,fetchImpl:async(u,o)=>{
 checked(u,o);calls++;
 if(calls===1)throw Error('PRIVATE_HTTP_PROXY_DETAILS');
 return ok();
}});
assert.equal(calls,2);
assert.deepEqual(retry.rows,normal.rows);
assert.equal(retry.writerInvoked,false);
calls=0;
await assert.rejects(()=>runPublicHanwhaSource({now:clock,
 fetchImpl:async()=>{calls++;throw Error('PRIVATE_ACCOUNT_URL');}}),
 e=>e.message==='HANWHA_FUNETF_NETWORK_UNVERIFIED');
assert.equal(calls,5,'Two primary attempts, FunETF, then two independent reads');

calls=0;
await assert.rejects(()=>runPublicHanwhaSource({now:clock,
 fetchImpl:async()=>{calls++;const e=Error('PRIVATE');e.name='TimeoutError';throw e;}}),
 e=>e.message==='HANWHA_FUNETF_NETWORK_UNVERIFIED');
assert.equal(calls,5,'Unavailable paired sources preserve the original source status');
calls=0;
await assert.rejects(()=>runPublicHanwhaSource({now:clock,
 fetchImpl:async()=>{calls++;return {ok:false,status:403};}}),
 /HANWHA_SOURCE_HTTP_UNVERIFIED/);
assert.equal(calls,1,'HTTP 403 must not retry or masquerade as network');

for(const status of [502,503,504]){
 calls=0;
 const recovered=await runPublicHanwhaSource({now:clock,fetchImpl:async(u,o)=>{
  calls++;
  if(calls===1){checked(u,o);return {ok:false,status};}
  assert.equal(u.hostname,'www.funetf.co.kr');
  assert.equal(u.searchParams.get('fundCd'),'K55213C50702');
  return {ok:true,json:async()=>[
   {gijunYmd:'20261108',gijunGa:1868.41},{gijunYmd:'20261109',gijunGa:1868.42}
  ]};
 }});
 assert.equal(calls,2,'one primary outage and one exact-class secondary read');
 assert.equal(recovered.sourceUsed,'FUNETF_CRPE_SECONDARY');
 assert.equal(recovered.primaryTransport,'HANWHA_SOURCE_HTTP_'+status);
 assert.equal(recovered.writerInvoked,false);
 assert.deepEqual(recovered.rows,[{date:'2026-11-08',nav:1868.41}]);
}
for(const status of [401,404,429,500]){
 calls=0;
 await assert.rejects(()=>runPublicHanwhaSource({now:clock,fetchImpl:async()=>{
  calls++;
  return {ok:false,status};
 }}),/HANWHA_SOURCE_HTTP_UNVERIFIED/);
 assert.equal(calls,1);
}

calls=0;
await assert.rejects(()=>runPublicHanwhaSource({now:clock,
 fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({list:[
  {wkdate:'2026-11-08',price:'BAD'}
 ]})};}}),/HANWHA_SOURCE_SCHEMA/);
assert.equal(calls,1,'Malformed source must never retry as transient transport');
await assert.rejects(()=>runPublicHanwhaSource({now:clock,
 fetchImpl:async()=>({ok:true,json:async()=>({list:[
  {wkdate:'2026-11-09',price:'1,868.42'}
 ]})})}),/HANWHA_SOURCE_NO_PRIOR_DAY_ROWS/);

const alternative=[
 {tradeDate:'2026-11-05',basePrice:'1930.20'},
 {tradeDate:'2026-11-06',basePrice:'1939.57'},
 {tradeDate:'2026-11-08',basePrice:'1868.41'},
 {tradeDate:'2026-11-09',basePrice:'1868.42'}
];
const html='<input type="hidden" name="PRD_CD" value="P040010183">'
 +'<dt>한화LIFEPLUS적격TDF2045증권투자신탁(주식혼합-재간접형)C-RPe</dt>'
 +'<form id="lineChart">'+alternative.map(row=>
   '<input type="hidden" name="BAS_DT" value="'+row.tradeDate.replaceAll('-','')+'">'
   +'<input type="hidden" name="PFTRT" value="'+row.basePrice+'">').join('')+'</form>';
const naver={fundCode:'K55213C50702',prices:alternative};
const fallback=await runPublicHanwhaSource({now:clock,fetchImpl:async url=>{
 const host=new URL(url).hostname;
 if(host==='www.hanwhafund.co.kr')return {ok:false,status:503};
 if(host==='www.funetf.co.kr')return {ok:false,status:403};
 if(host==='svc.wooribank.com')return {ok:true,text:async()=>html};
 assert.equal(host,'stock.naver.com');
 return {ok:true,json:async()=>naver};
}});
assert.equal(fallback.sourceUsed,'WOORI_NAVER_CRPE');
assert.equal(fallback.lookupCode,'K55213C50702');
assert.deepEqual(fallback.rows,alternative.slice(0,3).map(r=>({date:r.tradeDate,nav:Number(r.basePrice)})));
assert.throws(()=>reconcileWooriNav(html,{...naver,fundCode:'K55213C50694'},'2026-11-09'),/SCHEMA_UNVERIFIED/);
assert.throws(()=>reconcileWooriNav(html.replace('C-RPe','C-RP'),naver,'2026-11-09'),/SCHEMA_UNVERIFIED/);
assert.throws(()=>reconcileWooriNav(html.replace('1930.20','1930.21'),naver,'2026-11-09'),/NAV_CONFLICT/);
assert.throws(()=>reconcileWooriNav(html,{...naver,prices:alternative.slice(1)},'2026-11-09'),/OVERLAP_UNVERIFIED/);
console.log(JSON.stringify({
 kind:'HANWHA_NAV_BOUNDED_TRANSPORT_RETRY',
 firstAttemptSuccessCalls:1,recoveredCalls:2,
 permanentNetworkFailureCalls:5,httpFailureCalls:1,
 exactFundCd:'008942',exactClass:'C-RPe',
 malformedDataFailClosed:true,todaysUnpublishedNavNotImported:true,
 financialWrites:0,gasDeployments:0,telegramSends:0
}));
