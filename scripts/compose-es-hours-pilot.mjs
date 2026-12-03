import assert from 'node:assert/strict';
import {composeGas9314Nh} from './compose-gas9314-nh.mjs';

// Preview only. No action registration, deploy command, or default execution.
export function composeGas9315EsPilot() { return composeEsHoursPilot(composeGas9314Nh()).replaceAll('9.314','9.315'); }
export function composeEsHoursPilot(source=composeGas9314Nh()) {
 const hook="  if (!_nhProxyAuthenticated_(params)) return jsonError('NH_CME_AUTH_REQUIRED');";
 const fn=source.indexOf('function handleGetNhCmeQuoteProbe(params)');
 assert.ok(fn>=0,'existing NH handler missing');
 const tail=source.slice(fn);
 assert.equal(tail.split(hook).length,2,'NH auth check changed');
 return source.slice(0,fn)+tail.replace(hook, hook+String.raw`
  if (params.mode==='es-hours-pilot') return _readEsHoursPilot_(params);
`)+handler;
}
const handler=String.raw`
function _readEsHoursPilot_(params) {
  if (!_nhProxyAuthenticated_(params)) return jsonError('NH_CME_AUTH_REQUIRED');
  if (params.date!==Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd'))
    return jsonError('NH_ES_HOURS_DATE_UNVERIFIED');
  if (params.product!=='ES') return jsonError('NH_ES_HOURS_PRODUCT_DENIED');
  try {
    var c=_nhCredentials_();
    if(!_nhEnabled_()||!c.key||!c.secret)return jsonError('NH_CME_DISABLED');
    var cached=_nhValidTokenRecord_(PropertiesService.getScriptProperties()
      .getProperty('NHPLUG_AUTH_RECORD_V1'),_nhTokenScope_(c));
    if(!cached||!(Number(cached.expiresAt)>Date.now()+60000))
      return jsonError('NH_CME_CACHED_TOKEN_REQUIRED');
    var response=UrlFetchApp.fetch('https://api.nhplug.com:8443/gbfuture/quote/v1/marketOperationInfo',{
      method:'post',contentType:'application/json; charset=UTF-8',headers:{Authorization:'Bearer '+cached.token},
      followRedirects:false,muteHttpExceptions:true,
      payload:JSON.stringify({Input_0:{fdv_excg_cd:'CME',fdv_pdt_cd:'ES'}})
    });
    if(response.getResponseCode()!==200)return jsonError('NH_ES_HOURS_HTTP_UNVERIFIED');
    var raw=response.getContentText();
    if(typeof raw!=='string'||raw.length>65536)return jsonError('NH_ES_HOURS_RESPONSE_UNVERIFIED');
    var body=JSON.parse(raw);
    if(!body||!Array.isArray(body.Output_0)||body.Output_0.length>30)
      return jsonError('NH_ES_HOURS_RESPONSE_UNVERIFIED');
    // Require a known success code when present. Unknown non-empty codes do not certify a sample.
    var codes=[body.rsp_cd,body.message&&body.message.rsp_cd].filter(function(v){return v!=null&&v!=='';});
    if(codes.some(function(v){return v!=='00000';}))return jsonError('NH_ES_HOURS_BUSINESS_UNVERIFIED');
    var rows=body.Output_0.filter(function(x){return x&&x.fdv_excg_cd==='CME'&&x.fdv_pdt_cd==='ES';});
    if(rows.length!==1)return jsonError('NH_ES_HOURS_IDENTITY_UNVERIFIED');
    var r=rows[0];
    function normalizedClock(value) {
      if(typeof value!=='string'||! /^(?:\d{4}|\d{6}|\d{2}:\d{2}(?::\d{2})?)$/.test(value.trim())) return null;
      var s=value.trim().replace(/:/g,'')+'00';
      s=s.slice(0,6);
      return /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(s)?s:null;
    }
    var open=normalizedClock(r.mpn_lcl_hur),close=normalizedClock(r.mls_lcl_hur);
    if(!open||!close)return jsonError('NH_ES_HOURS_CLOCK_FORMAT_UNVERIFIED');
    return jsonOk({sampleState:'NH_ES_HOURS_SAMPLE',provider:'NH',mode:'es-hours-pilot',product:'ES',
      date:params.date,openLocal:open,closeLocal:close,dst:r.smi_yn==='Y'||r.smi_yn==='N'?r.smi_yn:null,
      readOnly:true,requestCount:1,tokenIssued:false,financialWrites:0,sessionVerified:false});
  } catch(ignore) { return jsonError('NH_ES_HOURS_RESPONSE_UNVERIFIED'); }
}
`;


// Keep the reviewed 9.315 source byte-exact; 9.316 changes only the ES response gate.
const previousEsResponseGate = String.raw`    // Require a known success code when present. Unknown non-empty codes do not certify a sample.
    var codes=[body.rsp_cd,body.message&&body.message.rsp_cd].filter(function(v){return v!=null&&v!=='';});
    if(codes.some(function(v){return v!=='00000';}))return jsonError('NH_ES_HOURS_BUSINESS_UNVERIFIED');
`;
const verifiedEsResponseGate = String.raw`    // NH: HTTP 200 and one numeric code are not sufficient to approve data.
    var codes=[body.rsp_cd,body.message&&body.message.rsp_cd].filter(function(v){return v!=null&&v!=='';});
    var msgs=[body.rsp_msg,body.message&&body.message.rsp_msg].filter(function(v){return v!=null&&v!=='';});
    var validMessages=msgs.length>0&&msgs.every(function(v){
      return typeof v==='string'&&/^(정상처리되었습니다|정상조회되었습니다|정상적으로처리되었습니다|조회가완료되었습니다|조회완료|조회성공|정상처리)[.!。]?$/.test(v.replace(/\s/g,''));
    });
    if(codes.some(function(v){return typeof v!=='string'||/^IGW/i.test(v);})||!validMessages)
      return jsonError('NH_ES_HOURS_BUSINESS_UNVERIFIED');
`;
export function composeGas9316EsResponse() {
 const prior=composeGas9315EsPilot();
 assert.equal(prior.split(previousEsResponseGate).length,2,'ES response gate changed');
 const upgraded=prior.replace(previousEsResponseGate,verifiedEsResponseGate).replaceAll('9.315','9.316');
 assert.notEqual(upgraded,prior);
 return upgraded;
}
