import {pathToFileURL} from 'node:url';
import {exchangeClaspAccessToken} from '../deploy-gas.mjs';
import {assertCurrentMainRelease} from '../gas-release-gate.mjs';
import {inspectOperatingAppDataStage} from './production-stage-plan.mjs';
import {buildRuntimeWire} from './runtime-wire.mjs';

const repository='cyyoung111-dev/portfolio';
const trustedWorkflow=repository+'/.github/workflows/snapshot-stage-live-preflight.yml@refs/heads/main';
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{15,180}$/.test(s);
const require=(ok,error)=>{if(!ok)throw Error(error);};
export async function preflightOperatingAppData({
 env,fetchImpl=fetch,exchange=exchangeClaspAccessToken,verifyMain=assertCurrentMainRelease,
 build=buildRuntimeWire,inspect=inspectOperatingAppDataStage
}={}){
 require(env?.GITHUB_REPOSITORY===repository&&env.GITHUB_REF==='refs/heads/main'&&
   env.GITHUB_WORKFLOW_REF===trustedWorkflow&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1',
   'APPDATA_UNTRUSTED_WORKFLOW');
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
 await verify();
 return {status:'APPDATA_RELEASE_PACKAGE_VALIDATED_READ_ONLY',baseVersion:initial.versionNumber,
   packageSha:plan.normalizedSourceSha,ownerHelperInWebVersion:false,liveWriterFenceVerified:false,
   serverInstallStarted:false,storageChanged:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await preflightOperatingAppData({env:process.env})));}
 catch(e){console.error(/^[A-Z_]+$/.test(e?.message??'')?e.message:'APPDATA_PREFLIGHT_UNVERIFIED');process.exitCode=1;}
}
