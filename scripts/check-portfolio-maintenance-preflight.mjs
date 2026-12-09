import assert from 'node:assert/strict';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composePortfolioMaintenanceStatus} from './compose-portfolio-maintenance-status-review.mjs';
import {preflightMaintenanceStatus} from './preflight-portfolio-maintenance-status.mjs';
const repo='cyyoung111-dev/portfolio',id='fixture_script_000001',deploy='fixture_deployment_002';
const url='https://script.google.com/macros/s/'+deploy+'/exec';
const env={GITHUB_REPOSITORY:repo,GITHUB_WORKFLOW_REF:repo+'/.github/workflows/gas-maintenance-status-preflight.yml@refs/heads/main',
  GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'a'.repeat(40),
  GAS_SCRIPT_ID:id,GAS_DEPLOYMENT_ID:deploy,GAS_WEB_APP_URL:url,CLASPRC_JSON:'fixture'};
const src=composePortfolioMaintenanceStatus(prepareCloseQueueRelease().candidate).source;
const routes=[];
function fixture(ops={}){
 let reads=0,mainChecks=0;const mutations=[];
 const config={scriptId:id,versionNumber:376,manifestFileName:'appsscript'};
 const root='https://script.googleapis.com/v1/projects/'+id+'/';
 const fetchImpl=async(h,o)=>{
  routes.push(h);if(o.method!=='GET')mutations.push(o.method);
  assert.equal(o.redirect,'error');assert.equal(o.headers.authorization,'Bearer fixture-token');
  assert.ok(h.startsWith(root));
  const route=h.slice(root.length);
  if(route==='deployments/'+deploy){
   reads++;
   if(ops.deployHttp&&(ops.alwaysFail||reads===1))return {ok:false,status:ops.deployHttp};
   return {ok:!ops.apiDenied,json:async()=>({deploymentId:deploy,deploymentConfig:{...config,versionNumber:ops.wrongVersion||(ops.move&&reads===2)?377:376},
     entryPoints:[{entryPointType:'WEB_APP',webApp:{url:ops.wrongUrl?url+'-wrong':url}}]})};
  }
  assert.ok(['content','content?versionNumber=376'].includes(route));
  return {ok:true,json:async()=>({scriptId:ops.wrongProject?'not-binding':id,files:[]})};
 };
 return {mutations,args:{env:{...env,...ops.env},fetchImpl,wait:async()=>{},exchange:async()=> 'fixture-token',
   verifyMain:async()=>{mainChecks++;if(ops.stale)throw Error('GAS_RELEASE_STALE_COMMIT');},
   planner:({previousVersion})=>{assert.equal(previousVersion,376);return {stage:[{type:'SERVER_JS',source:ops.wrongCandidate?src+'\n':src}]};}},
   counts:()=>({reads,mainChecks})};
}
const clean=fixture();
assert.equal((await preflightMaintenanceStatus(clean.args)).status,'READ_ONLY_PREFLIGHT_VERIFIED');
assert.deepEqual(clean.mutations,[]);assert.deepEqual(clean.counts(),{reads:2,mainChecks:2});
const transient=fixture({deployHttp:503});
assert.equal((await preflightMaintenanceStatus(transient.args)).status,'READ_ONLY_PREFLIGHT_VERIFIED');
assert.deepEqual(transient.counts(),{reads:3,mainChecks:2});
assert.deepEqual(transient.mutations,[]);
for(const [status,reads] of [[404,1],[503,2],[429,2]]){
 const f=fixture({deployHttp:status,alwaysFail:true});
 await assert.rejects(preflightMaintenanceStatus(f.args),{message:'DEPLOYMENT_METADATA_HTTP_'+status});
 assert.equal(f.counts().reads,reads);
 assert.deepEqual(f.mutations,[]);
}

for(const [options,expected] of [
 [{env:{GITHUB_REF:'refs/heads/other'}},'UNTRUSTED_DISPATCH'],
 [{env:{GITHUB_RUN_ATTEMPT:'2'}},'UNTRUSTED_DISPATCH'],
 [{env:{GAS_DEPLOYMENT_ID:'wrong_deployment_00001'}},'DEPLOYMENT_BINDING_UNVERIFIED'],
 [{apiDenied:true},'METADATA_READ_UNVERIFIED'],[{wrongVersion:true},'PREDECESSOR_UNVERIFIED'],
 [{wrongUrl:true},'WEB_ROUTE_UNVERIFIED'],[{wrongProject:true},'PROJECT_UNVERIFIED'],
 [{wrongCandidate:true},'CANDIDATE_UNVERIFIED'],[{move:true},'DEPLOYMENT_MOVED'],
 [{stale:true},'GAS_RELEASE_STALE_COMMIT']
]){
 const f=fixture(options);await assert.rejects(()=>preflightMaintenanceStatus(f.args),{message:expected});assert.deepEqual(f.mutations,[]);
}
for(const [edit,expected] of [
 [{exchange:async()=>{throw Error('GAS_OAUTH_REAUTH_REQUIRED (HTTP 400): private hints');}},'OAUTH_REAUTH_REQUIRED'],
 [{fetchImpl:async()=>{throw Error('private URL');}},'METADATA_TRANSPORT_UNAVAILABLE'],
 [{fetchImpl:async()=>({status:403,ok:false})},'METADATA_ACCESS_DENIED'],
 [{fetchImpl:async()=>({ok:true,json:async()=>{throw Error('provider details');}})},'METADATA_RESPONSE_UNVERIFIED'],
 [{planner:()=>{throw Error('editor manifest changed private hash');}},'EDITOR_MANIFEST_DRIFT'],
 [{planner:()=>{throw Error('editor code differs private bytes');}},'EDITOR_SOURCE_DRIFT'],
]){
 const f=fixture();await assert.rejects(()=>preflightMaintenanceStatus({...f.args,...edit}),{message:expected});
}
assert.ok(routes.every(x=>x.startsWith('https://script.googleapis.com/v1/projects/')));
console.log('Maintenance status release preflight: 21 cases; Apps Script metadata GET only.');
