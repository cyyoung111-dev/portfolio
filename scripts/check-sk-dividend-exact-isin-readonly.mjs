import assert from 'node:assert/strict';
import {probeSkDividendExactIsin as probe} from './probe-sk-dividend-exact-isin-readonly.mjs';
const issuer='1234567891234', secret='example-secret-no-print';
const common={isinCd:'KR7034730002',srtnCd:'A034730',crno:issuer,dvdnBasDt:'20260401',
 cashDvdnPayDt:'20260424',stckGenrDvdnAmt:6500};
const preferred={...common,isinCd:'KR703473K014',srtnCd:'03473K',stckGenrDvdnAmt:0,stckGrdnDvdnAmt:6550};
const list={isinCd:common.isinCd,srtnCd:common.srtnCd,basDt:'20260401',crno:issuer};
const calls=[];
const response=(rows,count=rows.length,pageNo=1)=>({ok:true,status:200,text:async()=>JSON.stringify({
 response:{header:{resultCode:'00'},body:{pageNo,totalCount:count,items:{item:rows}}}
})});
async function run(fault){
 calls.length=0;
 const r=await probe({serviceKey:secret,fetchImpl:async(url,options)=>{
  const u=new URL(url);calls.push(u.pathname);
  assert.equal(u.origin,'https://apis.data.go.kr');assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');assert.equal(u.searchParams.get('serviceKey'),secret);
  if(fault==='transport')throw Error(secret);
  if(fault==='auth')return {ok:false,status:403};
  if(u.pathname.includes('getItemInfo')){
   assert.equal(u.searchParams.get('isinCd'),common.isinCd);
   assert.equal(u.searchParams.get('basDt'),'20260401');
   assert.equal(u.searchParams.has('crno'),false);
   if(fault==='listing')return response([{...list,srtnCd:'03473K'}]);
   if(fault==='ambiguous')return response([list,list]);
   if(fault==='partial')return response([list],100000);
   if(fault==='page-duplicated')return response([list],2);
   return response([list]);
  }
  assert.equal(u.searchParams.get('crno'),issuer);assert.equal(u.searchParams.has('isinCd'),false);
  if(fault==='unknown')return response([{...common,isinCd:''}]);
  if(fault==='wrong-amount')return response([{...common,stckGenrDvdnAmt:6550}]);
  if(fault==='sibling-in-common')return response([{...preferred,srtnCd:'034730'},common]);
  if(fault==='duplicate-event')return response([common,common]);
  if(fault==='absent')return response([]);
  if(fault==='pages'){
    const page=Number(u.searchParams.get('pageNo'));
    if(page===1)return response(Array.from({length:100},(_,i)=>({...common,dvdnBasDt:'20250301',fixture:i})),102);
    return response([common,preferred],102,2);
  }
  return response(fault==='common-only'?[common]:[common,preferred]);
 }});
 assert.equal(r.originalDataWritten,false);
 assert.doesNotMatch(JSON.stringify(r),/example-secret|1234567891234|https:|6500|6550/);
 return r;
}
let tests=0;
assert.equal((await probe({fetchImpl:()=>assert.fail('missing key must not query')})).outcome,'ACCESS_UNVERIFIED');tests++;
for(const [fault,status,stage,n] of [['auth','ACCESS_UNVERIFIED','LISTING',1],['transport','PROVIDER_UNAVAILABLE','LISTING',1],
 ['listing','LISTING_IDENTITY_UNVERIFIED','LISTING',1],['ambiguous','LISTING_IDENTITY_UNVERIFIED','LISTING',1],
 ['partial','PAGINATION_UNVERIFIED','LISTING',1],['page-duplicated','PAGINATION_UNVERIFIED','LISTING',2],
 ['unknown','DIVIDEND_IDENTITY_UNVERIFIED','DIVIDEND',2],['wrong-amount','DIVIDEND_IDENTITY_UNVERIFIED','DIVIDEND',2],
 ['sibling-in-common','DIVIDEND_IDENTITY_UNVERIFIED','DIVIDEND',2],['duplicate-event','DIVIDEND_IDENTITY_UNVERIFIED','DIVIDEND',2],
 ['absent','TARGET_DATE_UNVERIFIED','DIVIDEND',2]]){
 const r=await run(fault);assert.equal(r.outcome,status,fault);assert.equal(r.stage,stage,fault);assert.equal(calls.length,n);tests++;
}
for(const [fault,count,sibling] of [['normal',2,true],['common-only',2,false],['pages',3,true]]){
 const r=await run(fault);assert.equal(r.outcome,'EXACT_COMMON_MATCH');assert.equal(calls.length,count);
 assert.equal(r.preferredSeparatelyIdentified,sibling);
 assert.equal(r.preferredAmountField,sibling?'PREFERRED':null);tests++;
}
console.log(JSON.stringify({skIsinReadOnlyChecks:tests,liveCalls:0}));

// Exercise the GAS editor-side review through the existing offline CI command.
await import('./check-sk-dual-dividend-gas-review.mjs');
