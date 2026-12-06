import { prepareCloseQueueRelease } from './prepare-gas9319-close-queue-release.mjs';
import { ACTION as skOpsAction, prepareSkDualDividendOpsReview as makeSkOpsReview, prepareSkDualDividend9319OpsReview as makeSk9319OpsReview } from './prepare-sk-dual-dividend-ops-review.mjs';
import vm from 'node:vm';
import {prepareSkDualDividendReadReview,SK_REVIEW_GAS as src} from './prepare-sk-dual-dividend-gas-review.mjs';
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

// Exercise the standalone GAS review in the existing CI check.
{
 const review=prepareSkDualDividendReadReview();
 assert.equal(review.manifest.publishAuthorized,false);
 assert.equal(review.manifest.liveCalls,0);
 assert.equal(review.manifest.financialWrites,0);
 assert.ok(review.candidate.endsWith('\n'+src));
 assert.throws(()=>prepareSkDualDividendReadReview({base:'unreviewed'}),/exact NAV-corrected/);
 assert.doesNotMatch(src,/getScriptLock|setProperty|deleteProperty|SpreadsheetApp|ScriptApp|Logger|console|doPost|doGet/);
 const pairs=[['034730','KR7034730002',6500,'보통주'],['03473K','KR703473K016','6550.0','기명식 우선주식']];
 const corp='1234567890123', rows=pairs.map(([srtnCd,isinCd,stckGenrDvdnAmt,scrsItmsKcdNm])=>({srtnCd,isinCd,stckGenrDvdnAmt,scrsItmsKcdNm,crno:corp,dvdnBasDt:'20260401',cashDvdnPayDt:'20260424'}));
 const body=(rs,count=rs.length)=>({totalCount:count,items:{item:rs}});
 function run(o={}){
  let released=0, calls=[];
  const payload=(b)=>({response:{header:{resultCode:'00'},body:o.wrongPage?{...b,pageNo:2}:b}});
  const ctx=vm.createContext({LockService:{getUserLock:()=>({tryLock:(n)=>{assert.equal(n,0);return !o.busy},releaseLock:()=>released++})},PropertiesService:{getScriptProperties:()=>({getProperty:k=> (o.altKey?k==='public_dividend_api_key':k==='public_data_api_key')&&!o.noKey?'fixture-secret':null})},UrlFetchApp:{fetch:(addr,opts)=>{
   const u=new URL(addr);assert.equal(u.origin,'https://apis.data.go.kr');assert.equal(opts.method,'get');assert.equal(opts.followRedirects,false);assert.equal(u.searchParams.get('serviceKey'),'fixture-secret');
   assert.equal(u.searchParams.get('resultType'),'json');calls.push(u.pathname);if(o.network)throw Error('fixture-secret');
   let b;
   if(u.pathname.includes('getItemInfo_V2')){
    const n=calls.length-1,[code,isin]=pairs[n];assert.equal(u.searchParams.get('basDt'),'20260401');assert.equal(u.searchParams.get('isinCd'),isin);
    b=body([{srtnCd:'A'+code,isinCd:isin,basDt:'20260401',crno:o.corpConflict&&n===1?'2345678901234':corp}]);
    if(o.badListing&&n===1)b=body([],1);
   } else {
    assert.ok(u.pathname.endsWith('/getDiviInfo_V2'));assert.equal(u.searchParams.get('crno'),corp);assert.equal(u.searchParams.get('numOfRows'),'100');
    const page=Number(u.searchParams.get('pageNo')); if(o.multi){
     const all=Array.from({length:100},(_,i)=>({serial:i,dvdnBasDt:'20210101'}));
     b=page===1?body(all,102):o.repeat?body(all,102):body(rows,102);
    } else b=body(o.rows??rows,o.total);
   }
   return {getResponseCode:()=>o.http||200,getContentText:()=>o.malformed?'not json':JSON.stringify(payload(b))};}}});
  const result=vm.runInContext(src+'\nrunSkDualDividendReadReview()',ctx);
  assert.deepEqual(Object.keys(result),['status','financialWrites']);assert.equal(result.financialWrites,0);
  assert.equal(released,o.busy?0:1);assert.ok(calls.length<=5);
  return {status:result.status,calls:calls.length};
 }
 const checks=[
  [{},'BOTH_MATCH_DISCLOSURE',3],[{busy:true},'BUSY',0],[{noKey:true},'KEY_UNAVAILABLE',0],
  [{network:true},'SOURCE_UNVERIFIED',1],[{malformed:true},'SOURCE_UNVERIFIED',1],
  [{http:429},'LISTING_UNVERIFIED',1],[{corpConflict:true},'LISTING_IDENTITY_CONFLICT',2],
  [{badListing:true},'LISTING_UNVERIFIED',2],[{rows:[]},'TARGET_EVENT_NOT_FOUND',3],
  [{rows:[rows[0]]},'PAIR_NOT_OBSERVED',3],[{rows:[rows[0],{...rows[1],isinCd:''}]},'TARGET_IDENTITY_UNVERIFIED',3],
  [{rows:[rows[0],{...rows[1],srtnCd:rows[0].srtnCd}]},'TARGET_EVENT_CONFLICT',3],
  [{rows:[rows[0],{...rows[1],cashDvdnPayDt:'20260425'}]},'TARGET_EVENT_CONFLICT',3],
  [{rows:[rows[0],{...rows[1],stckGenrDvdnAmt:6500}]},'TARGET_EVENT_CONFLICT',3],
  [{rows:[rows[0],rows[0],rows[1]]},'TARGET_EVENT_CONFLICT',3],
  [{multi:true},'BOTH_MATCH_DISCLOSURE',4],[{multi:true,repeat:true},'DIVIDEND_PAGE_UNVERIFIED',4],
  [{total:301},'DIVIDEND_PAGE_UNVERIFIED',3],[{altKey:true},'BOTH_MATCH_DISCLOSURE',3],[{wrongPage:true},'LISTING_UNVERIFIED',1],
  [{rows:[rows[0],{...rows[1],stckGenrDvdnAmt:0,stckGrdnDvdnAmt:'6,550.0'}]},'BOTH_MATCH_DISCLOSURE',3],
  [{rows:[rows[0],{...rows[1],stckGrdnDvdnAmt:6000}]},'TARGET_EVENT_CONFLICT',3],
  [{rows:[rows[0],{...rows[1],stckGrdnDvdnAmt:'NaN'}]},'TARGET_EVENT_CONFLICT',3],
  [{rows:[{...rows[0],stckGenrDvdnAmt:0,stckGrdnDvdnAmt:6500},rows[1]]},'TARGET_EVENT_CONFLICT',3],
 ];
 for(const [input,status,calls] of checks)assert.deepEqual(run(input),{status,calls});
 console.log('PASS '+checks.length+' mock checks; exact 9.321 prefix compiles; no network, settings changes, sheet, writer, or publication');
}


{
 const prior=makeSkOpsReview();
 const baseline=prepareCloseQueueRelease().candidate;
 const v319=makeSk9319OpsReview({base:baseline});
 assert.equal(v319.manifest.reviewVersion,'9.319');
 assert.equal(v319.manifest.productionSourceChanged,false);
 assert.throws(()=>makeSk9319OpsReview({base:prior.candidate}),/exact approved 9.319/);
 const prefix=v319.candidate.split('\nfunction _runSkDualDividendReadForOperator_() {')[0];
 const reconstructed=prefix.split('\n').filter(line=>!(
   line.includes("e.parameter.action === '"+skOpsAction+"'") ||
   line.includes("params.action === '"+skOpsAction+"'")
 )).join('\n');
 assert.equal(reconstructed,baseline+'\n','every original 9.319 byte preserved after removing two route lines');
 for(const {candidate,manifest} of [prior,v319]) {
 assert.equal(manifest.publishAuthorized,false);
 assert.throws(()=>makeSkOpsReview({base:candidate}),/exact merged/);
 const common={srtnCd:'034730',isinCd:'KR7034730002',stckGenrDvdnAmt:6500,scrsItmsKcdNm:'보통주'};
 const preferred={srtnCd:'03473K',isinCd:'KR703473K016',stckGrdnDvdnAmt:6550,scrsItmsKcdNm:'우선주'};
 const corp='1234567890123', when='20260401', token='mock-access-only', apiKey='mock-fsc-only';
 const op='sk-pair-read-only';
 const now=Date.parse('2026-12-06T11:30:00.000Z');
 const expiry=new Date(now+300000).toISOString();
 const form={action:skOpsAction,operation:op,accessToken:token};
 const deny='SK_DUAL_READ_REVIEW_NOT_AUTHORIZED';
 function execute(o={}) {
  let calls=0,locks=0,writes=0;
  class FakeDate extends Date { static now(){return now;} }
  const blocked=()=>{writes++;throw Error('MUTATION_IN_ISOLATED_TEST');};
  const ctx=vm.createContext({Date:FakeDate,console:{log:blocked,warn:blocked,error:blocked},
   SpreadsheetApp:new Proxy({}, {get:blocked}),DriveApp:new Proxy({}, {get:blocked}),ScriptApp:new Proxy({}, {get:blocked}),
   ContentService:{MimeType:{JSON:'json'},createTextOutput(s){return {text:s,setMimeType(){return this;}};}},
   PropertiesService:{getScriptProperties(){return {getProperty(k){return ({access_token:o.noAuth?'':token,
     public_data_api_key:o.noKey?'':apiKey,sk_dual_read_review_expires_utc:'expiry' in o?o.expiry:expiry})[k]??null;},
     setProperty:blocked,deleteProperty:blocked};}},
   LockService:{getUserLock(){locks++;return {tryLock(){return !o.busy;},releaseLock(){}};},getScriptLock:blocked},
   UrlFetchApp:{fetch(url,opts){
     calls++; const u=new URL(url);
     assert.equal(u.origin,'https://apis.data.go.kr');
     assert.equal(u.searchParams.get('serviceKey'),apiKey);
     assert.equal(opts.method,'get');assert.equal(opts.followRedirects,false);
     let rows=[];
     if(calls<=2){
       const item=[common,preferred][calls-1];
       assert.ok(u.pathname.endsWith('/getItemInfo_V2'));
       assert.equal(u.searchParams.get('isinCd'), item.isinCd);
       assert.equal(u.searchParams.get('basDt'),when);
       rows=[{srtnCd:item.srtnCd,isinCd:item.isinCd,crno:corp,basDt:when}];
     }else{
       assert.ok(u.pathname.endsWith('/getDiviInfo_V2')); assert.equal(u.searchParams.get('crno'),corp);
       rows=(o.missing?[common]:[common,preferred]).map(r=>({...r,crno:corp,dvdnBasDt:when,cashDvdnPayDt:'20260424'}));
     }
     return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({response:{header:{resultCode:'00'},
       body:{pageNo:1,totalCount:rows.length,items:{item:rows}}}})};
    }}});
  vm.runInContext(candidate,ctx,{timeout:5000});
  if(o.projector)ctx._runSkDualDividendReadForOperator_=o.projector;
  const e={queryString:o.query??null,parameter:{action:skOpsAction},postData:{type:o.mime??'application/x-www-form-urlencoded;charset=UTF-8',
   contents:o.raw??new URLSearchParams({...form,...o.params}).toString()}};
  assert.equal(typeof ctx.runSkDualDividendReadReview,'undefined');
  const raw=(o.get?ctx.doGet(e):ctx.doPost(e)).text;
  assert.equal(writes,0);
  assert.ok(!raw.includes(token)&&!raw.includes(apiKey)&&!raw.includes(corp));
  const msg=JSON.parse(raw);
  return [msg.skDualDividendRead?.status??msg.error,calls,locks,Object.keys(msg.skDualDividendRead??{}).sort()];
 }
 const checks=[
  [{},'BOTH_MATCH_DISCLOSURE',3,1],[{missing:true},'PAIR_NOT_OBSERVED',3,1],
  [{noKey:true},'KEY_UNAVAILABLE',0,1],[{busy:true},'BUSY',0,1],
  [{get:true},'SK_DUAL_READ_REVIEW_POST_ONLY',0,0],
  [{params:{accessToken:'incorrect'}},deny,0,0],[{noAuth:true},deny,0,0],
  [{expiry:null},deny,0,0],[{expiry:new Date(now).toISOString()},deny,0,0],
  [{expiry:new Date(now+601000).toISOString()},deny,0,0],[{expiry:'2026-02-30T11:35:00.000Z'},deny,0,0],
  [{query:'accessToken=mock-query-value'},deny,0,0],[{mime:'text/plain'},deny,0,0],[{params:{operation:'other'}},deny,0,0],[{params:{code:'999999'}},deny,0,0],
  [{raw:new URLSearchParams(form)+'&action='+skOpsAction},deny,0,0],
  [{projector:()=>({status:apiKey,financialWrites:0,raw:token})},'SOURCE_UNVERIFIED',0,0]
 ];
 for(const [o,status,calls,locks] of checks) {
  const projected=[deny,'SK_DUAL_READ_REVIEW_POST_ONLY'].includes(status)?[]:['financialWrites','status'];
  assert.deepEqual(execute(o),[status,calls,locks,projected],JSON.stringify(o));
 }
 console.log('PASS '+checks.length+' bounded operator-route cases on '+(manifest.reviewVersion??'9.321')+'; no real credentials, provider, or sheet access');
 }
}

