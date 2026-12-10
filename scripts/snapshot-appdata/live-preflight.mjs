import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
import {exactOwnerCodePair,exactOwnerPairSha,readOwnerRecipient,sealOwnerCodePair} from './owner-code-backup.mjs';
import {exchangeClaspAccessToken} from '../deploy-gas.mjs';
import {assertCurrentMainRelease} from '../gas-release-gate.mjs';
import {inspectOperatingAppDataStage} from './production-stage-plan.mjs';
import {buildRuntimeWire} from './runtime-wire.mjs';
import {readReleaseVersionGate} from '../gas9298-release-readonly.mjs';

const repository='cyyoung111-dev/portfolio';
const trustedWorkflow=repository+'/.github/workflows/snapshot-stage-live-preflight.yml@refs/heads/main';
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{15,180}$/.test(s);
const require=(ok,error)=>{if(!ok)throw Error(error);};
// State-only observation after the exact v376 code pair has been checked.
// A visible process list is not proof of all owners or writer exclusion.
async function observeProcessVisibility({env,token,exchange,fetchImpl}){
 let processToken=token;
 if(env.CLASPRC_PROCESS_JSON){try{processToken=await exchange(env.CLASPRC_PROCESS_JSON,fetchImpl)||token;}catch{}}
 const u=new URL('https://script.googleapis.com/v1/processes:listScriptProcesses');
 u.searchParams.set('scriptId',env.GAS_SCRIPT_ID);
 u.searchParams.set('scriptProcessFilter.startTime',new Date(Date.now()-24*3600000).toISOString());
 u.searchParams.set('pageSize','30');
 try{
  const r=await fetchImpl(u.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+processToken,accept:'application/json'}});
  if(r.status===401||r.status===403)return {status:'PROCESS_ACCESS_DENIED'};
  if(!r.ok)return {status:'PROCESS_READ_UNAVAILABLE'};
  const x=await r.json(), rows=x?.processes??[];
  if(!Array.isArray(rows)||rows.length>30)return {status:'PROCESS_RESPONSE_UNVERIFIED'};
  return {status:'PROCESS_READ_AVAILABLE',visibleCount:rows.length,visibleRunning:rows.filter(p=>['RUNNING','PAUSED','DELAYED','UNKNOWN'].includes(p.processStatus)||!p.processStatus).length,morePages:!!x.nextPageToken,allOwnersVerified:false};
 }catch{return {status:'PROCESS_READ_UNAVAILABLE'};}
}
function summarizeGate(x){
 const g=x?.writerGate, count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 if(x?.status!=='ok'||x.gasVersion!=='9.319'||!['OPEN','DRAINING','UNINITIALIZED'].includes(g?.mode)||count(g.activeCount)===null)
  return {status:'GATE_READ_UNVERIFIED'};
 return {status:'GATE_METADATA_OBSERVED',gasVersion:x.gasVersion,mode:g.mode,activeCount:g.activeCount,
  expiredUnconfirmedCount:count(g.expiredUnconfirmedCount),timeoutRetirementCandidates:count(g.timeoutRetirementCandidates),
  approvalPresent:typeof g.approvalPresent==='boolean'?g.approvalPresent:null,
  repairAuthorized:typeof g.repairAuthorized==='boolean'?g.repairAuthorized:null};
}
export async function preflightOperatingAppData({
 env,fetchImpl=fetch,exchange=exchangeClaspAccessToken,verifyMain=assertCurrentMainRelease,
 build=buildRuntimeWire,inspect=inspectOperatingAppDataStage,stateOnly=false,readGate=readReleaseVersionGate,capturePair
}={}){
 require(env?.GITHUB_REPOSITORY===repository&&env.GITHUB_REF==='refs/heads/main'&&
   env.GITHUB_WORKFLOW_REF===trustedWorkflow&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1',
   'APPDATA_UNTRUSTED_WORKFLOW');
 require(!capturePair||(typeof capturePair==='function'&&!stateOnly),'APPDATA_BACKUP_MODE_CONFLICT');
 const route=env.GAS_WEB_APP_URL?.match(/^https:\/\/script\.google\.com\/macros\/s\/([a-zA-Z0-9_-]{15,180})\/exec$/);
 require(route&&validId(env.GAS_SCRIPT_ID)&&(!env.GAS_DEPLOYMENT_ID||env.GAS_DEPLOYMENT_ID===route[1])&&
   /^[a-f0-9]{40}$/.test(env.GITHUB_SHA??''),'APPDATA_WRONG_TARGET');
 const verify=()=>verifyMain({repository,sha:env.GITHUB_SHA,token:env.GITHUB_TOKEN,fetchImpl});
 await verify();
 let token;
 try{token=await exchange(env.CLASPRC_JSON,fetchImpl);}
 catch{throw Error('APPDATA_DEPLOY_CREDENTIAL_UNAVAILABLE');}
 require(typeof token==='string'&&token.length>0,'APPDATA_DEPLOY_CREDENTIAL_UNAVAILABLE');
 const base='https://script.googleapis.com/v1/projects/'+env.GAS_SCRIPT_ID+'/';
 async function read(path){
   const r=await fetchImpl(base+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),
     headers:{authorization:'Bearer '+token,accept:'application/json'}});
   require(r.ok,'APPDATA_PROJECT_READ_DENIED');
   return r.json();
 }
 const dep='deployments/'+route[1];
 const shape=x=>{
   const c=x?.deploymentConfig;
   require(x?.deploymentId===route[1]&&c?.scriptId===env.GAS_SCRIPT_ID&&
     c?.manifestFileName==='appsscript'&&c.versionNumber===376&&x.entryPoints?.length===1&&
     x.entryPoints[0].entryPointType==='WEB_APP'&&x.entryPoints[0].webApp?.url===env.GAS_WEB_APP_URL,
     'APPDATA_DEPLOYMENT_DRIFT');
   return c;
 };
 const initial=shape(await read(dep));
 const [editor,published]=await Promise.all([read('content'),read('content?versionNumber='+initial.versionNumber)]);
 require(editor?.scriptId===env.GAS_SCRIPT_ID&&published?.scriptId===env.GAS_SCRIPT_ID,'APPDATA_PROJECT_ID_DRIFT');
 const plan=inspect({source:build().source,editor:editor.files,published:published.files,version:initial.versionNumber});
 require(JSON.stringify(shape(await read(dep)))===JSON.stringify(initial),'APPDATA_DEPLOYMENT_CHANGED');
 let ownerState;
 if(stateOnly){
   // No helper invocation, no Script Properties write, no finance read/write.
   const helper=editor.files?.find(f=>f.name==='SnapshotMaintenanceOps'&&f.type==='SERVER_JS');
   const helperSource=typeof helper?.source==='string'?helper.source:'';
   const ownerEntrypoints=[...new Set([...helperSource.matchAll(/^\s*function\s+([A-Za-z][A-Za-z0-9_]{0,79})\s*\(/gm)].map(m=>m[1]).filter(n=>!n.endsWith('_')&&/snapshot|maintenance|cutover|rollback|writer/i.test(n)))].slice(0,40);
   let gate={status:'GATE_CREDENTIAL_UNAVAILABLE'};
   if(env.PORTFOLIO_STATUS_TOKEN){try{gate=summarizeGate(await readGate({url:env.GAS_WEB_APP_URL,token:env.PORTFOLIO_STATUS_TOKEN,fetchImpl}));}catch{gate={status:'GATE_READ_UNVERIFIED'};}}
   const processes=await observeProcessVisibility({env,token,exchange,fetchImpl});
   ownerState={gate,processes,ownerEntrypoints,helperContainsUnarmedNoChange:helperSource.includes('UNARMED_NO_CHANGE'),actualWriterExclusionVerified:false};
   require(JSON.stringify(shape(await read(dep)))===JSON.stringify(initial),'APPDATA_DEPLOYMENT_CHANGED');
 }

 let backup;
 if(capturePair){
   const pair=exactOwnerCodePair({version:initial.versionNumber,editor:editor.files,published:published.files});
   const [againEditor,againPublished]=await Promise.all([read('content'),read('content?versionNumber='+initial.versionNumber)]);
   require(againEditor?.scriptId===env.GAS_SCRIPT_ID&&againPublished?.scriptId===env.GAS_SCRIPT_ID,'APPDATA_PROJECT_ID_DRIFT');
   const again={version:initial.versionNumber,editor:againEditor.files,published:againPublished.files};
   require(exactOwnerPairSha(pair)===exactOwnerPairSha(again),'APPDATA_BACKUP_PAIR_CHANGED');
   require(JSON.stringify(shape(await read(dep)))===JSON.stringify(initial),'APPDATA_DEPLOYMENT_CHANGED');
   await verify();
   backup=await capturePair({project:env.GAS_SCRIPT_ID,deployment:route[1],pair});
   require(backup?.pairSha===exactOwnerPairSha(pair)&&/^[a-f0-9]{64}$/.test(backup.recipientSha??''),'APPDATA_BACKUP_CAPTURE_UNVERIFIED');
   backup={status:'SEALED_OWNER_CODE_PAIR',pairSha:backup.pairSha,recipientSha:backup.recipientSha,editorFiles:pair.editor.length,publishedFiles:pair.published.length};
 }
 await verify();
 return {status:'APPDATA_RELEASE_PACKAGE_VALIDATED_READ_ONLY',baseVersion:initial.versionNumber,
   packageSha:plan.normalizedSourceSha,ownerHelperInWebVersion:false,liveWriterFenceVerified:false,
   serverInstallStarted:false,storageChanged:false,...(ownerState?{ownerState}: {}),...(backup?{backup}:{})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const env=process.env;
  let capturePair;
  if(process.argv.includes('--backup')){
   const recipient=readOwnerRecipient(env.SNAPSHOT_OWNER_RECIPIENT_SPKI);
   require(env.RUNNER_TEMP,'APPDATA_BACKUP_OUTPUT_UNAVAILABLE');
   capturePair=({project,deployment,pair})=>{
    const sealed=sealOwnerCodePair({project,deployment,pair,recipient});
    writeFileSync(join(env.RUNNER_TEMP,'snapshot-owner-code-backup.json'),JSON.stringify(sealed),{flag:'wx',mode:0o600,flush:true});
    return {pairSha:exactOwnerPairSha(pair),recipientSha:recipient.recipientSha};
   };
  }
  console.log(JSON.stringify(await preflightOperatingAppData({env,stateOnly:process.argv.includes('--state'),capturePair})));
 }
 catch(e){console.error(/^[A-Z_]+$/.test(e?.message??'')?e.message:'APPDATA_PREFLIGHT_UNVERIFIED');process.exitCode=1;}
}
