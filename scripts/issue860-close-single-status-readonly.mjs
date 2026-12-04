#!/usr/bin/env node
// #860: exactly one authenticated production GAS status read.
// Reviewed published releases include 9.291 and exact pinned 9.292; unreviewed 9.290 remains blocked.
// No workbook inventory, retry, finance write, deployment or raw response logging.
import {pathToFileURL} from 'node:url';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';
import {summarizeCloseStatus,safeFundResumeCheckpoint} from './diagnose-backfill-status.mjs';

// Whitelist warning classes only. Never print the raw GAS warning: it may
// include portfolio positions or private account information.
export function classifySavedFundWarning(value){
 if(typeof value!=='string'||!value.trim())return 'NONE';
 if(/Snapshot 보호 충돌|스냅샷.*충돌|SNAPSHOT.*(?:CONFLICT|PROTECT)/i.test(value))
  return 'SNAPSHOT_PROTECTED';
 if(/NAV 미확보|기준가격.*(?:미확보|미공표)|공시.*(?:지연|미완료)|UNPUBLISHED|NAV_MISSING/i.test(value))
  return 'NAV_PUBLICATION_OR_INPUT_PENDING';
 if(/부분 완료|PARTIAL/i.test(value))return 'PARTIAL_FUND_VALUATION';
 return 'UNCLASSIFIED';
}
// A completed GAS CLOSE can still carry a saved warning from an older fund
// attempt. Mark it as a CANDIDATE only; exact public NAV, all fund dates and
// Apps Script execution ownership have not been independently verified here.
// In particular, never clear the warning or downgrade an actual failure.
export function classifyPersistedFundWarningReview(a,close) {
 const value=a?.fundLastWarning;
 if(typeof value!=='string'||!value.trim())return 'NONE';
 const cls=classifySavedFundWarning(value);
 if(!['PARTIAL_FUND_VALUATION','NAV_PUBLICATION_OR_INPUT_PENDING'].includes(cls))
  return 'UNCLASSIFIED_OR_PROTECTED';
 const date=close?.runDate;
 const complete=close?.state==='COMPLETE'&&close?.stage==='COMPLETE'
  &&close.priceOk===true&&close.fundOk===true
  &&close.fundState==='DONE'&&close.fundErrorCode==='NONE'
  &&typeof date==='string'&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)
  &&a.portfolioClose?.runDate===date
  &&a.portfolioClose?.priceDate===date
  &&a.snapshotLastDate===date&&a.priceHistoryLastDate===date
  &&a.expectedSnapshotDate===date
  &&a.portfolioCloseRunStale===false&&a.snapshotStale===false
  &&!a.portfolioCloseLastError&&!a.fundLastError
  &&Array.isArray(a.pendingKrxCloseDates)&&a.pendingKrxCloseDates.length===0
  &&(a.pendingTradeSnapshotRebuildFrom==='-'||a.pendingTradeSnapshotRebuildFrom==='')
  &&a.tradeLedgerWriteUnverified===false
  &&a.tradeSnapshotDeferredCount===0;
 return complete?'SAVED_WARNING_WITH_COMPLETE_CLOSE_NEEDS_SOURCE_RECHECK'
  :'SAVED_WARNING_WITH_PENDING_OR_UNVERIFIED_EVIDENCE';
}

export async function readIssue860Once({url,token,fetchImpl=fetch}={}){
 const endpoint=validateWebAppUrl(url);
 if(typeof token!=='string'||token.length<12)
  throw Error('ISSUE860_STATUS_AUTH_MISSING');
 let response;
 try{
  response=await fetchImpl(endpoint,{
   method:'POST',redirect:'follow',
   headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
   body:new URLSearchParams({action:'getAutomationStatus',accessToken:token}),
   signal:AbortSignal.timeout(90000)
  });
 }catch(error){
  const kind=error?.name==='AbortError'||error?.name==='TimeoutError'
   ?'TIMEOUT':'NETWORK';
  throw Error('ISSUE860_STATUS_'+kind);
 }
 if(!response||response.ok!==true)throw Error('ISSUE860_STATUS_HTTP');
 let payload;
 try{payload=await response.json();}
 catch{throw Error('ISSUE860_STATUS_JSON');}
 const a=payload?.automation;
 if(payload?.status!=='ok'||!a||typeof a!=='object'
    ||!['9.284','9.287','9.288','9.289','9.291','9.292','9.293','9.294','9.295','9.296','9.297','9.298','9.300','9.301','9.302','9.303','9.304','9.305','9.306','9.307','9.308','9.309','9.310','9.311','9.312','9.313','9.314','9.315','9.316','9.317','9.318','9.319','9.320'].includes(payload.gasVersion)
    ||a.gasVersion!==payload.gasVersion)
  throw Error('ISSUE860_STATUS_VERSION_OR_SCHEMA');
 let close,checkpoint;
 try{
  close=summarizeCloseStatus(a);
  checkpoint=safeFundResumeCheckpoint(a.fundResumeCheckpoint);
 }catch{throw Error('ISSUE860_STATUS_SCHEMA');}
 const cleanDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))
  ?String(value):'UNVERIFIED';
 const rows=Number(a.portfolioClose?.priceRows);
 const priceRows=Number.isSafeInteger(rows)&&rows>=0&&rows<=500?rows:null;
 const cleanOverall=['NORMAL','WARNING','ERROR','INCOMPLETE','NEVER_RUN']
  .includes(a.overallStatus)?a.overallStatus:'UNVERIFIED';
 return {
  kind:'ISSUE860_SINGLE_GAS_STATUS_READONLY',
  gasVersion:payload.gasVersion,
  observedKstDate:cleanDate(a.checkedAt?.slice(0,10)),
  overallStatus:cleanOverall,
  storedPriceRows:priceRows,
  storedPriceDate:cleanDate(a.portfolioClose?.priceDate),
  snapshotLastDate:cleanDate(a.snapshotLastDate),
  priceHistoryLastDate:cleanDate(a.priceHistoryLastDate),
  expectedSnapshotDate:cleanDate(a.expectedSnapshotDate),
  snapshotStale:a.snapshotStale===true?true:a.snapshotStale===false?false:null,
  // UI close badge parity. Emit only booleans/counts; never raw private errors.
  portfolioCloseRunStale:a.portfolioCloseRunStale===true?true
    :a.portfolioCloseRunStale===false?false:null,
  portfolioCloseLastErrorPresent:!!a.portfolioCloseLastError,
  tradeLedgerWriteUnverified:a.tradeLedgerWriteUnverified===true,
  pendingTradeSnapshotRebuildPresent:!!a.pendingTradeSnapshotRebuildFrom,
  tradeSnapshotDeferredCount:Number.isSafeInteger(Number(a.tradeSnapshotDeferredCount))
    &&Number(a.tradeSnapshotDeferredCount)>=0
    &&Number(a.tradeSnapshotDeferredCount)<100000
    ?Number(a.tradeSnapshotDeferredCount):null,
  fundErrorPresent:!!a.fundLastError,
  fundWarningPresent:!!a.fundLastWarning,
  fundWarningClass:classifySavedFundWarning(a.fundLastWarning),
  fundWarningReview:classifyPersistedFundWarningReview(a,close),
  pendingKrxDatesCount:Array.isArray(a.pendingKrxCloseDates)
    ?a.pendingKrxCloseDates.length:null,
  closeState:close.state,closeStage:close.stage,closeRunDate:close.runDate,
  priceCloseState:['COMPLETE','INCOMPLETE'].includes(a.priceCloseState)
    ?a.priceCloseState:'UNVERIFIED',
  fundCloseState:['DONE','PENDING','NOT_COMPLETE'].includes(a.fundCloseState)
    ?a.fundCloseState:'UNVERIFIED',
  fundReservationVerified:a.fundReservationVerified===true,
  priceOk:close.priceOk,fundOk:close.fundOk,
  fundAttemptState:close.fundState,fundAttemptDate:close.fundAttemptDate,
  fundFailureClass:close.fundErrorCode,
  fundWorkStage:checkpoint?.lastWorkStage||'UNVERIFIED',
  fundResumeCheckpointPresent:Boolean(checkpoint),
  closeComplete:close.state==='COMPLETE'&&close.priceOk===true&&close.fundOk===true,
  processExecutionOwnerVerified:false,
  backupRegistryOwnerVerified:false,
  observedFrom:'PERSISTED_GAS_STATUS_NOT_EXECUTION_LOG',
  productionGasDeployed:false,financialWrites:0,
  backupDeletes:0,telegramSends:0,requestCount:1
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  console.log(JSON.stringify(await readIssue860Once({
   url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN
  })));
 }catch(e){
  const c=String(e?.message||'ISSUE860_STATUS_UNVERIFIED');
  console.error(/^ISSUE860_STATUS_[A-Z_]+$/.test(c)?c:'ISSUE860_STATUS_UNVERIFIED');
  process.exitCode=1;
 }
}
