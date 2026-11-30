import assert from 'node:assert/strict';
import {readKofiaLiquidity,verifyKofiaLiquidity,formatKofiaLiquidity,verifyOfficialCredit}
 from './briefing-kofia-liquidity.mjs';
import {formatFullMorningBriefing} from './telegram-morning-report.mjs';
import {formatClose} from './telegram-close-workflow.mjs';

const date='2026-11-10',reported='20261106';
const dep={TMPV1:reported,TMPV2:'90334244',TMPV3:'32820000'};
const loan={TMPV1:reported,TMPV2:'28385643',TMPV3:'22000000',TMPV4:'6385643'};
const funds={ds1:[{...dep,TMPV1:'20261105',TMPV2:'88000000'},dep]};
const loans={ds1:[loan]};
const direct=verifyKofiaLiquidity(date,funds,loans);
assert.equal(direct.source,'KOFIA_FREESIS_PUBLIC');
assert.equal(direct.deposits.date,'2026-11-06');
assert.equal(direct.margin.date,'2026-11-06');
assert.equal(direct.margin.kospiMillion+direct.margin.kosdaqMillion,
 direct.margin.balanceMillion);
const text=formatKofiaLiquidity(direct);
assert.match(text,/예탁금 90\.33조\(11-06\)/);
assert.match(text,/신용융자 28\.39조\(11-06\)/);
assert.match(text,/금투협 FreeSIS/);
assert.ok(text.length<=140);
assert.equal(verifyKofiaLiquidity(date,{ds1:[dep,dep]},loans).deposits,null,
 'duplicate latest settlement row must be rejected');
assert.equal(verifyKofiaLiquidity(date,funds,{ds1:[{...loan,TMPV4:'6000000'}]}).margin,null,
 'credit component totals must reconcile');
assert.equal(verifyKofiaLiquidity(date,{ds1:[{...dep,TMPV1:'20261112'}]},null),null,
 'future publication date must not appear as past verified');
assert.equal(verifyKofiaLiquidity(date,{ds1:[{...dep,TMPV1:'20261020'}]},null),null,
 'old settlement record must not look fresh');
assert.equal(formatKofiaLiquidity({...direct,asOfKst:'2026-11-01'}),'',
 'future-dated financial observations must be rejected at rendering');
const calls=[];
const mock=async(url,options)=>{
 assert.equal(url,'https://freesis.kofia.or.kr/meta/getMetaDataList.do');
 assert.equal(options.method,'POST');
 assert.equal(options.redirect,'error');
 const req=JSON.parse(options.body).dmSearch;
 assert.equal(req.tmpV1,'RD');
 assert.equal(req.tmpV40,'1000000');
 assert.equal(req.tmpV46,'20261110');
 assert.ok(!JSON.stringify(options).includes('SECRET'));
 calls.push(req.OBJ_NM);
 return {ok:true,headers:{get:()=>null},json:async()=>req.OBJ_NM.includes('0060')?funds:loans};
};
const retrieved=await readKofiaLiquidity(date,{fetchImpl:mock});
assert.deepEqual(retrieved,direct);
assert.deepEqual(calls.sort(),['STATSCU0100000060BO','STATSCU0100000070BO']);
const failed=await readKofiaLiquidity(date,{fetchImpl:async()=>{throw Error('BLOCKED');}});
assert.equal(failed,null,'provider block must not become a fabricated number');
const output=formatFullMorningBriefing(date,null,[],{
 now:new Date('2026-11-10T07:40:00+09:00'),
 supplements:{liquidity:formatKofiaLiquidity(retrieved)}
});
assert.match(output,/시장자금.*예탁금 90\.33조.*신용융자 28\.39조/);
assert.match(output,/■ QC: 기준 거래일과 일치한 일봉 0\/21/);
assert.doesNotMatch(output,/고객예탁금·신용잔고: 최신 확정치 미연결|FedWatch·Finviz|외국인\/기관 수급: 미확보/);
const empty=formatFullMorningBriefing(date,null,[]);
assert.doesNotMatch(empty,/■ 7\. 시장자금|FedWatch|Finviz|신용잔고: 최신 확정치 미연결/);
const close=formatClose(date,[],[],[],[],[],[],[],
 new Date('2026-11-10T17:00:00+09:00'),[],[],null,null,[],retrieved);
assert.match(close,/시장자금.*예탁금 90\.33조.*신용융자 28\.39조/);
const closeEmpty=formatClose(date,[]);
assert.doesNotMatch(closeEmpty,/시장자금:|금투협 FreeSIS/);
assert.ok(close.length<=4000);
console.log('KOFIA_LIQUIDITY_BRIEFING_PASS sourceUnits=KRW_millions, exactDate, duplicate, components, zeroWrites, optionalOutput, morningAndClose');

const series=[{bizdate:'20261126',customerDeposit:'851021',customerDepositDiff:'15914',creditLoan:'246530'},
 {bizdate:'20261125',customerDeposit:'835107'}];
const fallback=(content,day='2026-11-30')=>readKofiaLiquidity(day,{fetchImpl:async url=>
 url.startsWith('https://stock.naver.com/')?{ok:true,json:async()=>({content})}:{ok:false}});
const alternative=await fallback(series);
assert.equal(alternative.margin,null);
assert.match(formatKofiaLiquidity(alternative),/예탁금 85\.10조\(11-26\).*네이버증권/);
assert.equal(await fallback([series[0],series[0]]),null);
assert.equal(await fallback([{...series[0],customerDepositDiff:'0'},series[1]]),null);
assert.equal(await fallback(series,'2026-11-25'),null);
assert.equal(await fallback(series,'2026-12-10'),null);

const creditRow={basDt:'20261126',crdTrFingWhl:'24653000000000',
 crdTrFingScrs:'18000000000000',crdTrFingKosdaq:'6653000000000'};
const official=(item=[creditRow],body={})=>({response:{header:{resultCode:'00'},
 body:{pageNo:1,totalCount:Array.isArray(item)?item.length:1,items:{item},...body}}});
const exact=verifyOfficialCredit('2026-11-30',official());
assert.equal(exact.balanceMillion,24653000);
assert.equal(exact.kospiMillion+exact.kosdaqMillion,exact.balanceMillion);
assert.deepEqual(verifyOfficialCredit('2026-11-30',official(creditRow)),exact);
for(const rows of [[creditRow,creditRow],[{...creditRow,basDt:'20261201'}],
 [{...creditRow,basDt:'20261101'}],[{...creditRow,crdTrFingWhl:'999'}],
 [{...creditRow,crdTrFingKosdaq:'invalid'}]]){
 assert.equal(verifyOfficialCredit('2026-11-30',official(rows)),null);
}
assert.equal(verifyOfficialCredit('2026-11-30',official([creditRow],{totalCount:2})),null);
assert.equal(verifyOfficialCredit('2026-11-30',{response:{header:{resultCode:'20'}}}),null);
let officialCalls=0;
const officialFetch=async(url,opts)=>{
 const u=new URL(url);
 if(u.hostname==='apis.data.go.kr'){
  officialCalls++;
  assert.equal(u.pathname,'/1160100/service/GetKofiaStatisticsInfoService/getGrantingOfCreditBalanceInfo');
  assert.equal(u.searchParams.get('serviceKey'),'TEST+KEY=');
  assert.equal(u.searchParams.get('beginBasDt'),'20261120');
  assert.equal(u.searchParams.get('endBasDt'),'20261201');
  assert.equal(u.searchParams.get('pageNo'),'1');
  assert.equal(opts.redirect,'error');
  return {ok:true,json:async()=>official()};
 }
 if(u.hostname==='stock.naver.com')return {ok:true,json:async()=>({content:series})};
 return {ok:false};
};
const both=await readKofiaLiquidity('2026-11-30',{fetchImpl:officialFetch,officialKey:'TEST%2BKEY%3D'});
assert.equal(both.source,'NAVER_KOFIA_OFFICIAL');
assert.equal(both.margin.balanceMillion,24653000);
assert.match(formatKofiaLiquidity(both),/예탁금 85\.10조.*신용융자 24\.65조.*신용 금융위 API/);
assert.equal(officialCalls,1);
assert.equal((await readKofiaLiquidity('2026-11-30',{fetchImpl:officialFetch,officialKey:''})).margin,null);
assert.equal(officialCalls,1);
const primaryOnly=await readKofiaLiquidity(date,{fetchImpl:mock,officialKey:'TEST'});
assert.equal(primaryOnly.source,'KOFIA_FREESIS_PUBLIC');
assert.equal(officialCalls,1);
const badOfficial=await readKofiaLiquidity('2026-11-30',{officialKey:'TEST',fetchImpl:async url=>
 url.startsWith('https://stock.naver.com/')?{ok:true,json:async()=>({content:series})}:{ok:false}});
assert.equal(badOfficial.margin,null);
console.log('KOFIA_OFFICIAL_CREDIT_PASS exactDate, wonUnit, componentSum, duplicate, pagination, optIn, fallback, credentialScope');
