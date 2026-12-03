import {pathToFileURL} from 'node:url';
import {supportsPublishedFundNavGasVersion} from './issue860-fund-nav-release-compat.mjs';
import {classifyFundError} from './diagnose-backfill-status.mjs';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';
import {validateAppendOnlyNavPreview,hasCompleteFundDerivedProof} from './nav-append-only-preview-contract.mjs';
import {verifiedHistoricalNavRecovery} from './nav-historical-recovery.mjs';
import {readCrosscheckedKbNav} from './read-kb-crosschecked-nav.mjs';
export const sourceUrl='https://www.funetf.co.kr/api/public/product/view/fundnav';
export function parseNav(data,from,to) {
  if(!Array.isArray(data)||!data.length)throw Error('NAV_SOURCE_EMPTY');
  const seen=new Map();
  for(const row of data){
    const raw=String(row.gijunYmd??'');
    if(!/^\d{8}$/.test(raw)||typeof row.gijunGa!=='number'||!Number.isFinite(row.gijunGa)||row.gijunGa<=0)throw Error('NAV_SOURCE_SCHEMA');
    const date=raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6);
    if(new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw Error('NAV_SOURCE_DATE');
    // Published endpoints can return boundary rows beyond the requested window.
    // Validate every row first, then ignore out-of-window dates without aborting
    // the entire in-range NAV import.
    if(date<from||date>to)continue;
    if(seen.has(date)&&seen.get(date)!==row.gijunGa)throw Error('NAV_SOURCE_CONFLICT');
    seen.set(date,row.gijunGa);
  }
  if(!seen.size)throw Error('NAV_SOURCE_NO_RANGE_ROWS');
  return [...seen].sort().map(([date,nav])=>({date,nav}));
}
// Public class NAV does not require the private GAS session. Persisting this
// source independently lets a stalled writer catch up after the gate reopens.
export async function readPublishedKbNav(options){
 try{return await readFunEtfNav(options);}
 catch(error){
  if(!/^NAV_SOURCE_(?:NETWORK_UNVERIFIED|HTTP_(?:403|502|503|504))$/.test(error.message))throw error;
  try{return await readCrosscheckedKbNav({...options,fetchImpl:options.fetchImpl??fetch});}
  catch(secondary){
   if(secondary.message==='NAV_CROSSCHECK_UNAVAILABLE')throw error;
   throw secondary;
  }
 }
}
async function readFunEtfNav({from,to,fetchImpl=fetch}){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to)
    throw Error('NAV_SOURCE_RANGE');
  const source=new URL(sourceUrl);
  source.search=new URLSearchParams({fundCd:'KR5223AQ0185',gijunYmd:to.replaceAll('-',''),schNavMode:'',schNavStDt:from.replaceAll('-',''),schNavEdDt:to.replaceAll('-','')});
  let r;
  try{
    r=await fetchImpl(source,{headers:{'User-Agent':'Mozilla/5.0','Referer':'https://www.funetf.co.kr/product/fund/view/KR5223AQ0185'},signal:AbortSignal.timeout(60000)});
  }catch{
    throw Error('NAV_SOURCE_NETWORK_UNVERIFIED');
  }
  if(!r.ok)throw Error('NAV_SOURCE_HTTP_'+(Number.isInteger(r.status)?r.status:'UNKNOWN'));
  let data;
  try{data=await r.json();}
  catch{throw Error('NAV_SOURCE_JSON_UNVERIFIED');}
  const rows=parseNav(data,from,to);
  return {rows,sourceHref:source.href};
}

export async function runPublicSourceOnly({now=new Date(),fetchImpl=fetch}={}){
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const offset=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const from=offset(-31),to=today;
  const {rows:received,sourceUsed}=await readPublishedKbNav({from,to,fetchImpl});
  // Publishing a dated quote is not proof of same-day final NAV. Keep
  // current KST calendar-day quotes out of the archive's eligible history.
  const rows=received.filter(row=>row.date<today);
  if(!rows.length)throw Error('NAV_SOURCE_NO_PRIOR_DAY_ROWS');
  return {mode:'SOURCE_ONLY',writerInvoked:false,code:'F00002',classCode:'AQ018',
    sourceUsed:sourceUsed??'FUNETF',sourceRows:rows.length,sameDayExcluded:received.length-rows.length,
    historicalCutoffExclusive:today,from,to,latestDate:rows.at(-1).date,rows};
}
// Latest-close NAV still awaiting official publication is not a bad writer.
// A narrow read-only deferral is permitted; stale history stays fail-closed.
export function isRecentUnpublishedKbCloseDay(row,{closeDate,today,latestPublishedDate}={}){
 if(!row||typeof row.date!=='string'||row.date!==closeDate
   ||!/^\d{4}-\d{2}-\d{2}$/.test(today||'')
   ||!/^\d{4}-\d{2}-\d{2}$/.test(closeDate||'')
   ||!/^\d{4}-\d{2}-\d{2}$/.test(latestPublishedDate||'')
   ||row.date<=latestPublishedDate||row.date>today
   ||row.publicationExpected!==true||row.valuationRequired!==true
   ||row.unitsApplied!==true||row.reconciled!==true
   ||!['UNPUBLISHED','NAV_MISSING'].includes(row.navState))return false;
 const ageDays=(Date.parse(today+'T00:00:00Z')
   -Date.parse(closeDate+'T00:00:00Z'))/86400000;
 const weekday=new Date(closeDate+'T00:00:00Z').getUTCDay();
 const maxLagDays=weekday===5?3:1;
 return Number.isSafeInteger(ageDays)&&ageDays>=0&&ageDays<=maxLagDays
   &&['WRITE_REQUIRED','NOT_CREATED'].some(t=>
     row.evaluationState===t||row.snapshotState===t);
}
export async function run({url,token,now=new Date(),fetchImpl=fetch,apply=false,
  historicalRecovery=false,retryDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
  const endpoint=validateWebAppUrl(url);
  if(typeof token!=='string'||!token.trim())throw Error('NAV_AUTH_MISSING');
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const offset=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const from=offset(-31),to=today;
  // Only predefined operation/error enums reach public Actions logs. Never
  // expose GAS response bodies, raw exceptions, credentials or fund values.
  const request=async(action,args={},credential=token,timeoutMs=300000,statusStage)=>{
    const phase=action==='getAutomationStatus'?'STATUS'
      :action==='previewFundNavImport'?'PREVIEW'
      :action==='getFundValuationStatus'?'VALUATION'
      :action==='collectKbFundNav'?(args.mode==='import'?'IMPORT':'REFRESH')
      :'UNKNOWN';
    const startedMs=Date.now();
    const stageAudit=(outcome,httpStatus)=>{
      if(!apply)return;
      console.error('FUND_NAV_STAGE code=F00002 phase='+(phase==='STATUS'&&['STATUS_AUTH_PROBE','STATUS_AUTHENTICATED'].includes(statusStage)?statusStage:phase)+' outcome='+outcome
        +' elapsedMs='+Math.max(0,Date.now()-startedMs)
       +(Number.isInteger(httpStatus)&&httpStatus>=400&&httpStatus<=599?' httpStatus='+httpStatus:''));
    };
    let r;
    try {
      r=await fetchImpl(endpoint,{method:'POST',redirect:'follow',headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},body:new URLSearchParams({action,...args,accessToken:credential}),signal:AbortSignal.timeout(timeoutMs)});
    } catch(error) {
      const kind=['TimeoutError','AbortError'].includes(error?.name)?'TIMEOUT':'NETWORK';
      stageAudit(kind);
      // A timed-out import/refresh may already have committed. No blind retry.
      throw Error('NAV_'+phase+'_'+kind+'_UNVERIFIED');
    }
    if(!r.ok){
      // Only a READ-ONLY preview may retry known transient upstream statuses.
      // Auth, invalid requests and all financial writes remain fail-closed.
      const transient=phase==='PREVIEW'&&[429,502,503,504].includes(r?.status);
      stageAudit(transient?'HTTP_TRANSIENT_UNVERIFIED':'HTTP_UNVERIFIED',r?.status);
      throw Error('NAV_'+phase+'_'+(transient?'HTTP_TRANSIENT_UNVERIFIED':'HTTP_UNVERIFIED'));
    }
    try{
      const payload=await r.json();
      const saved=['success','partial','failed'].includes(payload?.saveState)
        ?payload.saveState.toUpperCase():'UNREPORTED';
      stageAudit((payload?.status==='ok'?'ACK_':'REJECTED_')+saved);
      return payload;
    }catch(error){
      const kind=['TimeoutError','AbortError'].includes(error?.name)?'TIMEOUT'
        :error?.name==='TypeError'?'NETWORK':'JSON';
      if(phase==='PREVIEW'&&kind==='JSON'){
        // Metadata only: never log GAS response bodies, tokens, or fund NAV.
        const type=typeof r.headers?.get==='function'
          ?String(r.headers.get('content-type')||'').toLowerCase():'';
        const mime=type.includes('json')?'JSON':
          type.startsWith('text/html')?'HTML':'UNKNOWN';
        console.error('FUND_NAV_PREVIEW_MIME code=F00002 class='+mime);
      }
      stageAudit(kind);
      throw Error('NAV_'+phase+'_'+kind+'_UNVERIFIED');
    }
  };
  // A protected GAS STATUS is a read-only gate, never the writer. The live
  // 2026-11-14 cron hung for 300s here after previously verified NAV/close.
  // Bound both auth-probe and state reads, without retrying any NAV writer.
  const statusReadBudgetMs=120000;
  const probe=await request('getAutomationStatus',{},token==='NAV_AUTH_PROBE'?'NAV_AUTH_PROBE_ALT':'NAV_AUTH_PROBE',statusReadBudgetMs,'STATUS_AUTH_PROBE');
  if(probe.status!=='error'||probe.message!=='인증 실패')throw Error('NAV_AUTH_GUARD');
  const status=await request('getAutomationStatus',{},token,statusReadBudgetMs,'STATUS_AUTHENTICATED');
  if(status.status!=='ok'||!supportsPublishedFundNavGasVersion('KB',status.gasVersion))throw Error('NAV_VERSION');
  const a=status.automation;
  if(!a||a.closeRun?.state==='RUNNING'||a.tradeSnapshotWorkerLastResult?.status==='RUNNING'||a.tradeLedgerWriteUnverified||a.pendingTradeSnapshotRebuildFrom||a.tradeSnapshotDeferredCount>0)throw Error('NAV_WRITER_BUSY');
  if(['RUNNING','IN_PROGRESS'].includes(a.fundAttempt?.state))return {mode:'DEFERRED',complete:false,reason:'NAV_WRITER_BUSY',imported:0,derivedRepaired:0};
  const closeDate=a.closeRun?.runDate;
  if(typeof closeDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(closeDate)
    ||!Number.isFinite(Date.parse(closeDate+'T00:00:00Z'))
    ||new Date(closeDate+'T00:00:00Z').toISOString().slice(0,10)!==closeDate
    ||closeDate<from||closeDate>to)throw Error('NAV_CLOSE_DATE');
  // Apply the same completed-day boundary as Hanwha, including when the
  // current calendar day's closeRun has already started or failed.
  let valuationTo=closeDate<today?closeDate:offset(-1);
  if(valuationTo<from)throw Error('NAV_CLOSE_DATE');
  let received,sourceText,recovery,paired=false;
  try {
    const source=await readPublishedKbNav({from,to,fetchImpl});
    received=source.rows;
    paired=source.sourceUsed==='NAVER_FUNDGUIDE_ST';
    sourceText='KR5223AQ0185 AQ018 S-T '+source.sourceHref;
  } catch(error) {
    recovery=verifiedHistoricalNavRecovery({code:'F00002',today,valuationTo,
      enabled:historicalRecovery,failure:error?.message});
    if(!recovery)throw error;
    received=recovery.rows;
    sourceText=recovery.sourceText;
    valuationTo=recovery.to;
  }
  const valuationFrom=recovery?.from??from;
  const rows=received.filter(row=>row.date<=valuationTo);
  if(!rows.length)throw Error('NAV_SOURCE_NO_PRIOR_DAY_ROWS');
  const input={code:'F00002',provider:'KB_VALUE_ST',classCode:'AQ018',ackWarnings:!recovery&&!paired,appendOnly:true,sourceText,rows};
  // A preview is READ-ONLY. Transport or 429/502/503/504 is not an import failure.
  // Avoid 300s of a hung GAS request; retry the exact same preview ONCE.
  // Never retry 401/403/other HTTP, rejected/invalid preview, import or refresh.
  let preview;
  for(let attempt=0;attempt<2;attempt++){
    try{
      preview=await request('previewFundNavImport',
        {data:JSON.stringify(input)},token,90000);
      break;
    }catch(error){
      if(!/^NAV_PREVIEW_(?:TIMEOUT|NETWORK|HTTP_TRANSIENT|JSON)_UNVERIFIED$/.test(String(error?.message||''))
        ||attempt===1)throw error;
      await retryDelay(1500);
    }
  }
  const verifiedPreview=validateAppendOnlyNavPreview(preview,'F00002',rows,{allowZeroUnits:!recovery&&!paired});
  if(!verifiedPreview.ok)throw Error('NAV_PREVIEW_'+verifiedPreview.reason);
  if(paired&&!preview.identical.length)throw Error('NAV_CROSSCHECK_STORED_OVERLAP_UNVERIFIED');
  if(recovery&&!preview.identical.some(row=>row.date===recovery.from))
    throw Error('NAV_HISTORICAL_RECOVERY_ANCHOR_UNVERIFIED');
  const candidates=verifiedPreview.candidates;
  if(!apply)return {mode:'DRY_RUN',sourceRows:rows.length,candidates:candidates.length,imported:0};
  let importAckRecovered=false;
  if(candidates.length){
    // One bounded import uses the existing production backup/manual-value guards.
    // A write may commit NAV before GAS returns a partial response, just as
    // it may commit before an HTTP ACK is lost. NEVER reissue the import.
    // Only an exact read-only date+NAV proof for *every* candidate may
    // recover the ambiguous ACK; missing holdings are always a hard stop.
    try {
      const result=await request('collectKbFundNav',{mode:'import',data:JSON.stringify({...input,rows:candidates})});
      if(result?.evaluation?.missingHoldings?.length)throw Error('NAV_IMPORT_UNVERIFIED');
      if(result?.saveState==='partial'){
        // Structured partial is NOT a success ACK. Require exact persisted
        // readback and separately verified derived valuation below.
        importAckRecovered=true;
      }else if(result?.status!=='ok'||result.saveState!=='success'){
        throw Error('NAV_IMPORT_UNVERIFIED');
      }
    } catch(error) {
      if(!/^NAV_IMPORT_(?:HTTP|TIMEOUT|NETWORK|JSON)_UNVERIFIED$/.test(String(error?.message||'')))throw error;
      importAckRecovered=true;
    }
    // Both ordinary success and uncertain ACKs must prove every exact
    // persisted date/value. The same bounded READ-ONLY retry is permitted
    // for transport errors, never for rejected/mismatched payloads.
    let check;
    for(let attempt=0;attempt<3;attempt++){
      try{
        check=await request('previewFundNavImport',{
          data:JSON.stringify({...input,rows:candidates})},token,90000);
        break;
      }catch(error){
        const transient=/^NAV_PREVIEW_(?:TIMEOUT|NETWORK|JSON|HTTP_TRANSIENT)_UNVERIFIED$/
          .test(String(error?.message||''));
        if(!transient||attempt===2)throw Error('NAV_IMPORT_UNVERIFIED');
        await retryDelay(2000*(attempt+1));
      }
    }
    if(!validateAppendOnlyNavPreview(check,'F00002',candidates,{readback:true}).ok)
      throw Error('NAV_READBACK_FAILED');
  }
  const valuation=async(from=valuationFrom,to=valuationTo)=>{
    const r=await request('getFundValuationStatus',{from,to,code:'F00002'});
    const dates=r.fundResults?.F00002?.dates,seen=new Set();
    // A duplicate or out-of-window date is not permission to refresh twice.
    if(r.status!=='ok'||!Array.isArray(dates)||dates.length>32||dates.some(d=>{
      if(typeof d?.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)
          ||d.date<from||d.date>to||seen.has(d.date))return true;
      seen.add(d.date);return false;
    }))throw Error('NAV_DERIVED_SCHEMA');
    return dates;
  };
  // A missing row is a recovery target just like an outdated row, but only
  // when a holding actually requires valuation on that date.
  const needsWrite=d=>d.valuationRequired!==false&&(
    ['WRITE_REQUIRED','NOT_CREATED'].includes(d.evaluationState)
    ||['WRITE_REQUIRED','NOT_CREATED'].includes(d.snapshotState));
  const hasDerivedProof=hasCompleteFundDerivedProof;
  const beforeDerived=await valuation();
  // Preview explicitly excludes zero-unit rows. Every already stored active
  // source date must be present in valuation proof, not just new imports.
  if(preview.identical.some(row=>!beforeDerived.some(d=>d.date===row.date)))
    throw Error('NAV_DERIVED_READBACK_UNVERIFIED');
  const candidateDates=new Set(candidates.map(d=>d.date));
  const confirmedCandidate=d=>d?.navState==='EXISTING_CONFIRMED'
    &&d.valuationRequired===true&&d.unitsApplied===true&&d.reconciled===true;
  if(candidates.some(c=>!confirmedCandidate(beforeDerived.find(d=>d.date===c.date))))
    throw Error('NAV_DERIVED_READBACK_UNVERIFIED');
  const pending=beforeDerived.filter(needsWrite);
  const isWaiting=d=>isRecentUnpublishedKbCloseDay(d,{
    closeDate:valuationTo,today,latestPublishedDate:rows.at(-1).date
  });
  const eligible=pending.filter(day=>!isWaiting(day));
  for(const day of eligible){
    // Never write an unpublished/unknown NAV or a row without reconciled units.
    // Fixed error enums reveal which admission check stopped the writer
    // without logging NAV amounts, positions, dates or private GAS responses.
    if(!['EXISTING_CONFIRMED','NON_PUBLICATION_CARRY'].includes(day.navState))
      throw Error('NAV_DERIVED_NAV_STATE_UNVERIFIED');
    if(day.unitsApplied!==true)
      throw Error('NAV_DERIVED_UNITS_UNVERIFIED');
    if(day.reconciled!==true)
      throw Error('NAV_DERIVED_RECONCILIATION_UNVERIFIED');
    let ackUncertain=false;
    try{
      const r=await request('collectKbFundNav',{mode:'refresh',date:day.date});
      if(r.status!=='ok')throw Error('NAV_DERIVED_'+classifyFundError(r.message));
    }catch(error){
      if(!/^NAV_REFRESH_(?:TIMEOUT|NETWORK|HTTP|JSON)_UNVERIFIED$/.test(String(error?.message||'')))
        throw error;
      ackUncertain=true;
    }
    // A lost refresh ACK is not permission to send another refresh.
    // Require the exact date's complete derived readback before continuing.
    if(ackUncertain){
      const checked=(await valuation(day.date,day.date)).find(d=>d.date===day.date);
      if(!hasDerivedProof(checked))throw Error('NAV_DERIVED_READBACK_UNVERIFIED');
    }
  }
  const final=await valuation();
  // Missing rows cannot silently pass an Array.some() over the remaining rows.
  for(const date of new Set([...candidates,...eligible].map(d=>d.date))){
    const proof=final.find(d=>d.date===date);
    if(!hasDerivedProof(proof)||(candidateDates.has(date)&&!confirmedCandidate(proof)))
      throw Error('NAV_DERIVED_READBACK_UNVERIFIED');
  }
  if(beforeDerived.some(d=>!final.some(f=>f.date===d.date)))
    throw Error('NAV_DERIVED_READBACK_UNVERIFIED');
  if(final.some(d=>!isWaiting(d)&&!hasDerivedProof(d)))
    throw Error('NAV_DERIVED_PENDING');
  if(recovery)return {mode:'HISTORICAL_RECOVERY',complete:false,through:recovery.to,
    imported:candidates.length,derivedRepaired:eligible.length,importAckRecovered};
  const waiting=final.filter(d=>needsWrite(d)&&isWaiting(d));
  if(waiting.length)return {mode:'DEFERRED',complete:false,
    reason:'OFFICIAL_NAV_AWAITING_PUBLICATION',sourceRows:rows.length,
    candidates:candidates.length,imported:candidates.length,
    derivedRepaired:eligible.length,waitingDates:waiting.map(d=>d.date),
    importAckRecovered,financialWritesNotAuthorized:true};
  return {mode:'APPLY',complete:true,sourceRows:rows.length,
    candidates:candidates.length,imported:candidates.length,
    derivedRepaired:eligible.length,importAckRecovered};
}
// Preserve the imported run() deferral result for existing consumers.
// A busy/unknown deferral in the real protected workflow is not the same
// as a healthy, explicitly unpublished official source.
export function kbNavCollectorExitCode(result,{apply=false}={}){
  if(!apply)return 0;
  return (result?.mode==='APPLY'&&result.complete===true)
    ||(result?.mode==='DEFERRED'&&result.complete===false
      &&result.reason==='OFFICIAL_NAV_AWAITING_PUBLICATION')?0:1;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  try{
    const sourceOnly=process.argv.includes('--source-only');
    const apply=!sourceOnly&&process.argv.includes('--apply');
    const result=sourceOnly?await runPublicSourceOnly()
      :await run({url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN,apply,
        historicalRecovery:process.env.NAV_HISTORICAL_RECOVERY==='true'});
    console.log(JSON.stringify(result));
    process.exitCode=kbNavCollectorExitCode(result,{apply});
  }
  catch(error){console.error(/^NAV_[A-Z_0-9]+$/.test(error?.message||'')?error.message:'KB_NAV_COLLECTION_FAILED');process.exitCode=1;}
}
