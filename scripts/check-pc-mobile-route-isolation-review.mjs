import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {composePcMobilePartialProofReview} from './compose-pc-mobile-partial-proof-review.mjs';
import {composePcMobileRouteIsolationReview as build} from './compose-pc-mobile-route-isolation-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';
const base=composePcMobilePartialProofReview();
const pin={key:'isolated-fixture-377',origin:'https://reader.invalid',
  endpoint:'https://reader.invalid/portfolio/read/isolated-fixture-377',writer:'https://writer.invalid/exec'};
const cfg=build({binding:pin,base}), unconfigured=build({base});
assert.throws(()=>assertGasReleaseReady(cfg.gas),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
for(const bad of [
  {...pin,endpoint:pin.writer}, {...pin,endpoint:pin.endpoint+'?to=writer'}, {...pin,endpoint:pin.endpoint+'#x'},
  {...pin,origin:'https://wrong.invalid'}, {...pin,endpoint:pin.endpoint.replace('https:','http:')},
  {...pin,key:'../escape'}, {...pin,writer:pin.endpoint},
])assert.throws(()=>build({binding:bad,base}));

function rig(flags={},bundle=cfg){
  const calls=[], token='synthetic-access-token';
  let financeReads=0, writerAdmissions=0, current=true, active=true;
  const ctx=vm.createContext({
    Logger:{log(){}},Utilities:{formatDate:()=>day,DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()]},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>({getProperty(k){
      if(k==='access_token')return token;
      if(k==='issue507_writer_gate_v1')return JSON.stringify({releaseId:ctx.ISSUE507_GATE_RELEASE_ID,
        mode:'OPEN',active:{},completed:[],finished:1,barrierAt:1});
      return null;
    },setProperty(){assert.fail('property write');},deleteProperty(){assert.fail('property delete');}})},
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getId:()=>'fixture-workbook',getSheetByName(n){
      const table=n===ctx.CONFIG.SHEET_HOLD?[['005930','Fixture',2,'',1,'주식','None']]
        :n===ctx.CONFIG.SHEET_PH?[['2026-12-07','005930','Fixture',42500,'']]:null;
      assert.ok(table,'unexpected sheet');
      return {getLastRow:()=>2,getLastColumn:()=>table[0].length,getRange:()=>({
        getValues(){financeReads++;return structuredClone(table);},setValues(){assert.fail('sheet write');}
      })};
    }})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:s=>({setMimeType:()=>
      Object.defineProperty(JSON.parse(s),'getContent',{value:()=>s})})}
  });
  vm.runInContext(bundle.gas,ctx);
  ctx._issue507GateInvoke_=()=>{writerAdmissions++;throw Error('writer');};
  const old=vm.createContext({});vm.runInContext(base.rollback,old);
  old._issue507GateInvoke_=()=>{writerAdmissions++;return {status:'stopped'};};
  // The fixture gateway is separately pinned, disabled on rollback rather than forwarding to the ordinary writer URL.
  const network=async (url,o)=>{
    const u=new URL(url);
    calls.push({u,method:o.fetchOptions.method||'GET'});
    assert.equal(u.origin,pin.origin);
    assert.equal(u.pathname,new URL(pin.endpoint).pathname);
    assert.equal(o.retry,0);
    assert.equal(o.fetchOptions.redirect,'error');
    assert.equal(o.fetchOptions.credentials,'omit');
    assert.equal(o.fetchOptions.cache,'no-store');
    assert.ok(!url.includes(token));
    if(!active)return {status:'error',errorCode:'HTTP_403'};
    if(flags.redirect&&o.fetchOptions.method==='POST'){
      // Equivalent fetch('redirect:error') transport result from a hostile or misconfigured redirect.
      return {status:'error',errorCode:'SERVER_ERROR'};
    }
    if(o.fetchOptions.method==='POST')return ctx.doPost({postData:{contents:o.fetchOptions.body}});
    const r=ctx.doGet({parameters:Object.fromEntries([...u.searchParams].map(([k,v])=>[k,[v]]))});
    if(flags.wrongResponsePin)r.deploymentKey='stale-key-376';
    if(flags.rollbackAfterMarker)active=false;
    if(flags.changeAfterMarker)current=false;
    return r;
  };
  const browser=vm.createContext({URLSearchParams,document:{hidden:!!flags.hidden},getGsheetAccessToken:()=>flags.noToken?'':token,
    getDateStr:()=>day,requestJsonWithPolicy:network,isGsheetConnectionCurrent:(u,g)=>current&&u===pin.writer&&g===1});
  const p=bundle.webPrice;
  vm.runInContext(p.slice(p.indexOf('const _portfolioIsolatedReadPin'),p.indexOf('async function _showServerStoredPriceLookup')),browser);
  return {
    ctx,old,calls, stats:()=>[financeReads,writerAdmissions],
    post:(obj,body)=>ctx.doPost({postData:{contents:body??new URLSearchParams({
      action:'readStoredPriceLookup',date:day,accessToken:token,deploymentKey:pin.key,...obj}).toString()}}),
    price:()=>browser._readServerStoredPriceLookup(day,()=>true,flags.otherWriter?'https://other.invalid/exec':pin.writer,1)
  };
}
const day='2026-12-08';
let cases=7; // malformed compile-time bindings above
function count(){cases++;}
for(const profile of ['PC','mobile']){
  const q=rig();
  const r=await q.price();
  assert.equal(r.rows[0].price,42500,profile);
  assert.equal(q.calls.length,2);
  assert.equal(q.stats()[1],0);
  count();
}
for(const [flags,expectedMethod] of [[{rollbackAfterMarker:true},2],[{redirect:true},2],
  [{wrongResponsePin:true},1],[{changeAfterMarker:true},1],[{hidden:true},0],[{noToken:true},0],[{otherWriter:true},0]]){
  const q=rig(flags);assert.ok(!(await q.price())?.rows);
  assert.equal(q.calls.length,expectedMethod,JSON.stringify(flags));
  assert.deepEqual(q.stats(),[0,0]);count();
}
{
  const q=rig({},unconfigured);
  assert.equal((await q.price()).errorCode,'READ_UNSUPPORTED');
  assert.equal(q.post({}).errorCode,'READ_ROUTE_UNAVAILABLE');assert.equal(q.calls.length,0);count();
}
{
  const q=rig();
  for(const [body,code] of [
    [{action:'syncTradesV2'},'INVALID_REQUEST'],[{action:'getTrades'},'INVALID_REQUEST'],
    [{action:'saveSettings'},'INVALID_REQUEST'],[{action:'__proto__'},'INVALID_REQUEST'],
    [{action:'getPortfolioSyncReceipt',kind:'syncTradesV2'},'INVALID_REQUEST'],
    [{action:'getPortfolioSyncReceipt',kind:'syncTradesV2',includePartialReason:'0'},'INVALID_REQUEST'],
    [{action:'getPortfolioSyncReceipt',kind:'unexpected',includePartialReason:'1'},'INVALID_REQUEST'],
    [{deploymentKey:'old-key-376'},'READ_ROUTE_UNAVAILABLE'],[{accessToken:''},'INVALID_REQUEST'],
    [{accessToken:'wrong'},'AUTH_REQUIRED'],[{unexpected:'1'},'INVALID_REQUEST']
  ]){assert.equal(q.post(body).errorCode,code,JSON.stringify(body));count();}
  assert.equal(q.post(null,'action=one&ac%74ion=two').errorCode,'INVALID_REQUEST');count();
  assert.equal(q.post(null,'action=%Z0&a=b').errorCode,'INVALID_REQUEST');count();
  assert.equal(q.ctx.doGet({parameters:{action:['readStoredPriceLookup'],deploymentKey:[pin.key]}}).errorCode,'READ_ROUTE_UNAVAILABLE');count();
  assert.deepEqual(q.stats(),[0,0]);
}
for(const [start,end] of [['async function previewPartialPortfolioStoredPricesReadOnly()','async function diagnosePortfolioReceiptsReadOnly()'],
  ['async function diagnosePortfolioReceiptsReadOnly()','let _pcFailedTradeReceiptRepairBusy=']]){
  const s=cfg.webReceipt.slice(cfg.webReceipt.indexOf(start),cfg.webReceipt.indexOf(end));
  assert.match(s,/_portfolioReadTransport_/);assert.doesNotMatch(s,/requestGsheetFormJson|requestGsheetActionJson|buildGsheetActionUrl/);count();
}
console.log('PC_MOBILE_ISOLATED_ROUTE_PASS cases='+cases+' writerAdmissions=0 liveCalls=0 hostedGatewayVerified=false');
