import assert from 'node:assert/strict';

const TABLE = '731Y001', ITEM = '0000001', METHOD = 'MAR_2026';
export const HEADER = ['날짜','통화','환율'];
const dateOnly = d => typeof d === 'string' && /^2026-\d{2}-\d{2}$/.test(d) &&
  !Number.isNaN(Date.parse(d+'T00:00:00Z')) && new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const prev = d => new Date(Date.parse(d+'T00:00:00Z')-86400000).toISOString().slice(0,10);
export function readiness({target,market,fixings,source='READY',krPrice,usPrice,hasUsd=true}){
  const stop=(status,extra={})=>({status,ready:false,write:false,...extra});
  if(!dateOnly(target))return stop('DATE_INVALID_OR_OUT_OF_SCOPE');
  if(krPrice!==true || (hasUsd && usPrice!==true))
    return stop('MARKET_PRICE_UNVERIFIED');
  if(!hasUsd)return {status:'KR_ONLY',ready:true,write:false};
  if(source!=='READY')return stop(source==='PENDING'?'FX_PUBLICATION_PENDING':'FX_SOURCE_UNVERIFIED');
  if(!market || !Array.isArray(fixings))return stop('FX_SOURCE_INVALID');
  let date=target, days=0;
  while(dateOnly(date) && market[date]==='CLOSED' && days<10){
    if(fixings.some(r=>r?.date===date))return stop('FX_CALENDAR_CONFLICT');
    date=prev(date); days++;
  }
  if(!dateOnly(date) || market[date]!=='OPEN')return stop('FX_CALENDAR_UNVERIFIED');
  const exact=fixings.filter(r=>r?.date===date);
  if(exact.length!==1)return stop(exact.length?'FX_DUPLICATE':'FX_EXACT_FIXING_MISSING');
  const r=exact[0];
  if(r.currency!=='USD' || r.unit!=='KRW_PER_USD' || r.method!==METHOD ||
    r.table!==TABLE || r.item!==ITEM || !Number.isFinite(r.rate) || r.rate<10 || r.rate>10000)
    return stop('FX_FIXING_INVALID');
  return {status:days?'FX_CLOSED_CARRY':'FX_EXACT',ready:true,write:false,sourceDate:date,
    rate:r.rate,previewRow:days?null:[date,'USD',r.rate]};
}

export function selfTest(){
  const d='2026-12-03', r={date:d,currency:'USD',unit:'KRW_PER_USD',method:METHOD,table:TABLE,item:ITEM,rate:1326.1};
  const a={target:d,market:{[d]:'OPEN'},fixings:[r],krPrice:true,usPrice:true};
  assert.deepEqual(readiness(a),{status:'FX_EXACT',ready:true,write:false,sourceDate:d,rate:1326.1,previewRow:[d,'USD',1326.1]});
  assert.equal(readiness({...a,krPrice:false}).status,'MARKET_PRICE_UNVERIFIED');
  assert.equal(readiness({...a,usPrice:false}).status,'MARKET_PRICE_UNVERIFIED');
  assert.equal(readiness({...a,hasUsd:false,usPrice:false,fixings:null}).status,'KR_ONLY');
  assert.equal(readiness({...a,source:'PENDING'}).status,'FX_PUBLICATION_PENDING');
  assert.equal(readiness({...a,source:'UNAVAILABLE'}).status,'FX_SOURCE_UNVERIFIED');
  assert.equal(readiness({...a,fixings:[{...r,date:'2026-12-02'}]}).status,'FX_EXACT_FIXING_MISSING');
  assert.equal(readiness({...a,fixings:[{...r,date:'2026-12-04'}]}).status,'FX_EXACT_FIXING_MISSING');
  assert.equal(readiness({...a,market:{}}).status,'FX_CALENDAR_UNVERIFIED');
  assert.equal(readiness({...a,fixings:[r,{...r,rate:1326.2}]}).status,'FX_DUPLICATE');
  assert.equal(readiness({...a,fixings:[{...r,method:'SEOUL_CLOSE'}]}).status,'FX_FIXING_INVALID');
  assert.equal(readiness({...a,target:'2026-02-31'}).status,'DATE_INVALID_OR_OUT_OF_SCOPE');
  assert.equal(readiness({...a,fixings:[{...r,unit:'USD_PER_KRW'}]}).status,'FX_FIXING_INVALID');
  const c={...a,target:'2026-12-06',market:{'2026-12-06':'CLOSED','2026-12-05':'CLOSED','2026-12-04':'OPEN'},
    fixings:[{...r,date:'2026-12-04'}]};
  assert.deepEqual(readiness(c),{status:'FX_CLOSED_CARRY',ready:true,write:false,sourceDate:'2026-12-04',rate:1326.1,previewRow:null});
  assert.equal(readiness({...c,fixings:[]}).status,'FX_EXACT_FIXING_MISSING');
  assert.equal(readiness({...c,fixings:[...c.fixings,{...r,date:'2026-12-05'}]}).status,'FX_CALENDAR_CONFLICT');
}
selfTest();
console.log('USD FX readiness: 16 checks PASS; no writes');
