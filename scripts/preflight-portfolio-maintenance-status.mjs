import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {exchangeClaspAccessToken} from './deploy-gas.mjs';
import {assertCurrentMainRelease} from './gas-release-gate.mjs';
import {planMaintenanceStatusCutover} from './compose-portfolio-maintenance-status-review.mjs';

const REPO='cyyoung111-dev/portfolio';
const WORKFLOW=REPO+'/.github/workflows/gas-maintenance-status-preflight.yml@refs/heads/main';
const CANDIDATE='b2581890c30a6822c69aeab7cbd83136e24b9dc994ef4adff655c1a7caa74979';
const fail=code=>{throw Error(code);};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
function dispatch(env) {
  // Branch or rerun dispatches never receive a valid preflight invocation.
  if(env.GITHUB_REPOSITORY!==REPO||env.GITHUB_WORKFLOW_REF!==WORKFLOW||env.GITHUB_REF!=='refs/heads/main'||
     env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_RUN_ATTEMPT!=='1')
    fail('UNTRUSTED_DISPATCH');
}
export async function preflightMaintenanceStatus({env,fetchImpl=fetch,exchange=exchangeClaspAccessToken,verifyMain=assertCurrentMainRelease,planner=planMaintenanceStatusCutover,
  wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  dispatch(env);
  if(!id(env.GAS_SCRIPT_ID)||!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA??''))fail('RELEASE_BINDING_UNVERIFIED');
  const url=env.GAS_WEB_APP_URL?.match(/^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{15,180})\/exec$/);
  if(!url||(env.GAS_DEPLOYMENT_ID&&env.GAS_DEPLOYMENT_ID!==url[1]))fail('DEPLOYMENT_BINDING_UNVERIFIED');
  const checkMain=()=>verifyMain({repository:REPO,sha:env.GITHUB_SHA,token:env.GITHUB_TOKEN,fetchImpl});
  await checkMain();
  let token;
  try{token=await exchange(env.CLASPRC_JSON,fetchImpl);}
  catch(e){
    const m=String(e?.message??'');
    if(m.startsWith('GAS_OAUTH_REAUTH_REQUIRED'))fail('OAUTH_REAUTH_REQUIRED');
    if(m.startsWith('GAS_OAUTH_CLIENT_REJECTED'))fail('OAUTH_CLIENT_REJECTED');
    if(m.startsWith('GAS_OAUTH_REFRESH_NETWORK_UNVERIFIED'))fail('OAUTH_REFRESH_UNAVAILABLE');
    fail('OAUTH_CREDENTIAL_UNVERIFIED');
  }
  if(typeof token!=='string'||!token)fail('OAUTH_UNVERIFIED');
  const root='https://script.googleapis.com/v1/projects/'+env.GAS_SCRIPT_ID+'/';
  const get=async suffix=>{
    const kind=suffix.startsWith('deployments/')?'DEPLOYMENT':
      suffix==='content'?'EDITOR':'PUBLISHED';
    const retryable=new Set([429,500,502,503,504]);
    let response;
    for(let attempt=0;attempt<2;attempt++){
      try{response=await fetchImpl(root+suffix,{method:'GET',redirect:'error',signal:AbortSignal.timeout(25000),
        headers:{authorization:'Bearer '+token,accept:'application/json'}});}
      catch{fail('METADATA_TRANSPORT_UNAVAILABLE');}
      if(response.ok||!retryable.has(response.status)||attempt===1)break;
      await wait(1250);
    }
    if([401,403].includes(response.status))fail('METADATA_ACCESS_DENIED');
    if(!response.ok){
      const http=response.status;
      if(Number.isInteger(http)&&http>=400&&http<=599)fail(kind+'_METADATA_HTTP_'+http);
      fail('METADATA_READ_UNVERIFIED');
    }
    try{return await response.json();}catch{fail('METADATA_RESPONSE_UNVERIFIED');}
  };
  const [deployed,editor]=await Promise.all([get('deployments/'+url[1]),get('content')]);
  const cfg=deployed?.deploymentConfig;
  if(deployed?.deploymentId!==url[1]||cfg?.scriptId!==env.GAS_SCRIPT_ID||
     cfg?.versionNumber!==376||cfg?.manifestFileName!=='appsscript')fail('PREDECESSOR_UNVERIFIED');
  if(!deployed.entryPoints?.some(e=>e?.entryPointType==='WEB_APP'&&e?.webApp?.url===env.GAS_WEB_APP_URL))
    fail('WEB_ROUTE_UNVERIFIED');
  const published=await get('content?versionNumber=376');
  if(editor?.scriptId!==env.GAS_SCRIPT_ID||published?.scriptId!==env.GAS_SCRIPT_ID)fail('PROJECT_UNVERIFIED');
  let plan;
  try{plan=planner({published:published.files,editor:editor.files,previousVersion:376});}
  catch(e){
    const m=String(e?.message??'');
    const cases=[
      ['published manifest changed','PUBLISHED_MANIFEST_DRIFT'],
      ['editor manifest changed','EDITOR_MANIFEST_DRIFT'],
      ['editor code differs','EDITOR_SOURCE_DRIFT'],
      ['server file changed','SERVER_FILE_IDENTITY_DRIFT'],
      ['bound server and manifest','PROJECT_FILESET_DRIFT'],
      ['invalid bundle','PROJECT_FILESET_UNVERIFIED']
    ];
    fail(cases.find(([signal])=>m.includes(signal))?.[1]??'PUBLISHED_SOURCE_OR_MANIFEST_UNVERIFIED');
  }
  const digest=sha(plan.stage.find(f=>f.type==='SERVER_JS').source);
  if(digest!==CANDIDATE)fail('CANDIDATE_UNVERIFIED');
  // Confirm no deployment pointer changed during observation. This is NOT
  // a lock/permit for a later write, and no finance or code API mutation exists.
  const after=await get('deployments/'+url[1]);
  if(JSON.stringify(after?.deploymentConfig)!==JSON.stringify(cfg))fail('DEPLOYMENT_MOVED');
  await checkMain();
  return {status:'READ_ONLY_PREFLIGHT_VERIFIED',previousVersion:376,candidateSha256:digest,
    operatingMutations:0,financeWrites:0,deployAuthorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(await preflightMaintenanceStatus({env:process.env})));}
  catch(e){console.error(/^[A-Z][A-Z0-9_]{4,64}$/.test(e?.message||'')?e.message:'PREFLIGHT_UNVERIFIED');process.exitCode=1;}
}
