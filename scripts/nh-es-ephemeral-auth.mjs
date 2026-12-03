import {pathToFileURL} from 'node:url';
const host='https://api.nhplug.com:8443';
function clock(v){
 if(typeof v!=='string'||! /^(?:\d{4}|\d{6}|\d{9}|\d{2}:\d{2}(?::\d{2})?)$/.test(v.trim()))return null;
 const s=v.trim().replaceAll(':','').padEnd(6,'0').slice(0,6);
 return /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(s)?s:null;
}
async function jsonOnce(request,url,init,phase){
 let res,data;
 try{res=await request(url,{...init,method:'POST',redirect:'error',signal:AbortSignal.timeout(20000)});}
 catch{throw Error('NH_ES_'+phase+'_TRANSPORT_UNVERIFIED');}
 if(res?.ok!==true){
  const n=[400,401,403,429].includes(res?.status)?res.status:'UNVERIFIED';
  throw Error('NH_ES_'+phase+'_HTTP_'+n);
 }
 try{data=await res.json();}catch{throw Error('NH_ES_'+phase+'_JSON_UNVERIFIED');}
 return data;
}
export function allowFreshEs(env){
 return env.GITHUB_REPOSITORY==='cyyoung111-dev/portfolio'&&env.GITHUB_REF==='refs/heads/main'&&
 env.GITHUB_WORKFLOW_REF==='cyyoung111-dev/portfolio/.github/workflows/nh-es-authorized-query.yml@refs/heads/main'&&
 env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.NH_ES_ONE_TOKEN_APPROVED==='true';
}
export async function freshEsOnce({key,secret,request=fetch,report=()=>{}}={}){
 if(typeof key!=='string'||!key.trim()||typeof secret!=='string'||!secret.trim())throw Error('NH_ES_EXISTING_CREDENTIALS_UNAVAILABLE');
 const qp=new URLSearchParams({appkey:key.trim(),appsecretkey:secret.trim(),grant_type:'client_credentials',scope:'oob'});
 const issued=await jsonOnce(request,host+'/oauth2/token?'+qp,{headers:{'content-type':'application/x-www-form-urlencoded'}},'AUTH');
 if(typeof issued?.access_token!=='string'||!/^\S+$/.test(issued.access_token)||!Number.isFinite(Number(issued.expires_in))||Number(issued.expires_in)<=30)
  throw Error('NH_ES_AUTH_REPLY_UNVERIFIED');
 report({kind:'NH_ES_EPHEMERAL_TOKEN_CONFIRMED',tokenIssued:true,persisted:false});
 const out=await jsonOnce(request,host+'/gbfuture/quote/v1/marketOperationInfo',{
  headers:{'content-type':'application/json;charset=utf-8',authorization:'Bearer '+issued.access_token},
  body:JSON.stringify({Input_0:{fdv_excg_cd:'CME',fdv_pdt_cd:'ES'}})
 },'QUOTE');
 const codes=[out?.rsp_cd,out?.message?.rsp_cd].filter(v=>v!=null&&v!=='');
 // NH documents that business code values are not a portable success contract.
 const msgs=[out?.rsp_msg,out?.message?.rsp_msg].filter(v=>typeof v==='string'&&v.trim());
 const msgClass=msgs.length===0?'ABSENT':msgs.every(v=>/^(정상처리되었습니다|정상조회되었습니다|조회가완료되었습니다|조회완료|조회성공|정상처리)[.!。]?$/.test(v.replace(/\s/g,'')))?'CONFIRMED':'UNRECOGNIZED';
 if(codes.some(v=>typeof v!=='string'||/^IGW/.test(v))||!Array.isArray(out?.Output_0)||out.Output_0.length>30)throw Error('NH_ES_QUOTE_BUSINESS_OR_SHAPE_UNVERIFIED');
 const rows=out.Output_0.filter(x=>x?.fdv_excg_cd==='CME'&&x?.fdv_pdt_cd==='ES');
 if(rows.length!==1)throw Error('NH_ES_QUOTE_PRODUCT_UNVERIFIED');
 const r=rows[0],openLocal=clock(r.mpn_lcl_hur),closeLocal=clock(r.mls_lcl_hur);
 if(!openLocal||!closeLocal)throw Error('NH_ES_QUOTE_CLOCK_UNVERIFIED');
 return {kind:'NH_ES_HOURS_SAMPLE',product:'ES',openLocal,closeLocal,
  openKst:clock(r.mpn_kor_hur),closeKst:clock(r.mls_kor_hur),
  openKstDst:clock(r.mpn_kor_smi_hur),closeKstDst:clock(r.mls_kor_smi_hur),
  dst:['Y','N'].includes(r.smi_yn)?r.smi_yn:null,tokenIssued:true,tokenPersisted:false,
  requests:1,financialWrites:0,sessionVerified:false,providerMessageClass:msgClass};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(!allowFreshEs(process.env))throw Error('NH_ES_MANUAL_MAIN_ONLY');
  console.log(JSON.stringify(await freshEsOnce({key:process.env.NHPLUG_APP_KEY,secret:process.env.NHPLUG_APP_SECRET,
   report:m=>console.log(JSON.stringify(m))})));
 }catch(e){console.error(/^NH_ES_[A-Z0-9_]{1,65}$/.test(e?.message||'')?e.message:'NH_ES_ONE_SHOT_UNVERIFIED');process.exitCode=1;}
}
