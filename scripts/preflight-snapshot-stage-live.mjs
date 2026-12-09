import {pathToFileURL} from 'node:url';
import {exchangeClaspAccessToken} from './deploy-gas.mjs';
import {assertCurrentMainRelease} from './gas-release-gate.mjs';
import {composePortfolioMaintenanceStatus} from './compose-portfolio-maintenance-status-review.mjs';
import {planSnapshotDualRuntimeReview,exactSnapshotOwnerOps} from './snapshot-storage-cutover-review.mjs';
import {probePortfolioMaintenanceStatus} from './publish-portfolio-maintenance-status.mjs';

const repo='cyyoung111-dev/portfolio';
const trusted=repo+'/.github/workflows/snapshot-stage-live-preflight.yml@refs/heads/main';
const id=x=>/^[a-zA-Z0-9_-]{15,180}$/.test(x??'');
const sha=x=>/^[a-f0-9]{40}$/.test(x??'');
function requireResult(value,reason){if(!value)throw Error(reason);}


async function observedProcessAccess({scriptId, existingProcessCredential, deploymentToken, exchange, fetchImpl}) {
 if (!existingProcessCredential && !deploymentToken) return 'PROCESS_CREDENTIAL_NOT_CONFIGURED';
 let token;
 if (existingProcessCredential) {
   try { token=await exchange(existingProcessCredential,fetchImpl); }
   catch { /* A failed optional credential does not rule out the existing deployment identity. */ }
 }
 token=token||deploymentToken;
 if(typeof token!=='string'||!token)return 'PROCESS_CREDENTIAL_REFRESH_FAILED';
 const u=new URL('https://script.googleapis.com/v1/processes:listScriptProcesses');
 u.searchParams.set('scriptId',scriptId);
 u.searchParams.set('scriptProcessFilter.startTime',new Date(Date.now()-3600000).toISOString());
 u.searchParams.set('pageSize','30');
 try {
   const response=await fetchImpl(u.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(7000),
      headers:{authorization:'Bearer '+token,accept:'application/json'}});
   if(response.status===401||response.status===403)return 'PROCESS_ACCESS_DENIED';
   if(!response.ok)return 'PROCESS_PROVIDER_UNAVAILABLE';
   const values=await response.json();
   if(!values||!Array.isArray(values.processes??[])||(values.processes??[]).length>30)
      return 'PROCESS_RESPONSE_UNVERIFIED';
   // A process list confirms visibility only. It neither stops writes nor
   // proves a gate generation is drained; these may be only visible actors.
   return 'PROCESS_READ_AVAILABLE';
 }catch{return 'PROCESS_PROVIDER_UNAVAILABLE';}
}

export async function preflightSnapshotStageLive({
 env, fetchImpl=fetch, exchange=exchangeClaspAccessToken, verifyMain=assertCurrentMainRelease,
 probe=probePortfolioMaintenanceStatus, plan=planSnapshotDualRuntimeReview
}={}){
 requireResult(env?.GITHUB_REPOSITORY===repo&&env.GITHUB_REF==='refs/heads/main'&&
  env.GITHUB_WORKFLOW_REF===trusted&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1',
 'UNTRUSTED_SNAPSHOT_PREFLIGHT');
 const route=env.GAS_WEB_APP_URL?.match(/^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{15,180})\/exec$/);
 requireResult(id(env.GAS_SCRIPT_ID)&&sha(env.GITHUB_SHA)&&route&&
  (!env.GAS_DEPLOYMENT_ID||env.GAS_DEPLOYMENT_ID===route[1]),'SNAPSHOT_PREFLIGHT_BINDING');
 const deploymentId=route[1];
 const main=()=>verifyMain({repository:repo,sha:env.GITHUB_SHA,token:env.GITHUB_TOKEN,fetchImpl});
 await main();
 let token;
 try{token=await exchange(env.CLASPRC_JSON,fetchImpl);}
 catch{throw Error('SNAPSHOT_PREFLIGHT_OAUTH_UNAVAILABLE');}
 requireResult(typeof token==='string'&&token,'SNAPSHOT_PREFLIGHT_OAUTH_UNAVAILABLE');
 const root='https://script.googleapis.com/v1/projects/'+env.GAS_SCRIPT_ID+'/';
 async function get(path){
   const r=await fetchImpl(root+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),
     headers:{authorization:'Bearer '+token,accept:'application/json'}});
   requireResult(r.ok,'SNAPSHOT_PREFLIGHT_APPS_SCRIPT_READ_DENIED');
   return await r.json();
 }
 const endpoint='deployments/'+deploymentId;
 const first=await get(endpoint);
 const active=first.deploymentConfig;
 requireResult(first.deploymentId===deploymentId&&active?.scriptId===env.GAS_SCRIPT_ID&&
  active.versionNumber===376&&active.manifestFileName==='appsscript'&&
  first.entryPoints?.some(e=>e.entryPointType==='WEB_APP'&&e.webApp?.url===env.GAS_WEB_APP_URL),
 'SNAPSHOT_PREFLIGHT_DEPLOYMENT_DRIFT');
 const [editor,published]=await Promise.all([get('content'),get('content?versionNumber=376')]);
 requireResult(editor.scriptId===env.GAS_SCRIPT_ID&&published.scriptId===env.GAS_SCRIPT_ID,'SNAPSHOT_PREFLIGHT_PROJECT_DRIFT');
 // A single editor-only helper was installed and run unarmed. Treat it as
 // separately pinned evidence, not as main runtime or a publishable file.
 let owner;
 try {owner=exactSnapshotOwnerOps(editor.files);}
 catch {throw Error('SNAPSHOT_PREFLIGHT_OWNER_CONSOLE_DRIFT');}
 const src=published.files?.find(f=>f.type==='SERVER_JS')?.source?.replace(/\r\n/g,'\n');
 let ready;
 try{
   const statusCandidate=composePortfolioMaintenanceStatus(src).source;
   ready=plan({published:published.files,editor:editor.files,version:376,statusCandidate});
 }catch{throw Error('SNAPSHOT_PREFLIGHT_EXACT_CANDIDATE_MISMATCH');}
 requireResult(/^[a-f0-9]{64}$/.test(ready.serverSha??''),'SNAPSHOT_PREFLIGHT_EXACT_CANDIDATE_MISMATCH');
 const gate=env.PORTFOLIO_STATUS_TOKEN?await probe({
   webUrl:env.GAS_WEB_APP_URL,accessToken:env.PORTFOLIO_STATUS_TOKEN,fetchImpl
 }):'NO_PROBE_CREDENTIAL';
 const processAccess=await observedProcessAccess({scriptId:env.GAS_SCRIPT_ID,existingProcessCredential:env.CLASPRC_PROCESS_JSON,deploymentToken:token,exchange,fetchImpl});
 const last=await get(endpoint);
 requireResult(JSON.stringify(last.deploymentConfig)===JSON.stringify(active),'SNAPSHOT_PREFLIGHT_POINTER_MOVED');
 await main();
 return {
   status:'SNAPSHOT_CANDIDATE_PREPARED_READ_ONLY',baselineVersion:376,candidateSha:ready.serverSha,
   gateProbe:gate,processAccess,ownerEditorControl:owner?'EXACT_UNPUBLISHED':'NOT_PRESENT',serverInstallStarted:false,storageChanged:false,writeResumed:false
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(await preflightSnapshotStageLive({env:process.env})));}
 catch(e){console.error(/^SNAPSHOT_[A-Z_]+$|^UNTRUSTED_SNAPSHOT_PREFLIGHT$/.test(e?.message??'')?e.message:'SNAPSHOT_PREFLIGHT_UNVERIFIED');process.exitCode=1;}
}

export async function checkSnapshotStageLivePreflight(source){
 const repo='cyyoung111-dev/portfolio', script='fixture-apps-script-main', deployment='fixture-app-deployment';
 const web='https://script.google.com/macros/s/'+deployment+'/exec';
 const config={scriptId:script,versionNumber:376,manifestFileName:'appsscript'};
 const env={GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',
   GITHUB_WORKFLOW_REF:repo+'/.github/workflows/snapshot-stage-live-preflight.yml@refs/heads/main',
   GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'a'.repeat(40),
   GAS_SCRIPT_ID:script,GAS_DEPLOYMENT_ID:deployment,GAS_WEB_APP_URL:web,PORTFOLIO_STATUS_TOKEN:'fixture'};
 let count=0;
 const args={env,exchange:()=> 'fixture-oauth',verifyMain(){},probe:()=> 'UNVERIFIED',
   plan:({statusCandidate})=>{requireResult(statusCandidate.includes('getWriterGateStatus'),'FIXTURE_STATUS_REQUIRED');
    return {serverSha:'a'.repeat(64)};},
   fetchImpl:async (u,{method})=>{
    count++;requireResult(method==='GET','FIXTURE_WRITE_FORBIDDEN');
    const body=u.includes('/processes:')?{processes:'malformed-fixture'}:u.includes('/deployments/')?{deploymentId:deployment,deploymentConfig:config,
     entryPoints:[{entryPointType:'WEB_APP',webApp:{url:web}}]}:
     {scriptId:script,files:[{type:'SERVER_JS',source}]};
    return {ok:true,json:()=>body};
   }};
 const p=await preflightSnapshotStageLive(args);
 requireResult(count===5&&p.gateProbe==='UNVERIFIED'&&p.storageChanged===false&&p.serverInstallStarted===false,'FIXTURE_PREFLIGHT_MISMATCH');
 let rejected=false;
 try{await preflightSnapshotStageLive({...args,env:{...env,GITHUB_RUN_ATTEMPT:'2'}});}
 catch(e){rejected=e.message==='UNTRUSTED_SNAPSHOT_PREFLIGHT';}
 requireResult(rejected&&count===5,'FIXTURE_RERUN_NOT_REJECTED');
 const noExtraId=await preflightSnapshotStageLive({...args,env:{...env,GAS_DEPLOYMENT_ID:''}});
 requireResult(noExtraId.status===p.status&&count===10,'FIXTURE_DEPLOYMENT_URL_NOT_USED');
 for(const bad of [{GAS_DEPLOYMENT_ID:'fixture-wrong-deployment'},{GAS_WEB_APP_URL:web+'?token=bad'}]){
  let safe=false;
  try{await preflightSnapshotStageLive({...args,env:{...env,...bad}});}catch(error){safe=error.message==='SNAPSHOT_PREFLIGHT_BINDING';}
  requireResult(safe&&count===10,'FIXTURE_WRONG_DEPLOYMENT_NOT_REJECTED');
 }
 let calls=0;
 const a={scriptId:script,existingProcessCredential:'fixture',exchange:()=> 'fixture-oauth',
    fetchImpl:async (url,o)=>{
      calls++;
      const p=new URL(url);
      requireResult(p.pathname==='/v1/processes:listScriptProcesses'&&p.searchParams.get('scriptId')===script&&
        !p.searchParams.has('access_token')&&o.method==='GET'&&o.headers.authorization==='Bearer fixture-oauth',
        'FIXTURE_PROCESS_API_UNSAFE');
      return {ok:true,json:()=>({processes:[]})};
    }};
 requireResult(p.processAccess==='PROCESS_RESPONSE_UNVERIFIED'&&
   await observedProcessAccess(a)==='PROCESS_READ_AVAILABLE'&&calls===1,'FIXTURE_PROCESS_VISIBILITY_MISMATCH');
 requireResult(await observedProcessAccess({...a,fetchImpl:()=>({ok:false,status:403})})==='PROCESS_ACCESS_DENIED','FIXTURE_PROCESS_DENIAL_MISMATCH');
 requireResult(await observedProcessAccess({...a,exchange(){throw Error('FIXTURE_EXPIRED');},deploymentToken:'fixture-oauth',fetchImpl:(_u,o)=>{
   requireResult(o.headers.authorization==='Bearer fixture-oauth','FIXTURE_OAUTH_FALLBACK_FAILED');
   return {ok:true,json:()=>({processes:[]})};
 }})==='PROCESS_READ_AVAILABLE','FIXTURE_OAUTH_FALLBACK_FAILED');
 const wrapped=(files)=>({...args,fetchImpl:async (u,o)=>{
   const response=await args.fetchImpl(u,o);
   if(!u.endsWith('/content'))return response;
   const head=await response.json();
   return {...response,json:()=>({...head,files:[...head.files,...files]})};
 }});
 let helperDenied=false;
 try{await preflightSnapshotStageLive(wrapped([{name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'unexpected editor code'}]));}
 catch(e){helperDenied=e.message==='SNAPSHOT_PREFLIGHT_OWNER_CONSOLE_DRIFT';}
 requireResult(p.ownerEditorControl==='NOT_PRESENT'&&helperDenied,'FIXTURE_OWNER_CONSOLE_DRIFT_NOT_REJECTED');
 // The extra read is the separately tested process credential probe.
 return {checkedReads:4,operatingWrites:0};
}
