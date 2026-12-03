// F00001 Hanwha C-RPe: class-exact NAV import through v9.284
import {supportsPublishedFundNavGasVersion} from './issue860-fund-nav-release-compat.mjs';
// collectHanwhaFundNav (shared FUND/backfill atomic lease).
// Preview is default. Explicit --apply enables writer only after independent
// source, class, dates, preview, snapshot/units and active-lease checks.
import {pathToFileURL} from 'node:url';
import {runPublicHanwhaSource,HANWHA_NAV_SOURCES} from './collect-hanwha-public-nav.mjs';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';
import {validateAppendOnlyNavPreview,hasCompleteFundDerivedProof} from './nav-append-only-preview-contract.mjs';

import {verifiedHistoricalNavRecovery} from './nav-historical-recovery.mjs';

const CODE='F00001',PROVIDER='HANWHA_2045_CRPE',CLASS='C-RPe';
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const validDay=d=>typeof d==='string'&&DATE.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
// Exact-class Hanwha NAV can be posted after a completed Friday close.
// Only the most recent, still-unpublished close day may defer its *own*
// valuation repair; all older, unsourced or unreconciled gaps fail closed.
// This matches KB's reviewed publication-grace contract without any write.
export function isRecentUnpublishedHanwhaCloseDay(row,{closeDate,today,latestPublishedDate}={}){
 if(!row||!validDay(closeDate)||!validDay(today)||!validDay(latestPublishedDate)
   ||row.date!==closeDate||row.date<=latestPublishedDate||row.date>today
   ||row.publicationExpected!==true||row.valuationRequired!==true
   ||row.unitsApplied!==true||row.reconciled!==true
   ||!['UNPUBLISHED','NAV_MISSING'].includes(row.navState))return false;
 const elapsed=(Date.parse(today+'T00:00:00Z')
   -Date.parse(closeDate+'T00:00:00Z'))/86400000;
 const friday=new Date(closeDate+'T00:00:00Z').getUTCDay()===5;
 return Number.isSafeInteger(elapsed)&&elapsed>=0&&(friday?elapsed<=3:elapsed<=1)
   &&(['WRITE_REQUIRED','NOT_CREATED'].includes(row.evaluationState)
     ||['WRITE_REQUIRED','NOT_CREATED'].includes(row.snapshotState));
}

export async function run({url,token,now=new Date(),fetchImpl=fetch,apply=false,
 historicalRecovery=false,retryDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const endpoint=validateWebAppUrl(url);
 if(typeof token!=='string'||!token.trim())throw Error('HANWHA_AUTH_MISSING');
 const today=new Intl.DateTimeFormat('en-CA',{
   timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'
 }).format(now);
 if(!validDay(today))throw Error('HANWHA_DATE_UNVERIFIED');
 const from=shift(today,-7);
 const request=async(action,args={},credential=token,timeoutMs=180000,statusStage)=>{
   const phase=action==='getAutomationStatus'?'STATUS'
     :action==='previewFundNavImport'?'PREVIEW'
     :action==='getFundValuationStatus'?'VALUATION'
     :action==='collectHanwhaFundNav'?(args.mode==='import'?'IMPORT':'REFRESH')
     :'UNKNOWN';
   const startedMs=Date.now();
   const stageAudit=(outcome,httpStatus)=>{
     if(!apply)return;
     console.error('FUND_NAV_STAGE code=F00001 phase='+(phase==='STATUS'&&['STATUS_AUTH_PROBE','STATUS_AUTHENTICATED'].includes(statusStage)?statusStage:phase)+' outcome='+outcome
       +' elapsedMs='+Math.max(0,Date.now()-startedMs)
       +(Number.isInteger(httpStatus)&&httpStatus>=400&&httpStatus<=599?' httpStatus='+httpStatus:''));
   };
   let response;
   try{
     response=await fetchImpl(endpoint,{method:'POST',redirect:'follow',
       headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
       body:new URLSearchParams({action,...args,accessToken:credential}),
       signal:AbortSignal.timeout(timeoutMs)});
   }catch(e){
     const kind=['TimeoutError','AbortError'].includes(e?.name)?'TIMEOUT':'NETWORK';
     stageAudit(kind);
     throw Error('HANWHA_'+phase+'_'+kind+'_UNVERIFIED');
   }
   if(!response?.ok){
     // Only a READ-ONLY preview may retry known transient upstream statuses.
     // Auth, invalid requests and all financial writes remain fail-closed.
     const transient=phase==='PREVIEW'&&[429,502,503,504].includes(response?.status);
     stageAudit(transient?'HTTP_TRANSIENT_UNVERIFIED':'HTTP_UNVERIFIED',response?.status);
     throw Error('HANWHA_'+phase+'_'+(transient?'HTTP_TRANSIENT_UNVERIFIED':'HTTP_UNVERIFIED'));
   }
   try{
     const payload=await response.json();
     const saved=['success','partial','failed'].includes(payload?.saveState)
       ?payload.saveState.toUpperCase():'UNREPORTED';
     stageAudit((payload?.status==='ok'?'ACK_':'REJECTED_')+saved);
     return payload;
   }catch(e){
     const kind=['TimeoutError','AbortError'].includes(e?.name)?'TIMEOUT':'JSON';
     if(phase==='PREVIEW'&&kind==='JSON'){
       // Metadata only: no response body, credentials, or fund NAV in logs.
       const type=typeof response.headers?.get==='function'
         ?String(response.headers.get('content-type')||'').toLowerCase():'';
       const mime=type.includes('json')?'JSON':
         type.startsWith('text/html')?'HTML':'UNKNOWN';
       console.error('FUND_NAV_PREVIEW_MIME code=F00001 class='+mime);
     }
     stageAudit(kind);
     throw Error('HANWHA_'+phase+'_'+kind+'_UNVERIFIED');
   }
 };
 // The live 2026-11-14 cron waited 180s for a GAS STATUS despite
 // independently verified NAV/close. Bound the two read-only gates only.
 // All import/refresh writes keep their existing timeout/no-retry policy.
 const statusReadBudgetMs=120000;
 const probe=await request('getAutomationStatus',{},'HANWHA_AUTH_PROBE',statusReadBudgetMs,'STATUS_AUTH_PROBE');
 if(probe.status!=='error'||probe.message!=='인증 실패')throw Error('HANWHA_AUTH_GUARD');
 const state=await request('getAutomationStatus',{},token,statusReadBudgetMs,'STATUS_AUTHENTICATED');
 if(state.status!=='ok'||!supportsPublishedFundNavGasVersion('HANWHA',state.gasVersion))
   throw Error('HANWHA_VERSION_UNVERIFIED');
 const a=state.automation;
 if(!a||a.closeRun?.state==='RUNNING'||a.tradeSnapshotWorkerLastResult?.status==='RUNNING'
   ||a.tradeLedgerWriteUnverified||a.pendingTradeSnapshotRebuildFrom
   ||a.tradeSnapshotDeferredCount>0||['RUNNING','IN_PROGRESS'].includes(a.fundAttempt?.state))
   throw Error('HANWHA_WRITER_BUSY');
 const closeDate=a.closeRun?.runDate;
 if(!validDay(closeDate)||closeDate<from||closeDate>today)
   throw Error('HANWHA_CLOSE_DATE_UNVERIFIED');
 // GAS explicitly rejects F00001 same-day refresh, and a same-day NAV may
 // still be provisional. Bound both the import candidate and all derived
 // valuation checks to the latest completed KST calendar day.
 let valuationTo=closeDate<today?closeDate:shift(today,-1);
 if(valuationTo<from)throw Error('HANWHA_CLOSE_DATE_UNVERIFIED');
 let source,recovery;
 try {
   source=await runPublicHanwhaSource({now,fetchImpl});
 } catch(error) {
   recovery=verifiedHistoricalNavRecovery({code:CODE,today,valuationTo,
     enabled:historicalRecovery,failure:error?.message});
   if(!recovery)throw error;
   source={rows:recovery.rows,sourceUsed:'FUNETF_CRPE_SECONDARY'};
   valuationTo=recovery.to;
 }
 const valuationFrom=recovery?.from??from;
 const rows=source.rows.filter(r=>r.date>=valuationFrom&&r.date<=valuationTo);
 if(!rows.length||rows.length>8)throw Error('HANWHA_SOURCE_RANGE_UNVERIFIED');
 const providerDetails=Object.hasOwn(HANWHA_NAV_SOURCES,source.sourceUsed)
   ?HANWHA_NAV_SOURCES[source.sourceUsed]:null;
 if(!providerDetails||(!recovery&&source.lookupCode!==providerDetails.lookupCode))
   throw Error('HANWHA_SOURCE_PROVIDER_UNVERIFIED');
 const usingSecondary=source.sourceUsed!=='HANWHA_PRIMARY';
 const data={code:CODE,provider:PROVIDER,classCode:CLASS,appendOnly:true,
   ackWarnings:false,sourceText:recovery?.sourceText??providerDetails.sourceText,rows};
 // Initial READ-ONLY preview may retry ONCE on transport/429/502/503/504.
 // No retry of financial writes, 401/403/other HTTP, or schema mismatch.
 let preview;
 for(let attempt=0;attempt<2;attempt++){
   try{
     preview=await request('previewFundNavImport',{data:JSON.stringify(data)},token,90000);
     break;
   }catch(error){
     if(!/^HANWHA_PREVIEW_(?:TIMEOUT|NETWORK|HTTP_TRANSIENT|JSON)_UNVERIFIED$/.test(String(error?.message||''))
       ||attempt===1)throw error;
     await retryDelay(1500);
   }
 }
 const verifiedPreview=validateAppendOnlyNavPreview(preview,CODE,rows);
 // Retain the established secondary source overlap error for a complete
 // no-overlap preview, before any write or derived stage.
 if(!verifiedPreview.ok)throw Error('HANWHA_PREVIEW_'+verifiedPreview.reason);
 if(recovery&&!preview.identical.some(row=>row.date===recovery.from))
   throw Error('HANWHA_HISTORICAL_RECOVERY_ANCHOR_UNVERIFIED');
 // A secondary source must re-prove at least one exact class NAV already
 // persisted by GAS. Historical overlap is independently audited, but this
 // recheck protects future source or share-class changes before any write.
 if(usingSecondary&&!preview.identical.some(item=>
   rows.some(r=>r.date===item.date&&Number(item.existingNav)===r.nav
     &&Number(item.uploadedNav)===r.nav)))
   throw Error('HANWHA_SECONDARY_OFFICIAL_OVERLAP_UNVERIFIED');
 const candidates=verifiedPreview.candidates;
 const proof=await request('getFundValuationStatus',{from:valuationFrom,to:valuationTo,code:CODE});
 const dates=proof?.fundResults?.[CODE]?.dates,seen=new Set();
 if(proof.status!=='ok'||!Array.isArray(dates)||dates.length>8
   ||dates.some(d=>{
     if(d?.code!==CODE||!validDay(d.date)||d.date<valuationFrom||d.date>valuationTo
       ||seen.has(d.date)||typeof d.valuationRequired!=='boolean'
       ||typeof d.unitsApplied!=='boolean'||typeof d.reconciled!=='boolean')
       return true;
     seen.add(d.date);return false;
   }))throw Error('HANWHA_VALUATION_SCHEMA_UNVERIFIED');
 const needsWrite=d=>d.valuationRequired===true&&
   (['WRITE_REQUIRED','NOT_CREATED'].includes(d.evaluationState)
    ||['WRITE_REQUIRED','NOT_CREATED'].includes(d.snapshotState));
 const pending=dates.filter(needsWrite);
 if(!apply)return {mode:'DRY_RUN',code:CODE,sourceRows:rows.length,
   candidates:candidates.length,writerInvoked:false,
   pendingDates:pending.map(d=>d.date).sort(),
   missingNavDates:dates.filter(d=>d.navState==='NAV_MISSING').map(d=>d.date).sort()};

 // A lost acknowledgement after a committed import MUST NOT trigger an
 // automatic second write. A post-write preview proves each exact persisted
 // NAV date/price before any further stage.
 let importAckRecovered=false;
 if(candidates.length){
   try{
     const result=await request('collectHanwhaFundNav',{
       mode:'import',data:JSON.stringify({...data,rows:candidates})});
     if(result?.evaluation?.missingHoldings?.length)
       throw Error('HANWHA_IMPORT_UNVERIFIED');
     if(result?.saveState==='partial')importAckRecovered=true;
     else if(result?.status!=='ok'||result.saveState!=='success')
       throw Error('HANWHA_IMPORT_UNVERIFIED');
   }catch(error){
     if(!/^HANWHA_IMPORT_(?:TIMEOUT|NETWORK|HTTP|JSON)_UNVERIFIED$/
       .test(String(error?.message||'')))throw error;
     importAckRecovered=true;
   }
   let check;
   for(let attempt=0;attempt<3;attempt++){
     try{
       check=await request('previewFundNavImport',{
         data:JSON.stringify({...data,rows:candidates})},token,90000);
       break;
     }catch(error){
       if(!/^HANWHA_PREVIEW_(?:TIMEOUT|NETWORK|HTTP_TRANSIENT|JSON)_UNVERIFIED$/.test(String(error?.message||''))
         ||attempt===2)throw Error('HANWHA_IMPORT_READBACK_UNVERIFIED');
       await retryDelay(2000*(attempt+1));
     }
   }
   if(!validateAppendOnlyNavPreview(check,CODE,candidates,{readback:true}).ok)
     throw Error('HANWHA_IMPORT_READBACK_UNVERIFIED');
 }
 const valuation=async(from=valuationFrom,to=valuationTo)=>{
   const result=await request('getFundValuationStatus',{from,to,code:CODE});
   const items=result?.fundResults?.[CODE]?.dates;
   const seenDates=new Set();
   if(result?.status!=='ok'||!Array.isArray(items)||items.length>8)
     throw Error('HANWHA_VALUATION_SCHEMA_UNVERIFIED');
   for(const d of items){
     if(!d||d.code!==CODE||!validDay(d.date)
       ||d.date<from||d.date>to||seenDates.has(d.date)
       ||typeof d.valuationRequired!=='boolean'
       ||typeof d.unitsApplied!=='boolean'||typeof d.reconciled!=='boolean'
       ||!['EXISTING_VALID','NOT_REQUIRED','WRITE_REQUIRED','NOT_CREATED']
         .includes(d.evaluationState)
       ||!['EXISTING_VALID','NOT_REQUIRED','WRITE_REQUIRED','NOT_CREATED']
         .includes(d.snapshotState)
       ||!['EXISTING_CONFIRMED','NON_PUBLICATION_CARRY','UNPUBLISHED','NAV_MISSING']
         .includes(d.navState))
       throw Error('HANWHA_VALUATION_SCHEMA_UNVERIFIED');
     seenDates.add(d.date);
   }
   return items;
 };
 const beforeDerived=await valuation();
 // The append-only preview rejects zero-unit rows for this fund.
 // A missing persisted NAV date is not a successful empty valuation.
 if(preview.identical.some(row=>!beforeDerived.some(d=>d.date===row.date)))
   throw Error('HANWHA_DERIVED_READBACK_UNVERIFIED');
 const candidateDates=new Set(candidates.map(d=>d.date));
 const confirmedCandidate=d=>d?.navState==='EXISTING_CONFIRMED'
   &&d.valuationRequired===true&&d.unitsApplied===true&&d.reconciled===true;
 const hasDerivedProof=hasCompleteFundDerivedProof;
 if(candidates.some(c=>!confirmedCandidate(beforeDerived.find(d=>d.date===c.date))))
   throw Error('HANWHA_DERIVED_READBACK_UNVERIFIED');
 const pendingNow=beforeDerived.filter(needsWrite);
 const isWaiting=row=>isRecentUnpublishedHanwhaCloseDay(row,{
   closeDate:valuationTo,today,latestPublishedDate:rows.at(-1).date
 });
 const eligible=pendingNow.filter(row=>!isWaiting(row));
 for(const row of eligible){
   // A held position must have verified NAV/units/reconciliation. Never
   // synthesize missing source data, edit quantity or cross date boundaries.
   if(!['EXISTING_CONFIRMED','NON_PUBLICATION_CARRY'].includes(row.navState))
     throw Error('HANWHA_DERIVED_NAV_UNVERIFIED');
   if(row.unitsApplied!==true)throw Error('HANWHA_DERIVED_UNITS_UNVERIFIED');
   if(row.reconciled!==true)throw Error('HANWHA_DERIVED_RECONCILIATION_UNVERIFIED');
   let ackUncertain=false;
   try{
     const saved=await request('collectHanwhaFundNav',{mode:'refresh',date:row.date});
     if(saved?.status!=='ok')throw Error('HANWHA_DERIVED_REFRESH_UNVERIFIED');
   }catch(error){
     if(!/^HANWHA_REFRESH_(?:TIMEOUT|NETWORK|HTTP|JSON)_UNVERIFIED$/
        .test(String(error?.message||'')))throw error;
     ackUncertain=true;
   }
   if(ackUncertain){
     const checked=(await valuation(row.date,row.date)).find(x=>x.date===row.date);
     if(!hasDerivedProof(checked))
       throw Error('HANWHA_DERIVED_READBACK_UNVERIFIED');
   }
 }
 const final=await valuation();
 for(const date of new Set([...candidates,...eligible].map(d=>d.date))){
   const proof=final.find(d=>d.date===date);
   if(!hasDerivedProof(proof)||(candidateDates.has(date)&&!confirmedCandidate(proof)))
     throw Error('HANWHA_DERIVED_READBACK_UNVERIFIED');
 }
 if(beforeDerived.some(d=>!final.some(f=>f.date===d.date)))
   throw Error('HANWHA_DERIVED_READBACK_UNVERIFIED');
 if(final.some(d=>!isWaiting(d)&&!hasDerivedProof(d)))
    throw Error('HANWHA_DERIVED_PENDING');
 if(recovery)return {mode:'HISTORICAL_RECOVERY',complete:false,code:CODE,through:recovery.to,
   imported:candidates.length,derivedRepaired:eligible.length,importAckRecovered};
 const waiting=final.filter(d=>needsWrite(d)&&isWaiting(d));
 if(waiting.length)return {mode:'DEFERRED',complete:false,code:CODE,
   reason:'OFFICIAL_NAV_AWAITING_PUBLICATION',
   sourceRows:rows.length,candidates:candidates.length,
   imported:candidates.length,derivedRepaired:eligible.length,
   waitingDates:waiting.map(d=>d.date),
   waitingDateWrites:0,importAckRecovered,
   writerInvoked:candidates.length>0||eligible.length>0};
 return {mode:'APPLY',code:CODE,sourceRows:rows.length,candidates:candidates.length,
   imported:candidates.length,derivedRepaired:eligible.length,
   importAckRecovered,writerInvoked:candidates.length>0||eligible.length>0,
   finalPending:0};

}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 try{
   const result=await run({
     url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN,
     apply:process.argv.includes('--apply'),
     historicalRecovery:process.env.NAV_HISTORICAL_RECOVERY==='true'});
   console.log(JSON.stringify(result));
   if(result.mode==='HISTORICAL_RECOVERY')process.exitCode=1;
 }
 catch(e){
   console.error(/^HANWHA_[A-Z_]+$/.test(e?.message||'')?e.message:'HANWHA_PREVIEW_UNVERIFIED');
   process.exitCode=1;
 }
}
