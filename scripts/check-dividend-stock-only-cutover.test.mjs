import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveScheduledDividendScope,runDividendRefresh} from './run-dividend-source-refresh.mjs';
const dates='2027-01-05,2027-01-10';
test('calendar runs preserve combined mode unless expressly configured',()=>{
 assert.equal(resolveScheduledDividendScope('',new Date('2027-01-05T00:30:00Z')),'COMBINED');
 assert.equal(resolveScheduledDividendScope(dates,new Date('2027-01-11T00:30:00Z')),'COMBINED');
 assert.equal(resolveScheduledDividendScope(dates,new Date('2027-01-05T15:00:00Z')),'COMBINED');
});
test('configured switch uses KST calendar boundaries and only the two slots',()=>{
 assert.equal(resolveScheduledDividendScope(dates,new Date('2027-01-04T14:59:59.999Z')),'COMBINED');
 assert.equal(resolveScheduledDividendScope(dates,new Date('2027-01-04T15:00:00Z')),'STOCK_ONLY');
 assert.equal(resolveScheduledDividendScope(dates,new Date('2027-01-10T00:30:00Z')),'STOCK_ONLY');
});
test('invalid or duplicated production config fails closed',()=>{
 for(const v of ['2027-01-06','2027-01-05,2027-01-05','2027-01-05,','STOCK_ONLY'])
  assert.throws(()=>resolveScheduledDividendScope(v),/DIVIDEND_CUTOVER_DATES/);
});
const asOf=new Date('2027-01-05T00:30:00Z');
const url='https://script.google.com/macros/s/TEST/exec';
function fixture({scope,lose=false}){
 const calls=[],saved=[];
 const db={'111111':{source:'SEIBRO',perShare:130,updatedAt:'2027-01-05'}};
 const event={date:'2026-12-31',amount:50};
 async function fetchImpl(u,{body}){
  const action=body.get('action');calls.push(action);
  let data;
  switch(action){
   case 'getDividendSettings':data=body.get('accessToken')==='DIVIDEND_BAD_AUTH_PROBE'?{status:'denied'}:{status:'ok',divData:structuredClone(db)};break;
   case 'getAutomationStatus':data={status:'ok',gasVersion:'9.321'};break;
   case 'getCodeListReadOnly':data={status:'ok',readOnly:true,gasVersion:'9.321',publicDataApiKeyConfigured:true,codes:[{code:'111111',type:'ETF',name:'ETF'},{code:'222222',type:'STOCK',name:'Stock'}]};break;
   case 'refreshEtfDividends':assert.equal(scope,'COMBINED');data={status:'ok',saved:true,refreshed:true,targetCodes:['111111'],targetCount:1};break;
   case 'dividendPublic':assert.equal(body.get('codes'),'222222');data={status:'ok',dividends:{'222222':{source:'PUBLIC_DATA',perShare:50,events:[event]}},diagnostics:{dividend:{'222222':{status:'OK',returnedRows:1}}}};break;
   case 'saveDividendSettings':{
    const patch=JSON.parse(body.get('data'));assert.deepEqual(Object.keys(patch),['222222']);
    saved.push(patch);Object.assign(db,patch);
    if(lose)throw new Error('synthetic lost ack');
    data={status:'ok',saved:true};break;
   }
   default:throw new Error('unexpected action');
  }
  return {ok:true,json:async()=>data};
 }
 return {db,calls,saved,run:()=>runDividendRefresh({url,token:'TEST',asOf,scope,fetchImpl})};
}
test('scoped schedule skips ETF and keeps exact stock save/readback',async()=>{
 const f=fixture({scope:resolveScheduledDividendScope(dates,asOf)});
 const before=structuredClone(f.db['111111']);const z=await f.run();
 assert.equal(z.mode,'STOCK_ONLY_DIVIDEND_REFRESH');assert.equal(z.etfChecked,null);
 assert.equal(z.stockUpdated,1);assert.equal(f.saved.length,1);assert.deepEqual(f.db['111111'],before);
 assert.ok(!f.calls.includes('refreshEtfDividends'));
 assert.equal(f.calls.at(-1),'getDividendSettings');
});
test('default scheduled mode uses the original ETF and stock routes',async()=>{
 const f=fixture({scope:resolveScheduledDividendScope('',asOf)});const z=await f.run();
 assert.equal(z.etfChecked,1);assert.equal(z.stockUpdated,1);
 assert.equal(f.calls.filter(a=>a==='refreshEtfDividends').length,1);
});
test('stock-only ambiguous save is checked once and never retried',async()=>{
 const f=fixture({scope:resolveScheduledDividendScope(dates,asOf),lose:true});
 assert.equal((await f.run()).stockUpdated,1);
 assert.equal(f.calls.filter(a=>a==='saveDividendSettings').length,1);
 assert.ok(!f.calls.includes('refreshEtfDividends'));
});
