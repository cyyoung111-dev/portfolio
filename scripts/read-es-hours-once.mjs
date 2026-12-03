import {pathToFileURL} from 'node:url';
import {callNhGasProxy,validateGasEndpoint} from './nh-gas-proxy.mjs';
function kstDate(now) {
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
const validClock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(s);
export async function readEsHoursOnce({url=process.env.GAS_WEB_APP_URL,token=process.env.GAS_ACCESS_TOKEN,
 expectedVersion='9.315',clockEvidence=false,now=()=>new Date(),request=fetch,check=callNhGasProxy}={}){
 const target=validateGasEndpoint(url);
 if(typeof token!=='string'||token.length<12) throw Error('NH_ES_HOURS_AUTH_REQUIRED');
 const status=await check('getNhAuthStatusProxy',{url,token,request});
 // Ordinary read-only diagnostics can use either reviewed release during cutover.
 // A release run still requires its exact version before the one ES request.
 const approvedVersions=['9.315','9.316','9.317','9.318'];
 if(!approvedVersions.includes(status?.gasVersion)||(expectedVersion!==null&&status.gasVersion!==expectedVersion)||status?.readOnly!==true||status?.enabled!==true||
    status?.tokenIssued!==false||typeof status?.tokenCached!=='boolean')throw Error('NH_ES_HOURS_GATE_UNVERIFIED');
 if(clockEvidence&&expectedVersion!=='9.317')throw Error('NH_ES_HOURS_GATE_UNVERIFIED');
 if(!status.tokenCached)throw Error('NH_ES_HOURS_CACHED_TOKEN_REQUIRED');
 const date=kstDate(now());let response, row;
 try{
  response=await request(target,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
   body:new URLSearchParams({action:'getNhCmeQuoteProbe',mode:'es-hours-pilot',product:'ES',date,accessToken:token,...(clockEvidence?{clockEvidence:'true'}:{})}),
   redirect:'follow',signal:AbortSignal.timeout(30000)});
  if(response?.ok!==true)throw Error('HTTP');
  row=await response.json();
 }catch{throw Error('NH_ES_HOURS_TRANSPORT_UNVERIFIED');}
 if(row?.status==='error'&&typeof row.message==='string'&&/^NH_(?:ES_HOURS|CME)_[A-Z_]{1,56}$/.test(row.message))
  throw Error(row.message);
 if(clockEvidence){
  if(row?.status!=='ok'||row.sampleState!=='NH_ES_CLOCK_EVIDENCE'||row.provider!=='NH'||
     row.product!=='ES'||row.date!==date||row.readOnly!==true||row.requestCount!==1||
     row.tokenIssued!==false||row.financialWrites!==0||row.sessionVerified!==false||
     ![null,'Y','N'].includes(row.dst))throw Error('NH_ES_HOURS_READBACK_UNVERIFIED');
  const keys=['openLocal','closeLocal','openKst','closeKst','openKstDst','closeKstDst'];
  const patterns={
   STANDARD_CLOCK:/^(?:[01]\d|2[0-3])(?:(?:[0-5]\d){1,2}|:[0-5]\d(?::[0-5]\d)?)$/,
   EXTENDED_HOUR_UNVERIFIED:/^(?:2[4-9]|3\d|4[0-7])(?:(?:[0-5]\d){1,2}|:[0-5]\d(?::[0-5]\d)?)$/,
   NINE_DIGITS_UNVERIFIED:/^(?:[0-3]\d|4[0-7])[0-5]\d[0-5]\d\d{3}$/,
   FRACTIONAL_FORMAT_UNVERIFIED:/^(?:[0-3]\d|4[0-7])(?::[0-5]\d:[0-5]\d|[0-5]\d[0-5]\d)\.\d{1,3}$/
  };
  const absent=new Set(['MISSING','NULL','NON_STRING','TOO_LONG','EMPTY','RANGE_INVALID','OTHER_FORMAT']);
  const clocks=Object.create(null);
  for(const k of keys){
   const x=row.clocks?.[k];
   if(!x||typeof x.shape!=='string')throw Error('NH_ES_HOURS_READBACK_UNVERIFIED');
   const shape=x.shape, sample=x.sample, re=Object.hasOwn(patterns,shape)?patterns[shape]:null;
   if(re&&typeof sample==='string'&&re.test(sample))clocks[k]={shape,sample};
   else if(shape==='OTHER_FORMAT'&&sample===undefined&&typeof x.pattern==='string'&&/^[DX:.,+\-]{1,16}$/.test(x.pattern))clocks[k]={shape,pattern:x.pattern};
   else if(absent.has(shape)&&sample===undefined&&x.pattern===undefined)clocks[k]={shape};
   else throw Error('NH_ES_HOURS_READBACK_UNVERIFIED');
  }
  return {kind:'NH_ES_CLOCK_EVIDENCE',checkedKstDate:date,product:'ES',clocks,dst:row.dst,
   requests:1,tokenIssued:false,financialWrites:0,sessionVerified:false};
 }
 if(row?.status!=='ok'||row.sampleState!=='NH_ES_HOURS_SAMPLE'||row.mode!=='es-hours-pilot'||
   row.provider!=='NH'||row.product!=='ES'||row.date!==date||row.readOnly!==true||
   row.requestCount!==1||row.tokenIssued!==false||row.financialWrites!==0||row.sessionVerified!==false||
   !validClock(row.openLocal)||!validClock(row.closeLocal)||![null,'Y','N'].includes(row.dst))
  throw Error('NH_ES_HOURS_READBACK_UNVERIFIED');
 return {kind:'NH_ES_HOURS_SAMPLE',checkedKstDate:date,product:'ES',openLocal:row.openLocal,
  closeLocal:row.closeLocal,dst:row.dst,requests:1,tokenIssued:false,financialWrites:0,sessionVerified:false};
}
export function canRunEsHoursOnce(env) {
 const repo='cyyoung111-dev/portfolio', main='refs/heads/main', prefix=repo+'/.github/workflows/';
 if(env.GITHUB_REF!==main||env.GITHUB_REPOSITORY!==repo||
    env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_RUN_ATTEMPT!=='1')return false;
 return (env.GITHUB_WORKFLOW_REF===prefix+'gas-deploy.yml@'+main&&(env.GAS_9315_RELEASE_APPROVAL==='true'||env.GAS_9316_RELEASE_APPROVAL==='true'||env.GAS_9317_RELEASE_APPROVAL==='true'))||
   (env.GITHUB_WORKFLOW_REF===prefix+'nhplug-readonly-diagnostic.yml@'+main&&env.NH_ES_HOURS_READ_ONLY==='true');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(!canRunEsHoursOnce(process.env))throw Error('NH_ES_HOURS_MANUAL_MAIN_ONLY');
  const onRelease=process.env.GITHUB_WORKFLOW_REF.endsWith('/gas-deploy.yml@refs/heads/main');
  const clockEvidence=onRelease&&process.env.GAS_9317_RELEASE_APPROVAL==='true';
  const expectedVersion=clockEvidence?'9.317':onRelease?(process.env.GAS_9316_RELEASE_APPROVAL==='true'?'9.316':'9.315'):null;
  console.log(JSON.stringify(await readEsHoursOnce({expectedVersion,clockEvidence})));
 }catch(e){
  console.error(/^NH_(?:ES_HOURS|CME)_[A-Z_]{1,56}$/.test(e?.message||'')?e.message:'NH_ES_HOURS_READBACK_FAILED');
  process.exitCode=1;
 }
}
