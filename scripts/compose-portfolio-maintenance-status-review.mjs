import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

// Offline review only. The authentication and status renderer remain the
// same v376 implementation used by its existing GET probe.
export function composePortfolioMaintenanceStatus(base) {
  assert.equal(createHash('sha256').update(base).digest('hex'),
    '34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe');
  const needle = "function doPost(e) {\n";
  assert.equal(base.split(needle).length, 2);
  const route = String.raw`  // Read only, before write admission. Access token stays in the form body.
  if(e && e.postData) {
    var body=e.postData.contents, mime=String(e.postData.type||'');
    if(typeof body==='string' && body.length<=2048 && /^application\/x-www-form-urlencoded(?:;|$)/i.test(mime)) {
      var fields=body.split('&'), statusParams=null, valid=true;
      if(fields.length===2) {
        statusParams={};
        try {
          fields.forEach(function(part){
            var sep=part.indexOf('=');
            var key=part.slice(0,sep);
            if(sep<=0 || (key!=='action' && key!=='accessToken') ||
               Object.prototype.hasOwnProperty.call(statusParams,key)) {valid=false;return;}
            statusParams[key]=decodeURIComponent(part.slice(sep+1).replace(/\+/g,' '));
          });
        } catch(error) {valid=false;}
        if(valid && statusParams.action==='getWriterGateStatus' &&
           typeof statusParams.accessToken==='string' && statusParams.accessToken &&
           String(PropertiesService.getScriptProperties().getProperty('access_token')||'').trim())
          return _issue507GateStatusRequest_(statusParams);
      }
    }
  }
`;
  const source=base.replace(needle,()=>needle+route);
  new vm.Script(source);
  return {source,reviewOnly:true,deployAuthorized:false,financialWrites:0};
}
