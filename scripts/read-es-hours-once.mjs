import {pathToFileURL} from 'node:url';
import {callNhGasProxy,validateGasEndpoint} from './nh-gas-proxy.mjs';
function kstDate(now) {
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
const validClock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(s);
export async function readEsHoursOnce({url=process.env.GAS_WEB_APP_URL,token=process.env.GAS_ACCESS_TOKEN,
 now=()=>new Date(),request=fetch,check=callNhGasProxy}={}){
 const target=validateGasEndpoint(url);
 if(typeof token!=='string'||token.length<12) throw Error('NH_ES_HOURS_AUTH_REQUIRED');
 const status=await check('getNhAuthStatusProxy',{url,token,request});
 if(status?.gasVersion!=='9.315'||status?.readOnly!==true||status?.enabled!==true||
    status?.tokenCached!==true||status?.tokenIssued!==false)throw Error('NH_ES_HOURS_GATE_UNVERIFIED');
 const date=kstDate(now());let response, row;
 try{
  response=await request(target,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
   body:new URLSearchParams({action:'getNhCmeQuoteProbe',mode:'es-hours-pilot',product:'ES',date,accessToken:token}),
   redirect:'follow',signal:AbortSignal.timeout(30000)});
  if(response?.ok!==true)throw Error('HTTP');
  row=await response.json();
 }catch{throw Error('NH_ES_HOURS_TRANSPORT_UNVERIFIED');}
 if(row?.status==='error'&&typeof row.message==='string'&&/^NH_(?:ES_HOURS|CME)_[A-Z_]{1,56}$/.test(row.message))
  throw Error(row.message);
 if(row?.status!=='ok'||row.sampleState!=='NH_ES_HOURS_SAMPLE'||row.mode!=='es-hours-pilot'||
   row.provider!=='NH'||row.product!=='ES'||row.date!==date||row.readOnly!==true||
   row.requestCount!==1||row.tokenIssued!==false||row.financialWrites!==0||row.sessionVerified!==false||
   !validClock(row.openLocal)||!validClock(row.closeLocal)||![null,'Y','N'].includes(row.dst))
  throw Error('NH_ES_HOURS_READBACK_UNVERIFIED');
 return {kind:'NH_ES_HOURS_SAMPLE',checkedKstDate:date,product:'ES',openLocal:row.openLocal,
  closeLocal:row.closeLocal,dst:row.dst,requests:1,tokenIssued:false,financialWrites:0,sessionVerified:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_REPOSITORY!=='cyyoung111-dev/portfolio'||
     process.env.GITHUB_EVENT_NAME!=='workflow_dispatch'||process.env.GITHUB_RUN_ATTEMPT!=='1'||
     process.env.GAS_9315_RELEASE_APPROVAL!=='true')throw Error('NH_ES_HOURS_MANUAL_MAIN_ONLY');
  console.log(JSON.stringify(await readEsHoursOnce()));
 }catch(e){
  console.error(/^NH_(?:ES_HOURS|CME)_[A-Z_]{1,56}$/.test(e?.message||'')?e.message:'NH_ES_HOURS_READBACK_FAILED');
  process.exitCode=1;
 }
}
