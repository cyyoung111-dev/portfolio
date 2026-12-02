import {pathToFileURL} from 'node:url';
import {callNhGasProxy,fetchNhNightFromGas,fetchNhNightProbeFromGas} from './nh-gas-proxy.mjs';
import {probeNhCmeQuoteContract} from './nh-cme-quote-proxy-proposal.mjs';
import {krxSessionStatus} from './krx-session-calendar.mjs';

// This CLI never requests NH OAuth tokens; only the GAS backend holds them.
export function isSupportedNhCentralStatus(response) {
  const version = /^9\.(\d{3,})$/.exec(String(response?.gasVersion||''));
  return response?.status==='ok' && response?.provider==='NH' &&
    response?.readOnly===true && response?.enabled===true &&
    response?.tokenIssued===false && typeof response?.tokenCached==='boolean' &&
    !!version && Number(version[1])>=281;
}
export async function runCentralNhDiagnostic({mode='status',request=fetch,
  now=()=>new Date(),url=process.env.GAS_WEB_APP_URL,
  token=process.env.GAS_ACCESS_TOKEN,log=console.log}={}){
  if(mode==='cme'||mode==='cme-session'){
    const result=await probeNhCmeQuoteContract({url,token,now:now(),fetchImpl:request,sessionOnly:mode==='cme-session'});
    log(JSON.stringify(result));
    if(mode==='cme-session'){
      if(result.timezoneVerified!==4||result.sessionVerified!==4)throw Error('NH_CME_SESSION_INCOMPLETE');
      return true;
    }
    if(result.shapeVerified!==4)throw Error('NH_CME_QUOTES_INCOMPLETE');
    return true;
  }
  if(mode==='status'||mode==='daytime'){
    const response=await callNhGasProxy('getNhAuthStatusProxy',{url,token,request,
      onTransportDiagnostic:details=>log(JSON.stringify({...details,scope:'NH_DIAGNOSTIC_AUTH'}))});
    if(!isSupportedNhCentralStatus(response))
      throw Error('NH_PROXY_STATUS_INVALID');
    log('NH_CENTRAL STATUS_OK TOKEN_CACHED_'+(response.tokenCached?'YES':'NO')+' NO_NH_OAUTH_REQUEST');
    if(mode==='status')return true;
    // Only the existing same-day 06:00–13:00 diagnostic route, with cached
    // token. No bootstrap, historical replay, artifact, finance or Telegram.
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
      .formatToParts(now()).map(x=>[x.type,x.value]));
    const date=p.year+'-'+p.month+'-'+p.day,minute=Number(p.hour)*60+Number(p.minute);
    if(minute<360||minute>=780||krxSessionStatus(date)!=='OPEN'){
      log(JSON.stringify({kind:'NH_DAYTIME_READBACK',date,status:'OUTSIDE_VERIFIED_WINDOW',attempted:false,tokenIssued:false}));return true;
    }
    if(!response.tokenCached){
      log(JSON.stringify({kind:'NH_DAYTIME_READBACK',date,status:'CACHED_TOKEN_REQUIRED',attempted:false,tokenIssued:false}));return true;
    }
    let reason='NH_PROXY_NIGHT_UNAVAILABLE';
    const ref=await fetchNhNightProbeFromGas(date,{now,url,token,request,
      onError:code=>{reason=code;},
      onTransportDiagnostic:details=>log(JSON.stringify({...details,scope:'NH_DIAGNOSTIC_DAYTIME'}))});
    log(JSON.stringify({kind:'NH_DAYTIME_READBACK',date,status:ref?'REFERENCE_VERIFIED':'REFERENCE_UNVERIFIED',
      reason:ref?null:reason,attempted:true,tokenIssued:false,financialWrites:0,telegramSends:0}));
    if(!ref)throw Error('NH_PROXY_NIGHT_UNAVAILABLE');
    return true;
  }
  if(mode==='night'){
    const time=now(),z=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
      timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(time).map(x=>[x.type,x.value]));
    const minutes=Number(z.hour)*60+Number(z.minute);
    if(minutes<450||minutes>=480)throw Error('NH_PROXY_NIGHT_WINDOW');
    const date=z.year+'-'+z.month+'-'+z.day;
    const ref=await fetchNhNightFromGas(date,{now,request,url,token});
    if(!ref)throw Error('NH_PROXY_NIGHT_UNAVAILABLE');
    log('NH_CENTRAL NIGHT_REFERENCE_OK VERIFIED_0600_NOT_OFFICIAL_SETTLEMENT');
    return true;
  }
  throw Error('NH_PROXY_MODE_NOT_SUPPORTED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  try{
    if(process.env.GITHUB_REF!=='refs/heads/main')throw Error('NH_PROXY_MAIN_ONLY');
    await runCentralNhDiagnostic({mode:process.env.NH_CENTRAL_DIAG_MODE||'status'});
  }catch(e){console.error(/^NH_(?:PROXY|CME)_[A-Z_]+$/.test(e?.message||'')?e.message:'NH_PROXY_DIAGNOSTIC_FAILED');process.exitCode=1;}
}
