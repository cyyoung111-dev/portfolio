import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {isolateGasBusinessLogic} from './gas-business-fixture.mjs';
import {composeDomesticDividendSystemReview} from './compose-domestic-dividend-system-review.mjs';
import {auditDomesticDividendHistory} from './audit-domestic-dividend-history-review.mjs';
const {gas,web,scheduled}=composeDomesticDividendSystemReview();
const ctx=vm.createContext({Logger:{log(){throw Error('no raw provider logs');}}});
vm.runInContext(isolateGasBusinessLogic(gas),ctx);
const checkNoWrite=()=>{throw Error('operating data mutation forbidden in test');};
ctx.getss=checkNoWrite;
ctx.jsonOk=x=>({status:'ok',...x});ctx.jsonError=message=>({status:'error',message});
ctx._getPublicDataApiKey=()=> 'ONLY_MOCK';
ctx._isAuthorizedRequest=()=>true;
const date='20261203', corp='1101110000000', other='1101110000001';
const common={srtnCd:'A034730',isinCd:'KR7034730002',crno:corp,basDt:date,itmsNm:'SK',scrsItmsKcdNm:'보통주'};
const pref={...common,srtnCd:'A03473K',isinCd:'KR703473K016',scrsItmsKcdNm:'우선주'};
const abc={...common,srtnCd:'A0012A0',isinCd:'KR70012A0010',crno:other,itmsNm:'OTHER'};
const normal={...abc,srtnCd:'A005930',isinCd:'KR7005930003',crno:'1101110000002',itmsNm:'DIFFERENT'};
const stocks=[common,pref,abc,normal];
const ev=(r,amount)=>({...r,stckGenrDvdnAmt:String(amount),dvdnBasDt:'20260401',cashDvdnPayDt:'20260424'});
const envelope=(rows,n=rows.length)=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({response:{header:{resultCode:'00'},body:{totalCount:n,items:{item:rows}}}})});
function run({bad='',raw=[ev(common,6500),ev(pref,6550)],codes='034730,03473K,0012A0,005930'}={}){
 const trace=[];
 ctx.UrlFetchApp={fetchAll(list){return list.map(({url})=>{
  const u=new URL(url),p=u.searchParams;trace.push([u.pathname,[...p.keys()].filter(x=>x!=='serviceKey'),p.get('crno')]);
  assert.equal(u.hostname,'apis.data.go.kr');assert.equal(p.has('stckIssuCmpyNm'),false);
  if(u.pathname.includes('getItemInfo')){
   if(!p.has('basDt'))return envelope(stocks.filter(x=>x.srtnCd==='A'+p.get('likeSrtnCd')),99);
   assert.equal(p.get('basDt'),date);
   let found=stocks.filter(x=>x.isinCd===p.get('isinCd'));
   if(bad==='listed'&&p.get('isinCd')===common.isinCd)found=[common,pref];
   return envelope(found);
  }
  const cr=p.get('crno');
  if(cr===other)return envelope([ev(abc,123)]);
  if(cr===normal.crno)return envelope([ev(normal,456)]);
  assert.equal(cr,corp);
  if(bad==='partial')return Number(p.get('pageNo'))===1?envelope(raw,raw.length+1):envelope([],raw.length+1);
  return envelope(raw);
 });}};
 const ref=ctx.doPost({postData:{contents:'action=dividendPublicExact&codes='+encodeURIComponent(codes)}});
 return {r:JSON.parse(JSON.stringify(ref)),trace};
}
const {r,trace}=run();
assert.equal(r.identityContract,'KRX_EXACT_V1');
assert.deepEqual(Object.values(r.dividends).map(x=>x.events[0].amount).sort((a,b)=>a-b),[123,456,6500,6550]);
assert.equal(trace.filter(x=>x[2]===corp).length,1);
assert.ok(!JSON.stringify(r).includes('ONLY_MOCK'));
for(const [bad,raw,status] of [
 ['listed',undefined,'LISTING_UNVERIFIED'],
 ['partial',undefined,'DIVIDEND_SOURCE_UNVERIFIED'],
 ['', [ev(pref,6550)],'TARGET_NOT_PRESENT'],
 ['', [{...ev(common,6500),stckGenrDvdnAmt:''}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [{...ev(common,6500),isinCd:''}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [ev(common,6500),ev(common,6550)],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [{...ev(common,6500),srtnCd:'03473K'}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [{...ev(common,6500),crno:other}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [{...ev(common,6500),scrsItmsKcdNm:'우선주'}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [{...ev(common,6500),dvdnBasDt:'20260230'}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
 ['', [{...ev(common,6500),cashDvdnPayDt:'20260301'}],'ROW_IDENTITY_OR_DATA_UNVERIFIED'],
]) {
 const t=run({bad,raw,codes:'034730'});
 assert.equal(t.r.qualified['034730'].status,status,bad);
 assert.equal(t.r.dividends['034730'],undefined,bad);
}
const old={source:'PUBLIC_DATA',perShare:6550,events:[{date:'2026-04-01',payDate:'2026-04-24',amount:6550}]};
const manual={source:'MANUAL',perShare:1};
const etf={source:'SEIBRO',perShare:2};
const saved={'034730':old,'03473K':manual,'005930':etf,'USD:NVDA':manual};
const merged=JSON.parse(JSON.stringify(ctx._preserveSeibroDivData(saved,{'034730':{source:'PUBLIC_DATA',perShare:999},
 '03473K':r.dividends['03473K'],'0012A0':r.dividends['0012A0'],'005930':r.dividends['005930'],
 '123456':{source:'GOOGLEFINANCE',perShare:41}})));
assert.deepEqual(merged['034730'],old);
assert.deepEqual(merged['03473K'],manual);assert.deepEqual(merged['005930'],etf);assert.deepEqual(merged['USD:NVDA'],manual);
assert.equal(merged['0012A0'].perShare,123);assert.ok(!Object.hasOwn(merged,'123456'));
const audit=auditDomesticDividendHistory({catalog:[{code:'034730'},{code:'03473K'},{code:'0012A0'},{code:'005930',assetType:'ETF'},{code:'NVDA',market:'NASDAQ',currency:'USD'}],
 stored:saved,qualified:r.qualified,candidates:r.dividends});
assert.equal(audit.originalDataWritten,false);
assert.ok(audit.rows.some(x=>x.code==='034730'&&x.status==='CORRECTION_CANDIDATE'&&x.before.amount===6550&&x.after.amount===6500));
assert.ok(audit.rows.some(x=>x.code==='03473K'&&x.status==='PROTECTED'));
assert.ok(audit.rows.some(x=>x.code==='0012A0'&&x.status==='MISSING_STORED_EVENT'));
assert.ok(!audit.rows.some(x=>['005930','NVDA'].includes(x.code)));
assert.equal(saved['034730'].perShare,6550);
const ui=vm.createContext({Date});
vm.runInContext(web,ui);
let action,params;
ui.requestGsheetActionJson=async(a,p)=>{action=a;params=p;return r;};
ui.EDITABLE_PRICES=[{code:'03473K',name:'P',market:'KOSPI'},{code:'0012A0',name:'L',market:'KOSPI'},{code:'0012A1',name:'ETF',assetType:'ETF'},{code:'0012A2',name:'US',market:'NASDAQ',currency:'USD'}];
ui.rawHoldings=ui.EDITABLE_PRICES.map(x=>({name:x.name}));
ui.DIVDATA={};ui.getDivKey=x=>x;
assert.deepEqual(Array.from(ui._getLegacyDividendFetchItems(),x=>x.code),['03473K','0012A0']);
let result=await ui._fetchDividendSource('dividendPublicExact',[{code:'03473K'},{code:'0012A0'}]);
assert.equal(action,'dividendPublicExact');assert.deepEqual(JSON.parse(JSON.stringify(params)),{codes:'03473K,0012A0'});
assert.deepEqual(Object.keys(result.dividends),['03473K','0012A0']);
assert.equal(ui._normalizeDividendResponse(result.dividends['03473K'],{}).events[0].securityCode,'03473K');
ui.requestGsheetActionJson=async()=>({...r,identityContract:undefined});
result=await ui._fetchDividendSource('dividendPublicExact',[{code:'03473K'}]);
assert.equal(Object.keys(result.dividends).length,0);
const temp=new URL('./.scheduled-domestic-dividend-test.mjs',import.meta.url);fs.writeFileSync(temp,scheduled);
try {
 const {runDividendRefresh}=await import(temp);
 const actions=[];
 let patch;
 const output=await runDividendRefresh({url:'https://script.google.com/macros/s/TEST/exec',token:'MOCK_WRITER',fetchImpl:async(_u,o)=>{
   const p=new URLSearchParams(o.body),a=p.get('action');actions.push(a);
   let body;
   if(p.get('accessToken')==='DIVIDEND_BAD_AUTH_PROBE')body={status:'error'};
   else if(a==='getAutomationStatus')body={status:'ok',gasVersion:'9.319'};
   else if(a==='getCodeListReadOnly')body={status:'ok',readOnly:true,gasVersion:'9.319',publicDataApiKeyConfigured:true,
     codes:[{code:'034730'},{code:'03473K'},{code:'0012A0'},{code:'0012A0'},{code:'NVDA',market:'NASDAQ',currency:'USD'},{code:'005930',assetType:'ETF'}]};
   else if(a==='refreshEtfDividends')body={status:'ok',skipped:true,reason:'NO_TARGETS',targetCodes:[],targetCount:0};
   else if(a==='getDividendSettings')body={status:'ok',divData:{...saved,...patch}};
   else if(a==='dividendPublicExact'){assert.equal(p.get('codes'),'034730,03473K,0012A0');body=r;}
   else if(a==='saveDividendSettings'){patch=JSON.parse(p.get('data'));body={status:'ok',saved:true};}
   else throw Error('Unexpected mocked action '+a);
   return {ok:true,json:()=>body};
 }});
 assert.equal(output.stockUpdated,1);assert.deepEqual(Object.keys(patch),['0012A0']);
 assert.equal(actions.filter(x=>x==='saveDividendSettings').length,1);
} finally {fs.rmSync(temp,{force:true});}
console.log('PASS: exact-code GAS read, domestic UI, scheduler, protected writes, stored-history dry run; no network or real writes');
