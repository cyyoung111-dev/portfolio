// Review fixture only. No production binding is provided or inferred.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {composePcMobilePartialProofReview} from './compose-pc-mobile-partial-proof-review.mjs';

const PROTOCOL='portfolio-isolated-read-v1', DEPLOYMENT_KEY=/^[a-z0-9][a-z0-9-]{7,62}$/;
function once(s,key,replacement){
  assert.equal(s.split(key).length,2,'candidate anchor drift: '+key.slice(0,70));
  return s.replace(key,()=>replacement);
}
function bindingOnly(b) {
  if(b===null)return null;
  assert.ok(b&&Object.keys(b).sort().join(',')==='endpoint,key,origin,workbook,writer');
  assert.match(b.key,DEPLOYMENT_KEY);
  assert.match(b.workbook,/^[A-Za-z0-9_-]{8,120}$/);
  const read=new URL(b.endpoint), writer=new URL(b.writer);
  assert.ok(read.protocol==='https:'&&read.origin===b.origin&&read.origin!==writer.origin);
  assert.ok(!read.port&&!read.username&&!read.password&&!read.search&&!read.hash);
  assert.ok(read.href===b.endpoint&&read.pathname===('/portfolio/read/'+b.key));
  assert.ok(writer.protocol==='https:'&&!writer.username&&!writer.password&&!writer.search&&!writer.hash&&writer.href===b.writer);
  return {endpoint:read.href,key:b.key,writer:writer.href,workbook:b.workbook};
}
const allowlist={
  readStoredPriceLookup:['date'],
  readPortfolioLedgerDigest:['expectedDigest','projection'],
  getPortfolioSyncReceipt:['data','rebuildFrom','explicitEmpty','tradeLedgerProtocolVersion','intents',
    'expectedLedgerRevision','kind','operationId','includePartialReason']
};
export function composePcMobileRouteIsolationReview({binding=null,base=composePcMobilePartialProofReview()}={}) {
  assert.equal(gitBlob(base.candidate),'8c77dbcaa3578affe96020cd05ba032ea2b77599');
  const pin=bindingOnly(binding);
  const literal=JSON.stringify(pin && {endpoint:pin.endpoint,key:pin.key,writer:pin.writer});
  const allow=JSON.stringify(allowlist);
  let gas=once(base.candidate,'function doGet(e) {','function _pcLegacyGetInactive_(e) {');
  gas=once(gas,'function doPost(e) {','function _pcLegacyPostInactive_(e) {');
  const workbookStart=gas.indexOf('function getss() {');
  const workbookEnd=gas.indexOf('\n}',workbookStart)+2;
  assert.ok(workbookStart>=0&&workbookEnd>workbookStart,'missing workbook resolver');
  gas=once(gas,gas.slice(workbookStart,workbookEnd),`function getss() {
  var workbookId=${JSON.stringify(pin?.workbook??null)};
  if (!workbookId) throw Error('READ_ROUTE_UNAVAILABLE');
  var workbook=SpreadsheetApp.openById(workbookId);
  if (!workbook || workbook.getId()!==workbookId) throw Error('READ_ROUTE_UNAVAILABLE');
  return workbook;
}`);
  gas+=`
function _pcIsolatedReadReply_(value){
  value.routeProtocol=${JSON.stringify(PROTOCOL)};
  value.deploymentKey=${JSON.stringify(pin?.key??null)};
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e){
  var p=e&&e.parameters, key=${JSON.stringify(pin?.key??null)};
  if(!key||!p||Object.keys(p).length!==2
    ||!Array.isArray(p.action)||p.action.length!==1||p.action[0]!=='capabilities'
    ||!Array.isArray(p.deploymentKey)||p.deploymentKey.length!==1||p.deploymentKey[0]!==key)
    return _pcIsolatedReadReply_({status:'error',errorCode:'READ_ROUTE_UNAVAILABLE'});
  return _pcIsolatedReadReply_({status:'ok',available:true,priceReadProtocol:'portfolio-stored-price-read-v1',
    receiptReasonAvailable:true,holdingsReceiptAvailable:true,ledgerProofAvailable:true});
}
function doPost(e){
  var key=${JSON.stringify(pin?.key??null)};
  function fail(code){return _pcIsolatedReadReply_({status:'error',errorCode:code});}
  if(!key)return fail('READ_ROUTE_UNAVAILABLE');
  var raw=e&&e.postData&&e.postData.contents;
  if(typeof raw!=='string'||!raw||raw.length>800000)return fail('INVALID_REQUEST');
  var p=Object.create(null);
  try{
    for(var part of raw.split('&')) {
      var i=part.indexOf('=');
      if(i<1)return fail('INVALID_REQUEST');
      var field=decodeURIComponent(part.slice(0,i).replace(/\\+/g,' '));
      if(Object.prototype.hasOwnProperty.call(p,field))return fail('INVALID_REQUEST');
      p[field]=decodeURIComponent(part.slice(i+1).replace(/\\+/g,' '));
    }
  }catch(_){return fail('INVALID_REQUEST');}
  if(p.deploymentKey!==key)return fail('READ_ROUTE_UNAVAILABLE');
  delete p.deploymentKey;
  var rules=${allow};
  if(!Object.prototype.hasOwnProperty.call(rules,p.action)||!p.accessToken
    ||Object.keys(p).some(function(k){return k!=='action'&&k!=='accessToken'&&rules[p.action].indexOf(k)===-1;}))
    return fail('INVALID_REQUEST');
  try{
    var result;
    if(p.action==='readStoredPriceLookup')result=_storedPriceReadOnly_(p,false);
    else if(p.action==='readPortfolioLedgerDigest')result=_pcReadLedgerDigestOnly_(p,false);
    else if(p.action==='getPortfolioSyncReceipt'&&p.includePartialReason==='1'
      &&['syncTradesV2','syncTrades','syncHoldings'].indexOf(p.kind)!==-1)result=_pcReadReceiptReasonOnly_(p);
    else return fail('INVALID_REQUEST');
    return _pcIsolatedReadReply_(JSON.parse(result.getContent()));
  }catch(_){return fail('READ_ROUTE_UNAVAILABLE');}
}
`;
  const browser=`
const _portfolioIsolatedReadPin=Object.freeze(${literal}||{});
let _portfolioStoredPriceDisplay=null;
function _portfolioReadPin_(opts){
  const pin=_portfolioIsolatedReadPin;
  if(!pin.endpoint||!opts||opts.targetUrl!==pin.writer||!opts.stillCurrent?.()
    ||!isGsheetConnectionCurrent(pin.writer,opts.generation)||document.hidden)return null;
  return pin;
}
async function _portfolioReadTransport_(action, fields, opts) {
  const pin=_portfolioReadPin_(opts);
  if(!pin)return {status:'error',errorCode:'READ_UNSUPPORTED'};
  const query=new URLSearchParams({action,deploymentKey:pin.key});
  let url=pin.endpoint;
  const fetchOptions={cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'};
  if(action==='capabilities'){ url+='?'+query.toString(); }
  else{
    const rules=${allow};
    if(!Object.hasOwn(rules,action)||!fields||Object.keys(fields).some(k=>!rules[action].includes(k)))
      return {status:'error',errorCode:'INVALID_REQUEST'};
    const token=opts.accessTokenOverride||getGsheetAccessToken();
    if(!token)return {status:'error',errorCode:'AUTH_REQUIRED'};
    query.set('accessToken',token);
    for(const [key,value] of Object.entries(fields))if(value!==undefined&&value!==null&&value!=='')query.set(key,String(value));
    Object.assign(fetchOptions,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:query.toString()});
  }
  const response=await requestJsonWithPolicy(url,{action,
    timeoutMs:action==='capabilities'?7000:16000,retry:0,preserveError:true,waitForBody:true,fetchOptions});
  if(_portfolioReadPin_(opts)!==pin)return {status:'error',errorCode:'READ_UNAVAILABLE'};
  if(response?.routeProtocol!==${JSON.stringify(PROTOCOL)}||response.deploymentKey!==pin.key)
    return {status:'error',errorCode:response?.errorCode==='CLIENT_TIMEOUT'?'CLIENT_TIMEOUT':'READ_UNSUPPORTED'};
  return response;
}
`;
  let webPrice=once(base.webPrice,'async function _readServerStoredPriceLookup(date, stillCurrent, targetUrl, generation) {',
    browser+'\nasync function _readServerStoredPriceLookup(date, stillCurrent, targetUrl, generation) {');
  webPrice=once(webPrice,`  const options = {targetUrl,generation,retry:0,preserveError:true,waitForBody:true};
  const marker = await requestJsonWithPolicy(
    buildGsheetActionUrl('getWriterGateStatus',{storedPriceRead:'1'},targetUrl),
    {...options,action:'storedPriceCapability',timeoutMs:7000,fetchOptions:{cache:'no-store'}});`,
    `  const options={targetUrl,generation,stillCurrent,accessTokenOverride:token};
  const marker=await _portfolioReadTransport_('capabilities',null,options);`);
  webPrice=once(webPrice,`  const data = await requestGsheetFormJson('readStoredPriceLookup',{date},
    {...options,timeoutMs:16000,accessTokenOverride:token});`,
    `  const data=await _portfolioReadTransport_('readStoredPriceLookup',{date},options);`);
  webPrice=once(webPrice,`  const count = result.rows.length;`,
    `  _portfolioStoredPriceDisplay={target,generation,epoch,date:selectedDate};
  const count = result.rows.length;`);
  webPrice=once(webPrice,`  if (_needsServerOnlyPriceLookup()) {
    const reason = typeof getGsheetSettingsLoadFailure`,
    `  if (_needsServerOnlyPriceLookup()) {
    const shown=_portfolioStoredPriceDisplay;
    // A late startup warning must not replace a verified explicit read for this view.
    if (shown?.date===dateStr && shown.epoch===restoreEpoch
        && isGsheetConnectionCurrent(shown.target,shown.generation)) return 'SKIPPED';
    const reason = typeof getGsheetSettingsLoadFailure`);
  let webReceipt=once(base.webReceipt,`    const opts={targetUrl:target,generation,timeoutMs:16000,retry:0,preserveError:true,waitForBody:true};
    const marker=await requestJsonWithPolicy(
      buildGsheetActionUrl('getWriterGateStatus',{storedPriceRead:'1'},target),
      {...opts,action:'partialPriceProofCapability',timeoutMs:7000,fetchOptions:{cache:'no-store'}});`,
    `    const opts={targetUrl:target,generation,stillCurrent:stable,accessTokenOverride:token};
    const marker=await _portfolioReadTransport_('capabilities',null,opts);`);
  webReceipt=once(webReceipt,"const p=await requestGsheetFormJson('readPortfolioLedgerDigest'", "const p=await _portfolioReadTransport_('readPortfolioLedgerDigest'");
  webReceipt=once(webReceipt,"const p=await requestGsheetFormJson('getPortfolioSyncReceipt'", "const p=await _portfolioReadTransport_('getPortfolioSyncReceipt'");
  webReceipt=once(webReceipt,`  const marker = await requestJsonWithPolicy(
    buildGsheetActionUrl('getWriterGateStatus', {storedPriceRead:'1'}, target),
    {targetUrl:target, generation, timeoutMs:7000, retry:0, preserveError:true, waitForBody:true,
      action:'receiptReadCapability', fetchOptions:{cache:'no-store'}});`,
    `  const currentRead=()=>!document.hidden&&_gsSettingsLoadEpoch===epoch
    &&document.getElementById('portfolioReceiptDiagnosis')===status
    &&isGsheetConnectionCurrent(target,generation);
  const readOptions={targetUrl:target,generation,stillCurrent:currentRead,accessTokenOverride:getGsheetAccessToken()};
  const marker=await _portfolioReadTransport_('capabilities',null,readOptions);`);
  webReceipt=once(webReceipt,"const response = await requestGsheetFormJson('getPortfolioSyncReceipt', {",
    "const response = await _portfolioReadTransport_('getPortfolioSyncReceipt', {");
  webReceipt=once(webReceipt,"}, {targetUrl:target, generation, timeoutMs:15000, retry:0, preserveError:true});",
    "}, {...readOptions,stillCurrent:()=>currentRead()&&unchanged()});");
  new vm.Script(gas);new vm.Script(webPrice);new vm.Script(webReceipt);
  return {gas,webPrice,webReceipt,bindingConfigured:!!pin,reviewOnly:true,deployAuthorized:false};
}
