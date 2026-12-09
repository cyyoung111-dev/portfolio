import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';
import {exactSnapshotOwnerOps} from './snapshot-storage-cutover-review.mjs';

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

// Exact live metadata pins from the independent published/editor read-back.
// Local fixtures may supply their own pins only in review, never deployment.
const manifestPins=Object.freeze({
  published:'d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242',
  editor:'f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed'
});
function exactFiles(files,allowEditorHelper=false) {
  assert.ok(Array.isArray(files),'invalid bundle');
  const owner=exactSnapshotOwnerOps(files);
  assert.ok(!owner||allowEditorHelper,'owner helper must not be published');
  const core=files.filter(x=>x!==owner);
  assert.equal(core.length,2,'expected only bound server and manifest');
  const manifest=core.find(x=>x?.type==='JSON'&&x.name==='appsscript');
  const server=core.find(x=>x?.type==='SERVER_JS'&&typeof x.name==='string'&&x.name!=='appsscript');
  assert.ok(manifest&&server&&typeof manifest.source==='string'&&typeof server.source==='string','invalid bundle');
  return {manifest,server,owner};
}
export function planMaintenanceStatusCutover({published,editor,previousVersion,pins=manifestPins}={}) {
  assert.equal(previousVersion,376,'unexpected predecessor');
  const p=exactFiles(published),e=exactFiles(editor,true);
  assert.equal(p.server.name,e.server.name,'server file changed');
  assert.equal(p.server.source.replace(/\r\n/g,'\n'),e.server.source.replace(/\r\n/g,'\n'),'editor code differs');
  assert.equal(fingerprintCanonicalManifest(p.manifest.source),pins.published,'published manifest changed');
  assert.equal(fingerprintCanonicalManifest(e.manifest.source),pins.editor,'editor manifest changed');
  const code=composePortfolioMaintenanceStatus(p.server.source.replace(/\r\n/g,'\n')).source;
  const stage=published.map(x=>({name:x.name,type:x.type,source:x.type==='SERVER_JS'?code:x.source}));
  const restore=editor.map(x=>({name:x.name,type:x.type,source:x.source}));
  return {stage,restore,previousVersion,reviewOnly:true,deployAuthorized:false};
}
export function verifyMaintenanceStatusCutover(plan,{newVersion,captured,editorAfter,publishedVersion}={}) {
  try{
    const same=(a,b,allowEditorHelper=false)=>{
      const x=exactFiles(a,allowEditorHelper),y=exactFiles(b,allowEditorHelper);
      return x.manifest.source===y.manifest.source&&x.server.name===y.server.name&&
        x.server.source===y.server.source&&(x.owner?.source??null)===(y.owner?.source??null);
    };
    return Number.isSafeInteger(newVersion)&&newVersion>plan.previousVersion&&publishedVersion===plan.previousVersion&&
      same(plan.stage,captured)&&same(plan.restore,editorAfter,true);
  }catch{return false;}
}
