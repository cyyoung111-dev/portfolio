import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
const load = path => readFileSync(path,'utf8');
const read = load('src/web/features/settings/settings_sync.js');
const implementation = load('src/web/features/settings/settings_receipt_identity.js');
const canonical = read.slice(read.indexOf('function _tradeV2NormalizeCode'),read.indexOf('// Fail closed on an undeclared delete.'));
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
const forbidden=()=>assert.fail('network/storage write/clipboard used');
const fields={
  portfolioReceiptIdentityStatus:{isConnected:true,textContent:''},
  portfolioReceiptIdentityValue:{isConnected:true,value:'',hidden:true}
};
let currentGroup={},generation=1;
const ctx=vm.createContext({crypto:webcrypto,TextEncoder,fetch:forbidden,requestGsheetFormJson:forbidden,
  XMLHttpRequest:forbidden,lsSave:forbidden,lsRemove:forbidden,localStorage:{setItem:forbidden,removeItem:forbidden},
  navigator:{clipboard:{writeText:forbidden}},GSHEET_API_URL:'fixture-target',
  getGsheetConnectionGeneration:()=>generation,
  _readPortfolioRecoveryReceipts:()=>currentGroup,document:{getElementById:k=>fields[k]}});
vm.runInContext(canonical+implementation,ctx);
const check=(group)=>ctx._portfolioReceiptIdentityOne_(()=>group);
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
assert.equal((await ctx._portfolioReceiptIdentityOne_(()=>++reads===1?{r}:{r:{...r,id:id+'z'}})).state,'CHANGED');
const button={isConnected:true,disabled:false};
currentGroup={'fixture-target':{r}};
await ctx.showPortfolioReceiptIdentityOne(button);
assert.equal(fields.portfolioReceiptIdentityValue.hidden,false);
assert.equal(JSON.parse(fields.portfolioReceiptIdentityValue.value).requestHash,known[0]);
assert.equal(button.disabled,false);
const pending=ctx.showPortfolioReceiptIdentityOne(button); generation++; await pending;
assert.equal(fields.portfolioReceiptIdentityValue.value,'');
assert.equal(fields.portfolioReceiptIdentityValue.hidden,true);
ctx.GSHEET_API_URL='other-target';
await ctx.showPortfolioReceiptIdentityOne(button);
assert.equal(fields.portfolioReceiptIdentityValue.hidden,true);
assert.match(load('src/web/views/views_history.js'),/d\.pending && d\.unconfirmed === 1 \? `<div class="gsheet-subsection">\s*<button[^>]+data-status-action="portfolio-receipt-identity"/);
assert.match(load('src/web/app/event_delegation.js'),/action === 'portfolio-receipt-identity'[^\n]+showPortfolioReceiptIdentityOne\(statusAction\)/);
console.log('PC_RECEIPT_IDENTITY_ONE_PASS kinds=3 networkCalls=0 storageWrites=0');
