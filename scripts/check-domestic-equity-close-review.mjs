import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planNhKrxRegularClose,readDomesticHistoricalCloseReview} from './domestic-equity-close-review.mjs';
const a='2026-02-02', b='2026-02-03', c='2026-02-04';
const input={code:'102970',currency:'KRW',market:'ETF',dates:[b,a],asOf:'2026-12-08',sessions:{[a]:'OPEN',[b]:'OPEN',[c]:'CLOSED'}};
const nh=(rows,code='102970')=>({market:'KRX',regularSession:true,daily:true,unadjustedKrxRegularCloseVerified:true,
 body:{Output_0:{iem_cd:code},Output_1:rows}});
const row=(date,price)=>({bsop_date:date.replace(/-/g,''),stck_prpr:price});
const k=(date,p=200)=>({code:input.code,status:'CONFIRMED',source:'KRX_OFFICIAL',priceType:'REGULAR_CLOSE',usedDate:date,price:p});
test('one KRX regular-session by-code date-capped NH request covers requested dates',async()=>{
 const r=await readDomesticHistoricalCloseReview(input,{nhRead:async call=>{
  assert.deepEqual(call,{path:'/krstock/quote/v1/period',parameters:{market_cd:'KRX',iem_cd:'102970',view_main_yn:'Y',gubun:'1',edate:'20260203',array_cnt:'2'}});
  return nh([row(b,'300'),row(a,'200')]);},krxRead(){throw Error('unexpected');}});
 assert.equal(r.nhCalls,1);assert.equal(r.krxCalls,0);assert.equal(r.rows.length,2);
});
test('KRX fallback only requested on the missing exact date',async()=>{
 const r=await readDomesticHistoricalCloseReview(input,{nhRead:()=>nh([row(a,'200')]),krxRead:scope=>{assert.equal(scope.date,b);return k(b);}});
 assert.equal(r.krxCalls,1);assert.deepEqual(r.rows.map(x=>x.source),['NH_REGULAR_CLOSE','KRX_OFFICIAL']);
});
test('daily candle field, code, basis and raw price strictly checked',async()=>{
 for(const body of [nh([row(a,'200')],'005930'),{...nh([row(a,'200')]),unadjustedKrxRegularCloseVerified:false},
   nh([{...row(a,'200'),stck_prpr:undefined,stck_sdpr:'200'}]),nh([row(a,'0.01')])]){
  const r=await readDomesticHistoricalCloseReview(input,{nhRead:()=>body,krxRead:()=>null});
  assert.equal(r.rows.length,0);assert.equal(r.deferred.length,2);
 }
});
test('issuer trade close, NAV and prior day carry cannot silently replace missing quotes',async()=>{
 for(const carry of [{...k(a),source:'ISSUER_PUBLISHED_CLOSE'},{...k(a),source:'FUND_NAV'},{...k(a),source:'KRX_CARRY'},k('2026-01-30')]){
  const r=await readDomesticHistoricalCloseReview(input,{nhRead:()=>nh([]),krxRead:()=>carry});
  assert.equal(r.rows.length,0);
 }
});
test('existing exact KRX close is preserved; incident conflict is blocked',async()=>{
 const r=await readDomesticHistoricalCloseReview(input,{nhRead:()=>nh([row(a,'200'),row(b,'301')]),existingConfirmed:{[a]:k(a),[b]:k(b,300)}});
 assert.equal(r.rows[0].writeNeeded,false);assert.equal(r.rows[0].source,'KRX_OFFICIAL');assert.equal(r.krxCalls,0);
 assert.equal(r.deferred[0].reason,'CONFIRMED_CLOSE_CONFLICT');
});
test('duplicate candle or mismatched row code defers instead of selecting a row',async()=>{
 const r=await readDomesticHistoricalCloseReview(input,{nhRead:()=>({...nh([row(a,'100'),row(a,'200')])}),krxRead:({date})=>k(date)});
 assert.equal(r.deferred[0].reason,'NH_DUPLICATE_OR_IDENTITY_CONFLICT');assert.equal(r.krxCalls,1);
 const v=await readDomesticHistoricalCloseReview(input,{nhRead:()=>nh([{...row(a,'200'),iem_cd:'005930'}]),krxRead:({date})=>k(date)});
 assert.equal(v.deferred[0].reason,'NH_DUPLICATE_OR_IDENTITY_CONFLICT');
});
test('confirmed holidays and unverified sessions do not fetch either provider',async()=>{
 const r=await readDomesticHistoricalCloseReview({...input,dates:[c,b],sessions:{[c]:'CLOSED',[b]:'UNKNOWN'}},{});
 assert.equal(r.nhCalls,0);assert.equal(r.krxCalls,0);assert.deepEqual(r.closed,[c]);assert.equal(r.deferred[0].reason,'SESSION_UNVERIFIED');
});
test('fund NAV, US holdings, open current day and impossible dates stay out of this adapter',()=>{
 for (const x of [{code:'F00001',market:'NAV'},{code:'F00001',market:'ETF'},{market:'NASDAQ',currency:'USD'},{dates:['2026-02-30']},{dates:[input.asOf]}])
  assert.throws(()=>planNhKrxRegularClose({...input,...x}));
});
test('NH error falls back to verified KRX without new vendor route',async()=>{
 const r=await readDomesticHistoricalCloseReview(input,{nhRead:()=>{throw Error('timeout')},krxRead:({date})=>k(date)});
 assert.equal(r.nhReadback,'READ_FAILED');assert.equal(r.rows.length,2);assert.equal(r.krxCalls,2);
});
