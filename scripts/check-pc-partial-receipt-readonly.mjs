import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
const read=x=>fs.readFileSync(new URL(x,import.meta.url),'utf8');
const src=read('../src/web/views/views_history.js');
const a=src.indexOf('async function _readPartialPortfolioTradeReceiptLedger_(');
const b=src.indexOf('\n}',src.indexOf('async function diagnosePortfolioReceiptsReadOnly()'))+2;
const sync=read('../src/web/features/settings/settings_sync.js');
const canonicalStart=sync.indexOf('function _tradeV2NormalizeCode(');
const canonicalEnd=sync.indexOf('// Fail closed on an undeclared delete',canonicalStart);
assert(canonicalStart>=0&&canonicalEnd>canonicalStart);
const canonicalCode=sync.slice(canonicalStart,canonicalEnd);
const checks=[];
const test=(label,fn)=>checks.push({label,fn});
assert(a>=0&&b>a);
const rows=[
 {id:'tr_sample_01',date:'2026-08-10',tradeType:'buy',acct:'A',name:'Test',code:'123456',qty:2,price:101,assetType:'주식'},
 {id:'tr_sample_02',date:'2026-09-01',tradeType:'buy',acct:'B',name:'USD',code:'USDEMO',qty:1,price:135000,priceRaw:100,fxRateAtBuy:1350}];
async function check(x={}){
 const trades=structuredClone(x.local??rows);
 const payload=structuredClone(x.payload??trades);
 const kind=x.kind??'syncTradesV2';
 const status={textContent:''}, calls=[];
 let gen=9, writes=0, receiptReads=0, tradeReads=0;
 const target='https://example.invalid/isolated';const rec={id:'PRIVATE_RECEIPT_ID',action:kind,attempted:true,completed:false,
  params:{data:JSON.stringify(payload),tradeLedgerProtocolVersion:'2'}};
 const dirty={target,epoch:'epoch9',trades};
 const data={dirty,receipts:{[target]:{[kind]:rec}}};
 const ctx=vm.createContext({
  structuredClone,crypto:webcrypto,TextEncoder,GSHEET_API_URL:target,
  document:{getElementById:()=>status},getGsheetConnectionGeneration:()=>gen,
  isGsheetConnectionCurrent:(t,g)=>t===target&&g===gen,
  _getPortfolioRemoteDirty:()=>data.dirty,_readPortfolioRecoveryReceipts:()=>data.receipts,
  lsSave:()=>{writes++;throw Error('WRITE_FORBIDDEN')},localStorage:{setItem(){writes++;throw Error('WRITE_FORBIDDEN')}},
  requestGsheetFormJson:async(action,params,options)=>{
   calls.push(action);assert.equal(action,'getPortfolioSyncReceipt');assert.equal(options.retry,0);
   assert.equal(params.operationId,rec.id);
   receiptReads++;
   if(receiptReads===2&&x.localDrift)dirty.trades[0].qty++;
   if(receiptReads===2&&x.connectionDrift)gen++;
   if(receiptReads===2&&x.receiptDrift)rec.completed=true;
   return {status:'ok',kind,operationId:rec.id,receiptState:receiptReads===2?x.after??'PARTIAL':x.state??'PARTIAL'};
  },
  requestGsheetActionJson:async(action,params,options)=>{
   assert.equal(action,'getTrades');assert.equal(options.retry,0);assert.equal(options.generation,9);
   calls.push(action);tradeReads++;
   if(x.noNetwork)throw Error('private endpoint error');
   const dataset=structuredClone(tradeReads===2?x.second??x.remote??rows:x.remote??rows);
   const expected=await ctx._tradeV2BrowserSha256(dataset.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(ctx._tradeV2BrowserCanonical));
   return {status:'ok',tradeLedgerProtocolVersion:x.protocol??2,ledgerRevision:x.badDigest?'f'.repeat(64):expected,trades:dataset};
  }
 });
 vm.runInContext(canonicalCode+'\n'+src.slice(a,b),ctx);
 await ctx.diagnosePortfolioReceiptsReadOnly();
 assert.equal(writes,0);
 assert.doesNotMatch(status.textContent,/PRIVATE_RECEIPT_ID|example\.invalid|123456|USDEMO|135000|private endpoint/);
 return {status:status.textContent,calls};
}
test('PARTIAL matching V2 reports exact content separately from receipt completion',async()=>{
 const x=await check();
 assert.match(x.status,/일부 완료.*PC·서버 거래원장 일치.*후속 처리 완료는 별도 확인/);
 assert.deepEqual(x.calls,['getPortfolioSyncReceipt','getTrades','getPortfolioSyncReceipt','getTrades']);
});
test('PARTIAL with changed quantity reports different but never writes',async()=>{
 const edited=structuredClone(rows);edited[0].qty++;
 assert.match((await check({remote:edited})).status,/서버 거래 내용 다름/);
});
test('FX basis difference is not an equivalent transaction',async()=>{
 const edited=structuredClone(rows);edited[1].priceRaw=90;edited[1].fxRateAtBuy=1500;
 assert.match((await check({remote:edited})).status,/서버 거래 내용 다름/);
});
test('legacy receipt compares only values, not regenerated IDs',async()=>{
 const noIds=rows.map(({id,...x})=>x);
 assert.match((await check({kind:'syncTrades',local:noIds})).status,/일치\(구형 기록: 거래 ID 대조 제외\)/);
});
for(const [name, opt] of Object.entries({
 'invalid hash':{badDigest:true},'legacy server with no proof':{protocol:1},'server timeout':{noNetwork:true},
 'receipt moved':{after:'COMPLETE'},'local edit during check':{localDrift:true},'receipt replaced':{receiptDrift:true},
 'new server revision':{second:[{...rows[0],qty:4},rows[1]]},'duplicate IDs':{remote:[rows[0],rows[0]]},
 'invalid calendar day':{local:[{...rows[0],date:'2026-02-30'},rows[1]]}
}))test(name+' never returns apparent agreement',async()=>{
 const {status}=await check(opt);assert.match(status,/대조 미확인/);assert.doesNotMatch(status,/거래원장 일치/);
});
test('connection drift never leaves the previous report on screen',async()=>{
 assert.match((await check({connectionDrift:true})).status,/변경되어 조회를 중단/);
});
test('PC edits after request do not query server rows',async()=>{
 const x=await check({local:[{...rows[0],qty:5},rows[1]],payload:rows});
 assert.match(x.status,/당시 전송 내용과 달라/);assert.deepEqual(x.calls,['getPortfolioSyncReceipt']);
});
for(const state of ['COMPLETE','FAILED','BUSY','UNKNOWN'])test(state+' behaves exactly as original',async()=>{
 assert.deepEqual((await check({state})).calls,['getPortfolioSyncReceipt']);
});
test('PARTIAL holdings-only record still makes no ledger request',async()=>{
 const x=await check({kind:'syncHoldings'});assert.deepEqual(x.calls,['getPortfolioSyncReceipt']);
});

for(const {label,fn} of checks){
 try{await fn();}catch(e){throw new Error('PC partial receipt: '+label,{cause:e});}
}
console.log(JSON.stringify({kind:'PC_PARTIAL_RECEIPT_READONLY_PASS',cases:checks.length}));
