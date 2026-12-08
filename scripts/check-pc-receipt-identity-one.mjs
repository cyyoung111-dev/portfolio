import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {physicalTradeLedgerDigest,compareTradeLedgerRevision} from './compare-trade-ledger-revision-readonly.mjs';
const load = path => readFileSync(path,'utf8');
import {readReceiptIdentityOne,bindReceiptIdentityPage,receiptWorkerAllowed} from '../src/web/core/receipt-identity-standalone.mjs';
const a={id:'tr_fixture_alpha',date:'2026-12-07',tradeType:'BUY',name:'fixture 숨김',acct:'private-fixture',code:'5930',qty:2,price:1401,priceRaw:1,fxRateAtBuy:1401,ratio:0};
const b={...a,id:'tr_fixture_beta',date:'2026-12-06',code:'brk.b',price:77,priceRaw:'',fxRateAtBuy:'',fractionalCash:0};
const c={...b,id:'tr_fixture_gamma',date:a.date,code:'NVDA',price:68};
const ops=[{type:'update',id:a.id,beforeHash:'f'.repeat(64)}];
const id='pr_original_fixture_20261208';
const rev='a'.repeat(64);
const make=(kind,rows,extras={})=>({action:kind,id,attempted:true,completed:false,
  params:{data:JSON.stringify(rows),rebuildFrom:'2026-12-06',...extras,auth:'never-export-this'}});
const records=[
  make('syncTradesV2',[a,b,c],{tradeLedgerProtocolVersion:'2',expectedLedgerRevision:rev,intents:JSON.stringify(ops)}),
  make('syncTrades',[a,b,c]),
  make('syncHoldings',[{...a,costAmt:14},{...b,costAmt:10}]),
  make('syncTradesV2',[],{tradeLedgerProtocolVersion:'2',expectedLedgerRevision:rev,intents:'[]',explicitEmpty:'1'})
];
const forbidden=()=>assert.fail('network or storage write used');
const originalFetch=globalThis.fetch;
globalThis.fetch=forbidden;
const check=group=>readReceiptIdentityOne(()=>group);
const known=[
  'b054d3f0c4ab7fbcf40b9618e79503232a401aff0b45722e631268ff7342660d','64b85e5cd4a225745cbb16bfe73a2ac5ecd33cb203bb91c3d5aa470241ad0445','75bd49b501b658d3c4c4fa6ea724c05ca7d06fe92bc4dbe2338cf344bf0e90a1','8ed12569ca8ca4921f671021cce6a9b82e4572b443fb31938d0b32ca898c7a4b'
];
const header=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
const blue=[b,a,c].map(r=>[r.date,r.tradeType,r.acct,r.name,r.code,r.qty,r.price,'주식','','','',r.priceRaw,r.fxRateAtBuy,r.id]);
const sheet=[header,...blue];
const ledgerKnown=['0da7ac3f1b35074c57bcfc6746fb6a8506f9aed1207c7bba035fdea0ddbfe1f1',null,null,'4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'];
if(process.argv[2]){
  const gas=vm.createContext({Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
    computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest())}});
  vm.runInContext(load(process.argv[2])+'\n_issue507GateInside_=true;',gas);
  const upstream=records.map(r=>r.action==='syncTradesV2'?
    gas._tradeV2ReceiptInput_({...r.params,operationId:r.id}).requestHash:
    gas._portfolioSyncReceiptInput_(r.action,r.id,r.params.data,r.params.rebuildFrom,r.params.explicitEmpty).requestHash);
  assert.deepEqual(upstream,known);
  const target=records.map(r=>r.action==='syncTradesV2'?
    gas._tradeV2ReceiptInput_({...r.params,operationId:r.id}).targetRevision:null);
  assert.deepEqual(target,ledgerKnown);
  assert.equal(gas._tradeV2Revision_(blue),ledgerKnown[0]);

}
for(const [i,r] of records.entries()){
  const x=await check({r});assert.equal(x.state,'READY');
  assert.deepEqual(JSON.parse(JSON.stringify(x.identity)),{kind:r.action,operationId:id,requestHash:known[i],...(ledgerKnown[i] ? {targetLedgerRevision:ledgerKnown[i]} : {})});
  assert.doesNotMatch(JSON.stringify(x),/fixture 숨김|private-fixture|never-export|5930|expectedLedgerRevision/);
}
const r=records[0];
for(const [group,state] of [
  [null,'MISSING'],[{r:{...r,attempted:false}},'MISSING'],[{r:{...r,completed:true}},'MISSING'],
  [{r,s:{...r,id:id+'b'}},'MULTIPLE'],[{r:{...r,id:'bad'}},'INVALID'],
  [{r:{...r,action:'writeAll'}},'INVALID'],[{r:{...r,params:{...r.params,data:'['}}},'INVALID'],
  [{r:{...r,params:{...r.params,data:JSON.stringify([{...a,date:'2026-02-30'}])}}},'INVALID'],
  [{r:{...r,params:{...r.params,expectedLedgerRevision:'bad'}}},'INVALID'],
  [{r:{...r,params:{...r.params,intents:'{}'}}},'INVALID'],
  [{r:{...r,params:{...r.params,explicitEmpty:'unexpected'}}},'INVALID']
]) assert.equal((await check(group)).state,state);
for(const data of [[a,a],[{...a,id:''}],[]]){
  const invalid={...r,params:{...r.params,data:JSON.stringify(data)}};
  const x=await check({r:invalid});
  assert.equal(x.state,'READY');
  assert.equal(x.identity.targetLedgerRevision,undefined);
}
assert.equal(physicalTradeLedgerDigest(sheet),ledgerKnown[0]);
assert.equal(physicalTradeLedgerDigest([header]),ledgerKnown[3]);
const serial=Date.parse(b.date+'T00:00:00Z')/86400000+25569;
const serialSheet=structuredClone(sheet);serialSheet[1][0]=serial;
const compare=(first,second,expected=ledgerKnown[0])=>compareTradeLedgerRevision({expected,first,second}).state;
assert.equal(compare(serialSheet,sheet),'MATCHED_CURRENT_LEDGER');
assert.equal(compare([header],[header],ledgerKnown[3]),'MATCHED_CURRENT_LEDGER');
const modified=structuredClone(sheet);modified[1][5]++;
assert.equal(compare(modified,modified),'DIFFERENT_CURRENT_LEDGER');
assert.equal(compare(modified,sheet),'UNSTABLE_SOURCE');
assert.equal(compare(sheet,sheet,'invalid'),'INVALID_TARGET');
const moved=[header,blue[0],blue[2],blue[1]];
assert.equal(compare(moved,moved),'DIFFERENT_CURRENT_LEDGER'); // equal-date order matters
const zero=structuredClone(sheet);zero[1][9]=0;
assert.equal(compare(zero,zero),'DIFFERENT_CURRENT_LEDGER'); // physical 0 is not blank
for(const bad of [[header.slice(0,13),...blue],[header,...blue,blue[0]],[header,blue[0].slice(0,13)],[header,[serial+.1,...blue[0].slice(1)]],[header,['2026-02-30',...blue[0].slice(1)]]])
  assert.equal(compare(bad,bad),'UNVERIFIED_SOURCE');
let reads=0;
assert.equal((await readReceiptIdentityOne(()=>++reads===1?{r}:{r:{...r,id:id+'z'}})).state,'CHANGED');
const legacy={scriptURL:'https://fixture.invalid/portfolio/src/web/sw.js?v=20261208-1'};
assert.equal(receiptWorkerAllowed(null),true);
assert.equal(receiptWorkerAllowed(legacy),false);
assert.equal(receiptWorkerAllowed({scriptURL:'https://fixture.invalid/sw.js'}),false);
let click,changed,readKeys=[];
let storedTarget='fixture-target',journal={'fixture-target':{r}},denied=false;
const button={disabled:true,addEventListener(k,f){assert.equal(k,'click');click=f;}};
const status={textContent:''},field={value:'',hidden:true};
const nodes={'receipt-one-show':button,'receipt-one-status':status,'receipt-one-value':field};
const workers={controller:legacy,addEventListener(k,f){assert.equal(k,'controllerchange');changed=f;}};
const storage={getItem(k){readKeys.push(k);if(denied)throw Error('DENIED');
  if(k==='gsheet_api_url')return JSON.stringify(storedTarget);
  if(k==='portfolio_recovery_receipts_v1')return JSON.stringify(journal);
  return forbidden();
},setItem:forbidden,removeItem:forbidden};
bindReceiptIdentityPage({document:{getElementById:k=>nodes[k]},storage,workers});
assert.equal(button.disabled,true);
assert.deepEqual(readKeys,[]);
await click();
assert.deepEqual(readKeys,[]);
workers.controller=null;changed();
assert.equal(button.disabled,false);
assert.deepEqual(readKeys,[]); // even an allowed page waits for the click
await click();
assert.equal(JSON.parse(field.value).requestHash,known[0]);
assert.equal(JSON.parse(field.value).targetLedgerRevision,ledgerKnown[0]);
assert.equal(field.hidden,false);
assert.deepEqual(new Set(readKeys),new Set(['gsheet_api_url','portfolio_recovery_receipts_v1']));
const pending=click();workers.controller=legacy;changed();await pending;
assert.equal(field.value,'');assert.equal(field.hidden,true);assert.equal(button.disabled,true);
workers.controller=null;changed();
const swap=click();storedTarget='other-target';await swap;
assert.equal(field.hidden,true);assert.equal(field.value,'');
denied=true;await click();assert.match(status.textContent,/읽을 수 없습니다/);
globalThis.fetch=originalFetch;
const html=load('receipt-identity.html');
const sources=[...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(x=>x[1]);
assert.deepEqual(sources,['./src/web/core/receipt-identity-standalone.mjs?v=20261208-4']);
assert.match(html,/connect-src 'none'; form-action 'none'/);
assert.doesNotMatch(html,/<(?:iframe|form|link)\b|<script[^>]*>[^<]+<\/script>/i);
// Concrete deployment contract: the repository root redirects to the app
// under src/web; there is no root worker or explicit widened app scope.
assert.match(load('index.html'),/src\/web\/index\.html/);
assert.match(load('src/web/index.html'),/serviceWorker\.register\('sw\.js\?v=[^']+', \{ updateViaCache: 'none' \}\)/);
const rootPage=new URL('receipt-identity.html','https://fixture.invalid/portfolio/');
const appScope=new URL('./','https://fixture.invalid/portfolio/src/web/sw.js');
assert.equal(rootPage.origin,appScope.origin);
assert.equal(rootPage.pathname.startsWith(appScope.pathname),false);
assert.doesNotMatch(load('src/web/views/views_history.js'),/portfolio-receipt-identity/);
console.log('PC_RECEIPT_IDENTITY_STANDALONE_PASS kinds=3 networkCalls=0 storageWrites=0 legacyWorker=blocked currentLedgerEvidenceOnly=true');
