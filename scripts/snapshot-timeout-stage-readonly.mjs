import {pathToFileURL} from 'node:url';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';
import {classifySnapshotTimeoutStage} from './review-snapshot-timeout-stage-readonly.mjs';

const REPO='cyyoung111-dev/portfolio';
const WF=REPO+'/.github/workflows/snapshot-timeout-stage-readonly.yml@refs/heads/main';
const OP='timeout-stage-readonly';
const ACTION='getAutomationStatus';
const LIMIT=256*1024;
const hold=reason=>({status:'UNRESOLVED',reason});
const startPattern=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/;
const parse=s=>typeof s==='string'&&startPattern.test(s)&&Number.isFinite(Date.parse(s))&&
 new Date(s).toISOString()===s?Date.parse(s):NaN;

export async function readSnapshotTimeoutStage({env,fetchImpl=fetch,now=Date.now}={}){
 if(env?.GITHUB_REPOSITORY!==REPO||env.GITHUB_REF!=='refs/heads/main'||
    env.GITHUB_WORKFLOW_REF!==WF||env.GITHUB_EVENT_NAME!=='workflow_dispatch'||
    env.GITHUB_RUN_ATTEMPT!=='1'||env.SNAPSHOT_TIMEOUT_OPERATION!==OP)
  return hold('MANUAL_MAIN_READ_ONLY_REQUIRED');
 const start=parse(env.SNAPSHOT_TIMEOUT_STARTED_UTC);
 const duration=/^[0-9]{6}$/.test(env.SNAPSHOT_TIMEOUT_DURATION_MS??'')?Number(env.SNAPSHOT_TIMEOUT_DURATION_MS):NaN;
 const begun=now();
 // Use the newest independently observed timeout. Older markers may be overwritten.
 if(!Number.isFinite(start)||!Number.isSafeInteger(begun)||!Number.isInteger(duration)||duration<300000||
    duration>420000||begun<start+duration+999||begun-start>2*60*60*1000)
  return hold('EXECUTION_EVIDENCE_INVALID_OR_STALE');
 let url;
 try{
  url=new URL(validateWebAppUrl(env.GAS_WEB_APP_URL));
  if(url.port!==''||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname))
   return hold('ENDPOINT_UNVERIFIED');
 }catch{return hold('ENDPOINT_UNVERIFIED');}
 const token=env.GAS_ACCESS_TOKEN;
 if(typeof token!=='string'||token.length<12||token.length>4096||token!==token.trim())
  return hold('AUTH_UNAVAILABLE');

 try{
  const signal=AbortSignal.timeout(50000);
  let res=await fetchImpl(url.href,{method:'POST',redirect:'manual',signal,
   headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
   body:new URLSearchParams({action:ACTION,accessToken:token})});
  // Apps Script ContentService redirects to a one-time response URL. Never
  // forward the POST body/token there; a 307/308 would replay the request.
  if([302,303].includes(res.status)){
   let dest;
   try{dest=new URL(res.headers.get('location'));}catch{return hold('REDIRECT_UNVERIFIED');}
   if(dest.protocol!=='https:'||dest.hostname!=='script.googleusercontent.com'||dest.port!==''||
      dest.pathname!=='/macros/echo'||dest.username||dest.password||dest.hash)
    return hold('REDIRECT_UNVERIFIED');
   res=await fetchImpl(dest.href,{method:'GET',redirect:'error',signal});
  }
  if(res?.status!==200||!/^application\/json\b/i.test(res.headers.get('content-type')??''))
   return hold('STATUS_READ_UNVERIFIED');
  const length=res.headers.get('content-length');
  if(length!==null&&(!/^[0-9]{1,10}$/.test(length)||Number(length)>LIMIT))
   return hold('STATUS_READ_UNVERIFIED');
  const reader=res.body?.getReader();
  if(!reader)return hold('STATUS_READ_UNVERIFIED');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,text='';
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>LIMIT){await reader.cancel().catch(()=>{});return hold('STATUS_READ_UNVERIFIED');}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  const readAt=now();
  if(!Number.isSafeInteger(readAt)||readAt<begun||readAt-begun>55000)return hold('READ_CLOCK_UNVERIFIED');
  return classifySnapshotTimeoutStage({execution:{
   source:'APPS_SCRIPT_EXECUTIONS_UI',functionName:'runPendingTradeSnapshotRebuild',
   triggerType:'TIME_DRIVEN',terminalStatus:'TIMED_OUT',startedAt:env.SNAPSHOT_TIMEOUT_STARTED_UTC,durationMs:duration},
   checkedAt:new Date(readAt).toISOString(),reply:JSON.parse(text)});
 }catch{return hold('READ_INCOMPLETE_NO_RETRY');}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await readSnapshotTimeoutStage({env:process.env});
 // Only the approved projector result, not the reply, auth, URL or row data.
 console.log(JSON.stringify(result));
 if(result.status!=='MATCHED_TIMEOUT_HEARTBEAT')process.exitCode=1;
}
