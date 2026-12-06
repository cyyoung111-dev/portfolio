import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareSkDualDividendReadReview,SK_REVIEW_GAS as src} from './prepare-sk-dual-dividend-gas-review.mjs';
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
