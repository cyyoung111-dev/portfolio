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

// Read-only stored unit prices while a matching trade receipt is partial.
{
const all=read('../src/web/views/views_history.js');
const from=all.indexOf('async function _readPartialPortfolioTradeReceiptLedger_(');
const to=all.indexOf('async function diagnosePortfolioReceiptsReadOnly()');
assert(from>=0&&to>from);
const patch=all.slice(from,to);
const seed=[{id:'tr_trade_0001',date:'2026-08-01',tradeType:'buy',acct:'demo',name:'A',code:'005930',qty:1,price:1000}];
const today='2026-12-07', begin='2026-12-01';
const approvedRead=new Set(['getPortfolioSyncReceipt','getTrades','getPriceHistory']);
function element(tag='panel'){return {tag,textContent:'',children:[],appendChild(x){this.children.push(x)}};}
async function exercise(opt={}){
 const rows=structuredClone([...seed,...(opt.extraRows??[])]), holdings=[{code:'005930'},{code:'999999'}, {code:'<unsafe>'},...(opt.extraHoldings??[])];
 const target='https://example.invalid/isolated';
 const pending={action:'syncTradesV2',attempted:true,completed:false,id:'PRIVATE_RECEIPT_ID',
   params:{tradeLedgerProtocolVersion:'2',data:JSON.stringify(rows)}};
 const dirty={target,epoch:'demo',trades:structuredClone(rows),holdings};
 let gen=5, receiptCount=0, ledgerCount=0, writes=0, priceCalls=0;
 const calls=[], sent=[], panel=element();
 let visible=panel;
 const harness={
  Date:class extends Date{static now(){return new Date('2026-12-06T15:30:00Z').getTime();}},Intl,TextEncoder,crypto:webcrypto,
  GSHEET_API_URL:target,_gsBootRestored:false,_gsPortfolioRestoreRequired:true,
  savedPrices:{'005930':77},savedPriceDates:{'005930':'old'},
  document:{getElementById:id=>id==='portfolioPartialStoredPriceStatus'?visible:null,createElement:tag=>element(tag)},
  getGsheetConnectionGeneration:()=>gen,isGsheetConnectionCurrent:(t,g)=>t===target&&g===gen,
  _getPortfolioRemoteDirty:()=>opt.noDirty?null:dirty,
  _readPortfolioRecoveryReceipts:()=>({[target]:{syncTradesV2:pending,...(opt.two?{x:{attempted:true,completed:false}}:{})}}),
  lsSave(){writes++;throw Error('no writes')},localStorage:{setItem(){writes++;throw Error('no writes')}},
  refreshAll(){writes++;throw Error('no valuation changes')},
  requestGsheetFormJson:async(a,p,o)=>{
   assert(approvedRead.has(a));assert.equal(a,'getPortfolioSyncReceipt');calls.push(a);assert.equal(o.retry,0);
   assert.equal(p.operationId,pending.id);
   receiptCount++;
   return {status:'ok',kind:pending.action,operationId:pending.id,receiptState:receiptCount===3?opt.finalStatus??'PARTIAL':opt.receipt??'PARTIAL'};
  },
  requestGsheetActionJson:async(a,p,o)=>{
   assert(approvedRead.has(a));calls.push(a);assert.equal(o.retry,0);
   if(a==='getTrades'){
    ledgerCount++;
    const trades=structuredClone(rows);
    if(opt.ledgerMismatch||opt.ledgerAfterPrice&&ledgerCount===3) trades[0].qty=4;
    return {status:'ok',tradeLedgerProtocolVersion:2,trades,ledgerRevision:await ctx._tradeV2BrowserSha256(trades.map(ctx._tradeV2BrowserCanonical))};
   }
   assert.equal(a,'getPriceHistory');priceCalls++;sent.push(p);
   if(opt.network)throw Error('SECRET_INTERNAL');
   if(opt.nav)visible=null;
   if(opt.drift)gen++;
   if(opt.localDrift)dirty.holdings.splice(0,1);
   return {status:'ok',prices:opt.prices??{'005930':[{date:'2026-12-04',price:88200},{date:'2026-12-03',price:88000}],'999999':[{date:'2026-12-04',price:600}]}};
  }
 };
 const ctx=vm.createContext(harness);
 vm.runInContext(canonicalCode+'\n'+patch,ctx);
 const saved=JSON.stringify({dirty,pending,prices:harness.savedPrices,dates:harness.savedPriceDates});
 const p=ctx.previewPartialPortfolioStoredPricesReadOnly();
 if(opt.concurrent)await ctx.previewPartialPortfolioStoredPricesReadOnly();
 await p;
 if(!opt.localDrift)assert.equal(JSON.stringify({dirty,pending,prices:harness.savedPrices,dates:harness.savedPriceDates}),saved);
 assert.equal(writes,0);assert.equal(harness._gsBootRestored,false);assert.equal(harness._gsPortfolioRestoreRequired,true);
 const visibleText=panel.textContent+' '+panel.children.flatMap(x=>[x.textContent,...x.children.map(y=>y.textContent)]).join(' ');
 assert.doesNotMatch(visibleText,/PRIVATE_RECEIPT_ID|SECRET_INTERNAL|example\.invalid|999999|unsafe/);
 return {text:visibleText,calls,sent,priceCalls,list:panel.children.filter(c=>c.tag==='ul'),sections:panel.children};
}
test('PARTIAL matching ledger: prices only for intersecting code and visible date; no write',async()=>{
 const z=await exercise();
 assert.deepEqual(z.calls,['getPortfolioSyncReceipt','getTrades','getPortfolioSyncReceipt','getTrades','getPriceHistory','getPortfolioSyncReceipt','getTrades']);
 assert.equal(z.sent[0].from,begin);assert.equal(z.sent[0].to,today);assert.equal(z.sent[0].codes,'005930');
 assert.match(z.text,/✅.*실시간·환산·평가 재계산 아님.*저장 차단 유지/);
 assert.match(z.text,/005930 · 88,200 · 저장일 2026-12-04/);
});
for(const [l,x] of [['other receipt',{receipt:'FAILED'}],['complete receipt',{receipt:'COMPLETE'}],['two unresolved',{two:true}],['ledger mismatch',{ledgerMismatch:true}],['no local copy',{noDirty:true}]])
 test(l+' does not call price endpoint',async()=>{
  const z=await exercise(x);assert.equal(z.priceCalls,0);assert.equal(z.list.length,0);
 });
for(const [l,x] of [
 ['future price',{prices:{'005930':[{date:'2026-12-08',price:5}]}}],
 ['too old',{prices:{'005930':[{date:'2026-11-30',price:5}]}}],
 ['ambiguous same-date records',{prices:{'005930':[{date:'2026-12-04',price:5},{date:'2026-12-04',price:6}]}}],
 ['malformed value',{prices:{'005930':[{date:'2026-12-04',price:'<img>'}]}}],
 ['missing history',{prices:{}}],
 ['remote ledger change',{ledgerAfterPrice:true}],
 ['local copy change during price read',{localDrift:true}],
 ['connection change',{drift:true}],
 ['view closed',{nav:true}],
 ['receipt changed after price read',{finalStatus:'COMPLETE'}],
 ['network failure',{network:true}]
])test(l+' never displays a price',async()=>{
 const z=await exercise(x);assert.equal(z.priceCalls,1);assert.equal(z.list.length,0);
});
test('double click permits only one isolated readonly price query',async()=>{
 const z=await exercise({concurrent:true});assert.equal(z.priceCalls,1);assert.equal(z.list.length,1);
});
const fundTrade=(code,assetType,i)=>({...seed[0],id:'tr_fund_case_'+i,code,name:'Fixture',assetType});
test('fund totals are displayed unchanged in their own NAV-excluded group',async()=>{
 const out=await exercise({
  extraRows:[fundTrade('F00001','주식',1),fundTrade('F00002','TDF',2),fundTrade('MFTEST','FUND',3),fundTrade('00600A','ETF',4)],
  extraHoldings:['F00001','F00002','MFTEST','00600A'].map(code=>({code})),
  prices:Object.fromEntries([['005930',88200],['F00001',29118176],['F00002',76847438],['MFTEST',400500],['00600A',12000]]
   .map(([code,price])=>[code,[{date:'2026-12-04',price}]]))});
 assert.match(out.text,/서버 저장값 5\/5건/);
 assert.deepEqual(out.sections.filter(x=>x.tag==='strong').map(x=>x.textContent),
  ['일반 종목 · 저장 단가','펀드 · 저장 총 평가액(NAV 아님)']);
 assert.match(out.list[0].children.map(x=>x.textContent).join(' '),/00600A · 12,000/);
 assert.doesNotMatch(out.list[0].children.map(x=>x.textContent).join(' '),/F0000|MFTEST/);
 assert.match(out.list[1].children.map(x=>x.textContent).join(' '),/F00001 · 29,118,176.*F00002 · 76,847,438.*MFTEST · 400,500/);
});
test('conflicting fund classification is excluded rather than mislabeled',async()=>{
 const out=await exercise({extraRows:[fundTrade('MIXED','FUND',1),fundTrade('MIXED','ETF',2)],
  extraHoldings:[{code:'MIXED'}],prices:{'005930':[{date:'2026-12-04',price:5}],MIXED:[{date:'2026-12-04',price:99999}]}});
 assert.match(out.text,/분류 미확인 1건 제외/);
 assert.doesNotMatch(out.text,/MIXED|99,999|펀드 · 저장 총 평가액/);
});
test('unregistered fund-shaped code with no fund type is excluded',async()=>{
 const out=await exercise({extraRows:[fundTrade('F00123','주식',1)],extraHoldings:[{code:'F00123'}],prices:{F00123:[{date:'2026-12-04',price:5000}]}});
 assert.match(out.text,/표시 가능한 서버 저장값이 없습니다.*분류 미확인 1건 제외/);
 assert.equal(out.list.length,0);
});
test('PC button routes to preview only and leaves existing restore button/gate untouched',()=>{
 const event=read('../src/web/app/event_delegation.js');
 assert.match(all,/data-status-action="portfolio-partial-stored-prices"/);
 assert.match(all,/서버 저장값 보기 · 읽기 전용/);
 assert.match(all,/data-status-action="portfolio-receipt-reconcile"/);
 assert.match(event,/action === 'portfolio-partial-stored-prices'.*previewPartialPortfolioStoredPricesReadOnly\(\)/);
 assert.doesNotMatch(patch,/persist|_gsBootRestored\s*=|_gsPortfolioRestoreRequired\s*=|_applyPortfolio|savedPrices\s*\[/);
});

}
for(const {label,fn} of checks){
 try{await fn();}catch(e){throw new Error('PC partial receipt: '+label,{cause:e});}
}
console.log(JSON.stringify({kind:'PC_PARTIAL_RECEIPT_READONLY_PASS',cases:checks.length}));
