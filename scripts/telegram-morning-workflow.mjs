import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {scheduledWindow,lateTestWindow,runTelegramMorning,sendTelegram,fetchNightReference} from './telegram-morning-briefing.mjs';
import {loadCapturedNight} from './nh-capture-artifact.mjs';
import {loadPriorK200Night} from './briefing-k200-night-change.mjs';
import {loadPrefetchedNight} from './telegram-morning-prefetch.mjs';
import {deliveryTrigger} from './telegram-delivery-trigger.mjs';
import {deliverAndRecordWeekday,confirmClaimedWeekdayDelivery} from './telegram-weekday-sent-proof.mjs';
import {inspectMorningMessage} from './telegram-morning-source-coverage.mjs';
import {MORNING_SERIES,expectedMorningDate} from './telegram-morning-report.mjs';
import {fearGreedDisplayStatus} from './briefing-fear-greed.mjs';
import {loadAiFinancialEvidenceArtifact} from './load-ai-financial-evidence-artifact.mjs';
import {auditSentFinancialEvidence} from './briefing-financial-evidence.mjs';
import {loadEarlyAiWatch} from './telegram-ai-watch-prefetch.mjs';
import {verifyLateScheduledMorningSent} from './telegram-morning-late-sent-readonly.mjs';

export async function prepareMorning({now=()=>new Date(),fetchImpl=fetch,githubToken,repository,attempt=1,mode='rescue',run=runTelegramMorning,loadReference=loadCapturedNight,
  loadPrefetch=loadPrefetchedNight,recoverReference=fetchNightReference,loadPriorReference=loadCapturedNight,
  loadFinancialEvidence=async()=>null,onRecoveryDiagnostic=()=>{},gasUrl=process.env.GAS_WEB_APP_URL,
  gasToken=process.env.GAS_ACCESS_TOKEN}={}) {
  if(repository!=='cyyoung111-dev/portfolio'||!githubToken||Number(attempt)!==1)throw Error('TELEGRAM_WORKFLOW_CONFIG');
  if(!['rescue','late_test'].includes(mode))throw Error('TELEGRAM_DISPATCH_MODE_INVALID');
  const lateTest=mode==='late_test';
  const window=lateTest?lateTestWindow(now()):scheduledWindow(now());
  if(!window.allowed)throw Error('TELEGRAM_SCHEDULE_LATE');
  const artifactName=`telegram-morning-claim-${window.date}`;
  let response;
  try{response=await fetchImpl(`https://api.github.com/repos/${repository}/actions/artifacts?name=${artifactName}&per_page=100`,{
    headers:{authorization:`Bearer ${githubToken}`,accept:'application/vnd.github+json'},redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw Error('TELEGRAM_CLAIM_LOOKUP_FAILED');}
  if(!response.ok)throw Error('TELEGRAM_CLAIM_LOOKUP_FAILED');
  let data;try{data=await response.json();}catch{throw Error('TELEGRAM_CLAIM_LOOKUP_FAILED');}
  if(!Number.isSafeInteger(data.total_count)||!Array.isArray(data.artifacts))throw Error('TELEGRAM_CLAIM_SCHEMA');
  if(data.total_count===0&&data.artifacts.length)throw Error('TELEGRAM_CLAIM_SCHEMA');
  if(data.total_count>0){
    if(!data.artifacts.some(a=>a.name===artifactName))throw Error('TELEGRAM_CLAIM_SCHEMA');
    return {ready:false,status:'ALREADY_CLAIMED',date:window.date};
  }
  // Start independent public evidence loading while NH reference recovery runs.
  // Failure is optional and must not delay or cancel the core briefing.
  const financialState={value:null};
  // Never await optional finance before collecting market data: only use it
  // if the independent request has resolved by the final render checkpoint.
  if(!lateTest)void Promise.resolve().then(()=>loadFinancialEvidence(window.date,
    {token:githubToken,repository,fetchImpl,now}))
    .then(value=>{financialState.value=value??null;},()=>{});
  let message;
  let reference=await loadReference(window.date,{token:githubToken,repository,fetchImpl,now});
  const hadCapture=Boolean(reference);
  let referenceOrigin=reference?'CAPTURE_ARTIFACT':'NONE',recoveryDiagnostic='NOT_ATTEMPTED';
  if(!reference&&!lateTest){
    reference=await loadPrefetch(window.date,{now});
    if(reference)referenceOrigin='GAS_PREFETCH_0730';
  }
  // Only when the pre-captured artifact is absent: one bounded, read-only
  // request through the existing GAS NH 06:00 proxy (no GitHub NH OAuth).
  // Never create an after-the-fact 06:00 observation or extend the 08:00 cutoff.
  const recoveryCutoff=Date.parse(window.date+'T08:00:00+09:00');
  const recoveryStart=Date.parse(window.date+'T07:40:00+09:00');
  const recoveryAt=now().getTime();
  if(!reference&&!lateTest&&gasUrl&&gasToken
    &&recoveryAt>=recoveryStart&&recoveryAt<recoveryCutoff){
    let recovered=null,reason='RECOVERY_NO_VALID_REFERENCE';
    recoveryDiagnostic='RECOVERY_NO_VALID_REFERENCE';
    try{
      recovered=await recoverReference(window.date,{
        now,url:gasUrl,token:gasToken,request:fetchImpl,
        // Only preapproved fixed diagnostic enums; never log raw NH/GAS
        // errors, prices, credentials, account data or source payloads.
        onError:code=>{
          if(typeof code==='string'&&/^NH_(?:PROXY|NIGHT)_[A-Z0-9_]{1,70}$/.test(code))
            reason=code;
        }
      });
    }catch{reason='RECOVERY_CALL_FAILED';}
    const accepted=recovered?.source==='NH'&&recovered.tradingDate===window.date
      &&recovered.sourceUpdatedAt===window.date+'T06:00:00+09:00'
      &&Number.isFinite(Date.parse(recovered.receivedAt))
      &&Date.parse(recovered.receivedAt)>=Date.parse(window.date+'T07:30:00+09:00')
      &&Date.parse(recovered.receivedAt)<recoveryCutoff
      &&now().getTime()<recoveryCutoff;
    if(accepted){
      reference=recovered;
      referenceOrigin='GAS_RECOVERY';
    }else if(recovered){reason='RECOVERY_METADATA_REJECTED';}
    recoveryDiagnostic=accepted?'RECOVERY_VERIFIED':(
      /^NH_(?:NIGHT|PROXY)_[A-Z0-9_]{1,70}$/.test(reason)?reason
      :['RECOVERY_NO_VALID_REFERENCE','RECOVERY_CALL_FAILED',
        'RECOVERY_METADATA_REJECTED'].includes(reason)?reason:'RECOVERY_FAILED');
    try{onRecoveryDiagnostic({status:accepted?'VERIFIED':'NOT_VERIFIED',
      reason:accepted?null:recoveryDiagnostic});}catch{};
  }
  const priorNightState={value:null};
  // Optional already-captured prior session; never await it on the SEND path.
  if(reference&&!lateTest)void loadPriorK200Night(window.date,{load:loadPriorReference,
    token:githubToken,repository,fetchImpl,now}).then(value=>{priorNightState.value=value;},()=>{});
  const result=await run({now,fetchImpl,event:'schedule',attempt,allowLateTest:lateTest,
    priorNightReferenceNow:()=>priorNightState.value,
    financialEvidenceNow:()=>financialState.value,
     // Read-only optional early capture; null never blocks 07:40 delivery.
     watchEvidence:lateTest?null:loadEarlyAiWatch(window.date,{now}),
    referenceFetch:async()=>reference,send:async(_token,_chat,text)=>{message=text;},
    onSourceDiagnostic:entry=>{
      if(entry?.kind==='OPTIONAL_DISPLAY_AUDIT'&&entry.briefing==='morning'){
        const groups=entry.groups||{};
        const keys=['futures','treasury','vkospi','turnover','breadth','liquidity','investors'];
        const states=['SOURCE_UNAVAILABLE','NOT_DISPLAYED','DISPLAYED','PARTIAL_DISPLAYED','NOT_EXPECTED'];
        if(keys.every(k=>groups[k]&&states.includes(groups[k].status)
          &&Number.isInteger(groups[k].sourced)&&Number.isInteger(groups[k].total)
          &&groups[k].sourced>=0&&groups[k].sourced<=groups[k].total))
          console.log(JSON.stringify({kind:'MORNING_OPTIONAL_RENDER_AUDIT',
            date:window.date,
            indicators:Object.fromEntries(keys.map(k=>[k,{
              sourced:groups[k].sourced,total:groups[k].total,status:groups[k].status
            }]))}));
        return;
      }
      if(entry?.kind==='MORNING_KRX_SOURCE_REASONS'){
        // Fixed enumerations only: never print KRX auth key, URL, raw
        // provider payload, account, or error body in a public CI log.
        const sources=['VKOSPI','TURNOVER','BREADTH'];
        const statuses=new Set([
          'DATE_UNVERIFIED','SESSION_UNVERIFIED','KEY_UNAVAILABLE',
          'GAS_VERIFIED','GAS_BOTH_VERIFIED','GAS_UNAVAILABLE',
          'GAS_PARTIAL_OR_EMPTY','GAS_STATUS_UNVERIFIED','GAS_NO_EXACT_VALID_ROW',
          'KRX_DIRECT_CONFIG_OR_SESSION_UNVERIFIED','KRX_DIRECT_SESSION_UNVERIFIED',
          'KRX_DIRECT_ACCESS_DENIED','KRX_DIRECT_HTTP_UNAVAILABLE',
          'KRX_DIRECT_PAYLOAD_UNVERIFIED','KRX_DIRECT_NO_EXACT_ROW',
          'KRX_DIRECT_NETWORK_OR_PARSE_FAILED','KRX_DIRECT_VERIFIED',
          'DIRECT_BOTH_VERIFIED','DIRECT_UNVERIFIED','DIRECT_EXCEPTION',
          'PAYLOAD_UNVERIFIED','VERIFIED','NO_EXACT_ROW',
          'NETWORK_OR_PARSE_FAILED'
        ]);
        const safe=Array.isArray(entry.reasons)?entry.reasons.slice(0,16)
          .filter(r=>sources.includes(r?.source)&&statuses.has(r.status)
            &&(r.market===undefined||['KOSPI','KOSDAQ'].includes(r.market)))
          .map(r=>({source:r.source,status:r.status,
            ...(r.market?{market:r.market}:{})})):[];
        console.log(JSON.stringify({kind:'MORNING_KRX_SOURCE_REASONS',
          date:window.date,results:safe}));
        return;
      }
      if(entry?.kind==='MORNING_OPTIONAL_COVERAGE'){
        const c=entry.coverage||{};
        const bounds={futures:4,treasury:3,vkospi:1,turnover:2,breadth:2,investors:2};
        if(Object.entries(bounds).every(([k,max])=>Number.isInteger(c[k])&&c[k]>=0&&c[k]<=max)
          &&typeof c.kofiaDeposits==='boolean'&&typeof c.kofiaMargin==='boolean')
          console.log(JSON.stringify({kind:'MORNING_OPTIONAL_COVERAGE',date:window.date,
            counts:Object.fromEntries(Object.keys(bounds).map(k=>[k,c[k]])),
            kofia:{deposits:c.kofiaDeposits,margin:c.kofiaMargin}}));
        return;
      }
      if(entry?.kind==='MORNING_VIX_FALLBACK'){
        if(['VERIFIED','UNVERIFIED'].includes(entry.status))console.log(JSON.stringify({kind:entry.kind,date:window.date,status:entry.status}));
        return;
      }
      if(entry?.kind==='MORNING_FUTURES_SESSION'){
        if(['HOLIDAY_HALT','WEEKEND_CLOSED','RECENT_QUOTE_EXPECTED','UNVERIFIED'].includes(entry.status))console.log(JSON.stringify({kind:entry.kind,date:window.date,status:entry.status}));
        return;
      }
      if(entry?.kind==='YAHOO_MORNING_DAILY_COVERAGE'){
        const statuses=['PRIMARY_VERIFIED','BACKUP_VERIFIED','BOTH_UNVERIFIED'];
        const reasons=['NO_ROW','UNVERIFIED_DATE_OR_VALUE','REQUEST_THROWN'];
        const seen=new Set();
        const safe=Array.isArray(entry.statuses)?entry.statuses.slice(0,MORNING_SERIES.length)
          .filter(x=>{
            if(x?.kind!=='YAHOO_MORNING_DAILY_READ'
              ||!MORNING_SERIES.some(y=>y.id===x.id)||seen.has(x.id)
              ||!statuses.includes(x.status)
              ||(x.primaryReason!==null&&!reasons.includes(x.primaryReason))
              ||(x.backupReason!==null&&!reasons.includes(x.backupReason)))return false;
            seen.add(x.id);return true;
          }).map(x=>({
            id:x.id,status:x.status,
            primary:x.primaryReason,backup:x.backupReason,
            expectedDate:expectedMorningDate(x.id,window.date,now())
          })):[];
        console.log(JSON.stringify({kind:'YAHOO_MORNING_DAILY_COVERAGE',
          checked:safe.length,results:safe}));
        return;
      }
      const allowed=['CONFIG_MISSING','ENDPOINT_INVALID','EXPECTED_DATE_INVALID','HTTP_UNAVAILABLE',
        'GAS_RESPONSE_INVALID','ALL_VERIFIED','PARTIAL_OR_MISSING','NETWORK_OR_PARSE_FAILED','PREFETCH_VERIFIED'];
      const reasons=['PROVENANCE_OR_SERIES_INVALID','SERIES_LENGTH_INVALID',
        'ROW_SCHEMA_OR_DUPLICATE','EXPECTED_CLOSE_UNAVAILABLE','PRIOR_CLOSE_UNAVAILABLE'];
      const ids=['SPX','NASDAQ','NDX'];
      if(!entry||entry.kind!=='NH_MORNING_INDEX_READ'||!allowed.includes(entry.status))return;
      const missing=Array.isArray(entry.missing)?entry.missing.filter(x=>ids.includes(x?.id)
        &&reasons.includes(x?.reason)).map(x=>({id:x.id,reason:x.reason})):[];
      const verified=Array.isArray(entry.verified)?entry.verified.filter(id=>ids.includes(id)):[];
      console.log(JSON.stringify({kind:'NH_MORNING_INDEX_READ',status:entry.status,
        missing,verified,expectedDate:/^\d{4}-\d{2}-\d{2}$/.test(entry.expectedDate||'')?entry.expectedDate:null,
        ...(['0','1'].includes(entry.freshMode)?{freshMode:entry.freshMode}:{}),
        ...(Number.isSafeInteger(entry.elapsedMs)&&entry.elapsedMs>=0&&entry.elapsedMs<=120000?{elapsedMs:entry.elapsedMs}:{}),
        ...(Number.isInteger(entry.httpStatus)&&entry.httpStatus>=100&&entry.httpStatus<=599?{httpStatus:entry.httpStatus}:{}),
        ...(['FETCH_TIMEOUT','FETCH_FAILED','BODY_TIMEOUT','JSON_PARSE_FAILED','VALIDATION_FAILED'].includes(entry.failurePhase)?{failurePhase:entry.failurePhase}:{})}));
    }});

  if(!message)return {ready:false,status:result.status,date:window.date};
  const source=['NH'].includes(result.referenceSource)?result.referenceSource:'NONE';
  if(lateTest){
    // Do not count an all-unavailable message as a successful end-to-end market briefing test.
    // The formatter's QC count is the final authority after its source/date filters.
    const qc=/■ QC: 기준 거래일과 일치한 일봉 (\d+)\/(\d+) · 야간선물 (확보|미확보)/.exec(message||'');
    if(!qc||Number(qc[2])<1||Number(qc[1])>Number(qc[2])
      ||(Number(qc[1])===0&&qc[3]==='미확보'))throw Error('TELEGRAM_TEST_DATA_UNAVAILABLE');
    message=`[수동 지연 발송 테스트 · ${window.date} · 정규 장전 발송 아님]\n${message}`;
  }
  if(message.length>4000)throw Error('TELEGRAM_PREPARED_INVALID');
  const coverage=inspectMorningMessage(window.date,message,{now:now()});
  // Independent capture is only one path. Report its state separately from
  // the reference actually included in the prepared message. SENT is separate.
  if(!lateTest)console.log(JSON.stringify({kind:'NH_NIGHT_REFERENCE_CHAIN',
    date:window.date,captureArtifact:hadCapture?'VERIFIED':'NOT_VERIFIED',
    referenceInPreparedBriefing:!coverage?'UNVERIFIED'
      :coverage.nhNightReference==='VERIFIED'&&source==='NH'?'VERIFIED'
      :coverage.nhNightReference==='NOT_VERIFIED'&&source==='NONE'?'NOT_VERIFIED'
      :'INCONSISTENT',
    source:source==='NH'?referenceOrigin:'NONE',recovery:recoveryDiagnostic}));
  return {ready:true,status:'PREPARED',date:window.date,artifactName,message,coverage,referenceSource:source,
    referenceOrigin:source==='NH'?referenceOrigin:'NONE',...(lateTest?{mode:'late_test'}:{})};
}
export async function deliverPrepared(payload,{now=()=>new Date(),token,chatId,attempt=1,mode='',send=sendTelegram}={}) {
  const lateTest=payload?.mode==='late_test';
  if((lateTest&&mode!=='late_test')||(!lateTest&&mode==='late_test')||(payload?.mode&& !lateTest))throw Error('TELEGRAM_PREPARED_INVALID');
  const window=lateTest?lateTestWindow(now()):scheduledWindow(now());
  if(Number(attempt)!==1||!window.allowed||payload?.date!==window.date
    ||payload?.artifactName!==`telegram-morning-claim-${window.date}`
    ||typeof payload.message!=='string'||!payload.message.length||payload.message.length>4000
    ||(lateTest&&!payload.message.startsWith(`[수동 지연 발송 테스트 · ${window.date} · 정규 장전 발송 아님]\n`)))throw Error('TELEGRAM_PREPARED_INVALID');
  await send(token,chatId,payload.message);
  console.log(JSON.stringify({kind:'MORNING_FINANCIAL_SENT_AUDIT',
    date:window.date,...auditSentFinancialEvidence(payload.message,
      expectedMorningDate('SPX',window.date))}));
  // Diagnostic only after Telegram send confirmation; no score or payload log.
  console.log(JSON.stringify({kind:'CNN_FEAR_GREED_DELIVERY',briefing:'morning',
    date:window.date,status:fearGreedDisplayStatus(payload.message)}));
  return {status:'SENT',date:window.date};
}
// A delayed downstream workflow is not proof a morning message was sent.
// Late PREPAREs can succeed only with an independently verified, dated SENT
// artifact; late SENDs are never allowed to become green no-ops.
export function morningScheduledPreparePhase(mode,event,clock,instant){
 if(mode!=='prepare'||!['schedule','workflow_run'].includes(event))return null;
 if(clock.allowed)return 'IN_WINDOW';
 // Use the same KST date as scheduledWindow; an early trigger has no
 // current-day SENT proof to look up and must never reach claim/sending.
 const opens=Date.parse(clock.date+'T07:40:00+09:00');
 return instant.getTime()<opens?'EARLY':'LATE';
}
export const requiresLateMorningSentProof=(mode,event,clock,instant)=>
 morningScheduledPreparePhase(mode,event,clock,instant)==='LATE';
export const mustFailLateMorningSend=(mode,event,allowed,dispatchMode='')=>
 mode==='send'&&!allowed&&!(event==='workflow_dispatch'&&dispatchMode==='late_test');
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(!['schedule','workflow_run','workflow_dispatch','push'].includes(process.env.GITHUB_EVENT_NAME))throw Error('TELEGRAM_EVENT_INVALID');
  // Manual workflow_dispatch must be a specifically selected guarded rescue.
  // Never let the connection-test mode (or an omitted mode) send market data.
  if(process.env.GITHUB_EVENT_NAME==='workflow_dispatch'
     &&!['rescue','late_test'].includes(process.env.TELEGRAM_DISPATCH_MODE))throw Error('TELEGRAM_DISPATCH_MODE_INVALID');
  const instant=new Date(),clock=scheduledWindow(instant);
  // GitHub can deliver a scheduled retry hours late after the 07:40 send.
  // Only a same-run, dated, regular-window CLAIM+SENT proof makes it a safe
  // no-op; a missing provider-confirmed receipt remains a visible failure.
  const triggered=deliveryTrigger('morning',process.env,
    JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')),clock.allowed);
  if(mustFailLateMorningSend(process.argv[2],
    process.env.GITHUB_EVENT_NAME,clock.allowed,
    process.env.TELEGRAM_DISPATCH_MODE))
    throw Error('TELEGRAM_SEND_OUTSIDE_WINDOW');
  if(morningScheduledPreparePhase(process.argv[2],
    process.env.GITHUB_EVENT_NAME,clock,instant)==='EARLY'){
   fs.appendFileSync(process.env.GITHUB_OUTPUT,'ready=false\n');
   console.log(JSON.stringify({status:'EARLY_SCHEDULE_NO_SEND',date:clock.date,
     readOnly:true,telegramSends:0,financeWrites:0}));
   process.exit(0);
  }
  if(requiresLateMorningSentProof(process.argv[2],
    process.env.GITHUB_EVENT_NAME,clock,instant)){
   const proof=await verifyLateScheduledMorningSent({date:clock.date,
     repository:process.env.GITHUB_REPOSITORY,token:process.env.GITHUB_TOKEN});
   fs.appendFileSync(process.env.GITHUB_OUTPUT,'ready=false\n');
   console.log(JSON.stringify({status:'LATE_SCHEDULE_ALREADY_SENT',
     date:proof.date,verifiedSent:true,readOnly:true}));
   process.exit(0);
  }
  if(!triggered){
   if(process.argv[2]==='prepare')fs.appendFileSync(process.env.GITHUB_OUTPUT,'ready=false\n');
   console.log(JSON.stringify({status:'OUTSIDE_DELIVERY_WINDOW'}));
   process.exit(0);
  }
  if(process.argv[2]==='prepare'){
   const prepared=await prepareMorning({githubToken:process.env.GITHUB_TOKEN,repository:process.env.GITHUB_REPOSITORY,attempt:process.env.GITHUB_RUN_ATTEMPT,mode:process.env.TELEGRAM_DISPATCH_MODE||'rescue',
      loadFinancialEvidence:loadAiFinancialEvidenceArtifact,
      onRecoveryDiagnostic:details=>console.log(JSON.stringify({kind:'NH_MORNING_REFERENCE_RECOVERY',...details}))});
   const result=await confirmClaimedWeekdayDelivery(prepared,{
    kind:'morning',mode:process.env.TELEGRAM_DISPATCH_MODE||'rescue',
    verify:date=>verifyLateScheduledMorningSent({date,
     repository:process.env.GITHUB_REPOSITORY,token:process.env.GITHUB_TOKEN})
   });
   if(result.ready){
    fs.mkdirSync('.telegram-runtime',{recursive:true});
    fs.writeFileSync('.telegram-runtime/payload.json',JSON.stringify(result));
    fs.writeFileSync('.telegram-runtime/claim.json',JSON.stringify({date:result.date,runId:process.env.GITHUB_RUN_ID}));
   }
   fs.appendFileSync(process.env.GITHUB_OUTPUT,`ready=${result.ready}\nartifact_name=${result.artifactName||''}\n`);
   console.log(JSON.stringify({status:result.status,date:result.date,referenceSource:result.referenceSource||'NONE',referenceOrigin:result.referenceOrigin||'NONE',coverage:result.coverage||null}));
  }else if(process.argv[2]==='send'){
   const payload=JSON.parse(fs.readFileSync('.telegram-runtime/payload.json','utf8'));
   const sent=await deliverAndRecordWeekday(payload,{
     kind:'morning',deliver:(payload,options)=>deliverPrepared(payload,{...options,mode:process.env.TELEGRAM_DISPATCH_MODE||''}),
     token:process.env.TELEGRAM_BOT_TOKEN,chatId:process.env.TELEGRAM_CHAT_ID,
     attempt:process.env.GITHUB_RUN_ATTEMPT,
     path:'.telegram-runtime/sent.json',runId:process.env.GITHUB_RUN_ID||''
   });
   console.log(JSON.stringify(sent));
  }else throw Error('TELEGRAM_WORKFLOW_MODE');
 }catch(e){console.error(/^TELEGRAM_[A-Z_]+$/.test(e?.message||'')?e.message:'TELEGRAM_WORKFLOW_FAILED');process.exitCode=1;}
}
