import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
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
if(process.argv[2]){
  const gas=vm.createContext({Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
    computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest())}});
  vm.runInContext(load(process.argv[2])+'\n_issue507GateInside_=true;',gas);
  const upstream=records.map(r=>r.action==='syncTradesV2'?
    gas._tradeV2ReceiptInput_({...r.params,operationId:r.id}).requestHash:
    gas._portfolioSyncReceiptInput_(r.action,r.id,r.params.data,r.params.rebuildFrom,r.params.explicitEmpty).requestHash);
  assert.deepEqual(upstream,known);
}
for(const [i,r] of records.entries()){
  const x=await check({r});assert.equal(x.state,'READY');
  assert.deepEqual(JSON.parse(JSON.stringify(x.identity)),{kind:r.action,operationId:id,requestHash:known[i]});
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
assert.deepEqual(sources,['./src/web/core/receipt-identity-standalone.mjs?v=20261208-3']);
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
console.log('PC_RECEIPT_IDENTITY_STANDALONE_PASS kinds=3 networkCalls=0 storageWrites=0 legacyWorker=blocked');
