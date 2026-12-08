import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const host='https://api.nhplug.com:8443';
const price = value=>typeof value==='string'&&/^\d+$/.test(value.trim())&&Number.isSafeInteger(Number(value))&&Number(value)>0 ? Number(value):null;
const isDay = s=>typeof s==='string'&&/^2026-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const exactCode='102970', from='2026-02-02', to='2026-04-10', checkedExisting='2026-02-23';
export function approvedKrxScope(value) {
 const dates=typeof value==='string'?value.split(',').map(x=>x.trim()).sort():[];
 if(dates.length!==18||new Set(dates).size!==18||dates[0]!==from||dates.at(-1)!==to||
    !dates.includes(checkedExisting)||dates.some(x=>!isDay(x)||[0,6].includes(new Date(x+'T00:00:00Z').getUTCDay())))
  throw Error('NH_KODEX_EXACT_SCOPE');
 return dates;
}
export function assertApprovedIncidentDates(value) {
 const normalized=approvedKrxScope(value).join(',');
 if(createHash('sha256').update(normalized).digest('hex')!=='7c96290c48aba0a03572c297392ecbeaf90e24f63782a909f613baba92864e83')
  throw Error('NH_KODEX_REQUEST_DATES_NOT_APPROVED');
 return normalized;
}
export function authorizedKrxRead(env) {
 return env.GITHUB_REPOSITORY==='cyyoung111-dev/portfolio'&&env.GITHUB_REF==='refs/heads/main'&&
  env.GITHUB_WORKFLOW_REF==='cyyoung111-dev/portfolio/.github/workflows/nh-kodex-period-once.yml@refs/heads/main'&&
  env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.NH_KODEX_ONE_TOKEN_APPROVED==='true'&&
  env.NH_KODEX_NO_ACTIVE_CACHED_TOKEN==='true';
}
export function existingTokenGate(status) {
 if(status?.status!=='ok'||status?.provider!=='NH'||status?.gasVersion!=='9.319'||
    status.readOnly!==true||status.enabled!==true||status.tokenIssued!==false||typeof status.tokenCached!=='boolean')
  throw Error('NH_KODEX_EXISTING_TOKEN_STATUS_UNVERIFIED');
 return status.tokenCached?'CACHED_TOKEN_USE_OWNER_ROUTE':'MAY_ISSUE_ONE_EPHEMERAL';
}
async function post(request,url,opts,phase) {
 let response;
 try {response=await request(url,{...opts,method:'POST',redirect:'error',signal:AbortSignal.timeout(20000)});}
 catch {throw Error('NH_KODEX_'+phase+'_TRANSPORT');}
 if(response?.ok!==true)throw Error('NH_KODEX_'+phase+'_HTTP_'+([400,401,403,429].includes(response?.status)?response.status:'OTHER'));
 try{return await response.json()}catch{throw Error('NH_KODEX_'+phase+'_JSON')}
}
export async function readKrxDomesticSnapshotOnce({target,key,secret,request=fetch}={}) {
 const dates=approvedKrxScope(target);
 if(typeof key!=='string'||!key.trim()||typeof secret!=='string'||!secret.trim())throw Error('NH_KODEX_EXISTING_CREDENTIALS_UNAVAILABLE');
 const params=new URLSearchParams({appkey:key.trim(),appsecretkey:secret.trim(),grant_type:'client_credentials',scope:'oob'});
 const issued=await post(request,host+'/oauth2/token?'+params,{headers:{'content-type':'application/x-www-form-urlencoded'}},'AUTH');
 if(typeof issued?.access_token!=='string'||!/^\S+$/.test(issued.access_token)||!Number.isFinite(Number(issued.expires_in))||Number(issued.expires_in)<=30)
   throw Error('NH_KODEX_TOKEN_UNVERIFIED');
 const body=await post(request,host+'/krstock/quote/v1/period',{
  headers:{'content-type':'application/json;charset=utf-8',authorization:'Bearer '+issued.access_token},
  body:JSON.stringify({Input_0:{market_cd:'KRX',iem_cd:exactCode,gubun:'1',view_main_yn:'Y',edate:'20260410',array_cnt:'68'}})
 },'QUOTE');
 const rs=body?.Output_1;
 const codes=[body?.rsp_cd,body?.message?.rsp_cd].filter(x=>x!==undefined&&x!==null&&x!=='');
 if(codes.some(x=>typeof x!=='string'||/^IGW/.test(x))||body?.Output_0?.iem_cd?.trim?.()!==exactCode||!Array.isArray(rs)||rs.length>68)
  throw Error('NH_KODEX_QUOTE_ID_OR_SHAPE');
 const lookup=new Map();
 for(const row of rs){
  const raw=row?.bsop_date;
  const date=typeof raw==='string'?raw.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):'';
  if(!dates.includes(date))continue;
  if(lookup.has(date))throw Error('NH_KODEX_DUPLICATE_CANDLE');
  if(row?.iem_cd!==undefined&&String(row.iem_cd).trim()!==exactCode)throw Error('NH_KODEX_QUOTE_ID_OR_SHAPE');
  lookup.set(date,price(row?.stck_prpr));
 }
 const known=lookup.get(checkedExisting);
 return {kind:'NH_KODEX_KRX_DAILY_READ_ONLY',code:exactCode,dateCount:dates.length,
  observed:dates.filter(d=>lookup.get(d)!=null).map(date=>({date,observedKrw:lookup.get(date)})),
  missing:dates.filter(d=>lookup.get(d)==null),
  existingKrxReference:known==null?'MISSING':known===29310?'MATCH':'CONFLICT',
  quoteRequests:1,tokenIssued:true,tokenPersisted:false,
  // Shape and one stored-reference parity alone do not certify all historical bars.
  unadjustedSameDayProofComplete:false,financialWrites:0,authorizedForSnapshotWrite:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{
 if(!authorizedKrxRead(process.env))throw Error('NH_KODEX_MANUAL_MAIN_ONLY');
 console.log(JSON.stringify(await readKrxDomesticSnapshotOnce({
  target:assertApprovedIncidentDates(process.env.NH_KODEX_TARGET_DATES),key:process.env.NHPLUG_APP_KEY,secret:process.env.NHPLUG_APP_SECRET
 })));
}catch(e){
 console.error(/^NH_KODEX_[A-Z0-9_]{1,65}$/.test(e?.message||'')?e.message:'NH_KODEX_READ_UNVERIFIED');
 process.exitCode=1;
}
