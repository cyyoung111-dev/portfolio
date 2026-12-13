import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHmac} from 'node:crypto';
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
const signKey='synthetic_signing_key_only_AAAAAAAAAAAAAAAAAAAAAA';
let currentKey=signKey, clock=1760000000000;
ctx.Date=class extends Date{static now(){return clock;}};
ctx.PropertiesService={getScriptProperties:()=>({getProperty:k=>k==='domestic_dividend_proof_key_v1'?currentKey:null})};
ctx.Utilities={Charset:{UTF_8:'UTF_8'},computeHmacSha256Signature:(body,key)=>Array.from(createHmac('sha256',key).update(body).digest(),n=>n>127?n-256:n)};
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
assert.equal(merged['0012A0'].perShare,123);assert.equal(merged['0012A0'].identityReceipt,undefined);assert.ok(!Object.hasOwn(merged,'123456'));
let actualWrites=0,backupWrites=0, persisted={DIVDATA:structuredClone(saved)};
ctx.LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
ctx._readSettingsMap=()=>structuredClone(persisted);
ctx.getss=()=>({getSheetByName:()=>({})});
ctx._backupSheetBeforeWrite=()=>{backupWrites++;return 'FAKE_BACKUP';};
ctx._writeSettingsMap=x=>{actualWrites++;persisted=structuredClone(x);};
ctx._markSnapshotBackupStatus=()=>{};
ctx.SpreadsheetApp={flush(){}};
const exactRecord=r.dividends['0012A0'];
const doSave=x=>ctx.doPost({postData:{contents:'action=saveDividendSettings&data='+encodeURIComponent(JSON.stringify(x))}});
assert.equal(ctx._verifyDomesticDividendReceipt_('0012A0',exactRecord,clock),true);
assert.equal(ctx._verifyDomesticDividendReceipt_('0012A0',exactRecord,clock+1800000),false);
const clone=structuredClone;
for(const edit of [
 x=>{ delete x.identityReceipt; },
 x=>{ x.identityReceipt.mac='0'.repeat(64); },
 x=>{ x.identityReceipt.expiresAt+=1; },
 x=>{ x.perShare=999; x.events[0].amount=999; },
 x=>{ x.events[0].receivedConfirmed=true; x.events[0].netReceived=42; },
 x=>{ x.events[0].month=9; },
 x=>{ x.securityIsin=common.isinCd; x.events[0].securityIsin=common.isinCd; },
 x=>{ x.events[0].payDate='2026-04-25'; },
 x=>{ x.events[0].date='2026-02-30'; },
 x=>{ x.events[0].payDate='2026-04-31'; },
 x=>{ x.source='GOOGLEFINANCE'; },
 x=>{ x.source='MANUAL'; delete x.identityReceipt; },
 x=>{ x.source='SEIBRO'; delete x.identityReceipt; },
]){
 const x=clone(exactRecord);edit(x);
 const response=doSave({'0012A0':x,'USD:NEW':{source:'MANUAL',perShare:1}});
 assert.equal(response.status,'error');assert.equal(actualWrites,0);assert.equal(backupWrites,0);
}
assert.equal(doSave({'034730':r.dividends['034730']}).status,'error'); // existing different historical amount
assert.equal(doSave({'03473K':r.dividends['03473K']}).status,'error'); // existing manual
assert.equal(doSave({'005930':r.dividends['005930']}).status,'error'); // existing SEIBro
assert.equal(actualWrites,0);
clock+=1800000;assert.equal(doSave({'0012A0':exactRecord}).status,'error');clock-=1800000;
assert.equal(actualWrites,0);
currentKey='';
assert.equal(run({codes:'0012A0'}).r.dividends['0012A0'].perShare,123); // source review still works
assert.equal(run({codes:'0012A0'}).r.dividends['0012A0'].identityReceipt,undefined);
assert.equal(doSave({'0012A0':exactRecord}).status,'error');
currentKey=signKey;
assert.equal(doSave({'0012A0':exactRecord}).saved,true);
assert.equal(actualWrites,1);assert.equal(backupWrites,1);assert.equal(persisted.DIVDATA['0012A0'].perShare,123);
assert.equal(persisted.DIVDATA['0012A0'].identityReceipt,undefined);
assert.deepEqual(persisted.DIVDATA['034730'],saved['034730']);
assert.deepEqual(persisted.DIVDATA['USD:NVDA'],saved['USD:NVDA']);
assert.equal(doSave({'0012A0':persisted.DIVDATA['0012A0']}).unchanged,true);
assert.equal(actualWrites,1);
const manualUs={source:'MANUAL',perShare:2,events:[{source:'MANUAL',date:'2026-04-01',payDate:'2026-04-24',amount:2}]};
assert.equal(doSave({'USD:NVDA':manualUs}).saved,true);
assert.deepEqual(persisted.DIVDATA['USD:NVDA'],manualUs);
assert.equal(actualWrites,2);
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
const normalized=ui._normalizeDividendResponse(result.dividends['03473K'],{});
assert.equal(normalized.events[0].securityCode,'03473K');
assert.deepEqual(JSON.parse(JSON.stringify(normalized.identityReceipt)),r.dividends['03473K'].identityReceipt);
assert.equal(ctx._verifyDomesticDividendReceipt_('03473K',normalized,clock),true);
const oldRes=structuredClone(r);delete oldRes.dividends['03473K'].identityReceipt;
ui.requestGsheetActionJson=async()=>oldRes;
assert.equal(Object.keys((await ui._fetchDividendSource('dividendPublicExact',[{code:'03473K'}])).dividends).length,0);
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
   else if(a==='getDividendSettings'){
     const readback=structuredClone(patch??{});Object.values(readback).forEach(x=>delete x.identityReceipt);
     body={status:'ok',divData:{...saved,...readback}};
   }
   else if(a==='dividendPublicExact'){assert.equal(p.get('codes'),'034730,03473K,0012A0');body=r;}
   else if(a==='saveDividendSettings'){patch=JSON.parse(p.get('data'));body={status:'ok',saved:true};}
   else throw Error('Unexpected mocked action '+a);
   return {ok:true,json:()=>body};
 }});
 assert.equal(output.stockUpdated,1);assert.deepEqual(Object.keys(patch),['0012A0']);
 assert.equal(actions.filter(x=>x==='saveDividendSettings').length,1);
 assert.ok(patch['0012A0'].identityReceipt);
} finally {fs.rmSync(temp,{force:true});}
console.log('PASS: exact-code GAS read, domestic UI, scheduler, protected writes, stored-history dry run; receipt transport/tamper/calendar/false acknowledgement/old-client guards; no network or real writes');
