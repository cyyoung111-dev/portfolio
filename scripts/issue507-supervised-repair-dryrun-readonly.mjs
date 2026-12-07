#!/usr/bin/env node
// Issue #507 - supervised recovery decision inventory. READ ONLY.
// No commands to mutate GAS, Apps Script properties, Sheets, or backlog exist.
// Do not output source rows, codes, names, accounts, amounts, or tokens.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';


const STATUS=new Set(['VALID','PARTIAL','MISMATCH','CONFLICT',
  'SOURCE_INCOMPLETE','NO_SNAPSHOT','PRICE_SUSPICIOUS']);
const DIGEST=/^[0-9a-f]{64}$/;
const CHUNK=6,MAX_DATES=60,FRONTIER_MAX_DAYS=12;
// The strict-diagnostic response contract is independently present in the
// pinned v9.281 baseline and reviewed v9.282 source. Preserve v9.244 legacy.
const SUPPORTED_GAS_VERSIONS=new Set(['9.244','9.281','9.282','9.319','9.320']);
function validateSelectedDates(dates){
  guard(Array.isArray(dates)&&dates.length>0&&dates.length<=MAX_DATES
    &&dates.every(iso)&&dates.every((d,i)=>i===0||d>dates[i-1]),'EXPLICIT_DATES');
  return dates.slice();
}
function guard(ok,code){if(!ok)throw Error('ISSUE507_REPAIR_DRYRUN_'+code);}
function count(n){guard(Number.isSafeInteger(n)&&n>=0&&n<=1000000,'COUNT');return n;}
function iso(s){
  return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)
    &&Number.isFinite(Date.parse(s+'T00:00:00Z'))
    &&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
}
// Deliberately local/pure: issue507-deferred-source-audit-readonly.mjs executes
// its CLI unconditionally when imported (including authenticated GAS reads).
// Importing that script here would double-run an operational audit.
export function validateInventory(payload){
  const a=payload?.automation;
  guard(payload?.status==='ok'&&SUPPORTED_GAS_VERSIONS.has(payload.gasVersion)&&
    a?.gasVersion===payload.gasVersion&&
    Array.isArray(a.tradeSnapshotDeferredDates)&&
    a.tradeSnapshotDeferredDates.length<=600&&
    a.tradeSnapshotDeferredCount===a.tradeSnapshotDeferredDates.length&&
    typeof a.tradeSnapshotDeferredOldestDate==='string'&&
    typeof a.tradeSnapshotDeferredCursor==='string'&&
    typeof a.pendingTradeSnapshotRebuildFrom==='string',
    'INVENTORY_SCHEMA');
  const dates=a.tradeSnapshotDeferredDates;
  guard(dates.every(iso)&&
    dates.every((value,index)=>index===0||value>dates[index-1])&&
    a.tradeSnapshotDeferredOldestDate===(dates[0]||'')&&
    (!a.tradeSnapshotDeferredCursor||iso(a.tradeSnapshotDeferredCursor))&&
    (!a.pendingTradeSnapshotRebuildFrom||iso(a.pendingTradeSnapshotRebuildFrom)),
    'INVENTORY_DATES');
  return {dates,cursor:a.tradeSnapshotDeferredCursor,
    pendingFrom:a.pendingTradeSnapshotRebuildFrom,gasVersion:payload.gasVersion};
}

function code(raw){
  const s=String(raw??'').trim().toUpperCase();
  if(/^\d+$/.test(s))return s.padStart(6,'0');
  return /^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(s)&&s.length<=30&&/[A-Z]/.test(s)?s:'';
}
function key(row){return code(row?.[1])||String(row?.[2]??'').trim();}
function n(v){return Number(v)||0;}
// Match the 11-column production GAS _snapshotComparableSignature().
// savedAt column 12 is intentionally ignored by production, never by backup.
function signature(row){
  const d=String(row?.[0]??'').slice(0,10), k=key(row);
  guard(iso(d)&&k&&Array.isArray(row)&&row.length>=11,'RAW_ROW');
  return JSON.stringify([d,k,String(row[2]??'').trim(),n(row[3]),n(row[4]),
    n(row[5]),n(row[6]),n(row[7]),n(row[8]),n(row[9]),
    String(row[10]??'').trim().toUpperCase()]);
}
// Exact GAS diagnoseSnapshotIntegrity() comparison precision.
function storedNumber(value,decimals){
  const factor=Math.pow(10,Number(decimals)||0);
  return Math.round((Number(value)||0)*factor)/factor;
}
function qtyCost(row){
  return JSON.stringify([storedNumber(row[3],8),storedNumber(row[5],0)]);
}
export function assessDay(d){
  guard(d&&iso(d.date)&&STATUS.has(d.status)
    &&Array.isArray(d.storedRows)&&Array.isArray(d.expectedRows)
    &&Array.isArray(d.sourceDataErrors)&&Array.isArray(d.duplicateKeys)
    &&Array.isArray(d.missingCodes)&&Array.isArray(d.unexpectedCodes)&&d.duplicateSummary
    &&d.storedRows.length<=100000&&d.expectedRows.length<=100000,
  'DIAGNOSTIC_SCHEMA');
  const expected=new Map(),groups=new Map();
  for(const r of d.expectedRows){
    guard(Array.isArray(r)&&String(r[0]).slice(0,10)===d.date,'EXPECTED_DATE');
    const k=key(r);guard(k&&!expected.has(k),'EXPECTED_DUPLICATE');
    signature(r);expected.set(k,r);
  }
  for(const r of d.storedRows){
    guard(Array.isArray(r)&&String(r[0]).slice(0,10)===d.date,'STORED_DATE');
    const k=key(r);guard(k,'STORED_KEY');signature(r);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(r);
  }
  const duplicates=[...groups].filter(([,rows])=>rows.length>1);
  guard(duplicates.length===count(d.duplicateSummary.groups)
    &&duplicates.length===d.duplicateKeys.length,'DUPLICATE_SUMMARY_DRIFT');
  const expectedKeys=new Set(expected.keys());
  const inferredMissing=[...expectedKeys].filter(k=>!groups.has(k));
  const inferredUnexpected=[...groups.keys()].filter(k=>!expectedKeys.has(k));
  // Validate actual code identities in memory, but never emit them in reports.
  const equalCodes=(actual,reported)=>actual.slice().sort().join('|')===reported.slice().sort().join('|');
  guard(equalCodes(inferredMissing,d.missingCodes),'MISSING_SUMMARY_DRIFT');
  guard(equalCodes(inferredUnexpected,d.unexpectedCodes),'UNEXPECTED_SUMMARY_DRIFT');
  const unexpectedStoredRows=inferredUnexpected.reduce((sum,k)=>sum+groups.get(k).length,0);
  // On SOURCE_INCOMPLETE, production has no reliable expected ledger rows.
  // Those stored rows are UNVERIFIED, not proven orphan rows.
  const sourceUsable=d.sourceDataErrors.length===0&&d.status!=='SOURCE_INCOMPLETE';
  const causes={};
  for(const [k,rows] of duplicates){
    const unique=[...new Set(rows.map(signature))],er=expected.get(k);
    const full=er?unique.filter(sig=>sig===signature(er)).length:0;
    const qc=er?rows.filter(r=>qtyCost(r)===qtyCost(er)).length:0;
    const hasManual=rows.some(r=>String(r[10]??'').trim().toUpperCase()==='MANUAL');
    let reason;
    if(d.sourceDataErrors.length || d.status==='SOURCE_INCOMPLETE') reason='SOURCE_UNVERIFIED';
    else if(hasManual)reason='MANUAL_PROTECTED';
    else if(!er)reason='NO_LEDGER_EXPECTED_ROW';
    else if(unique.length===1)reason=full===1?'EXACT_DUPLICATE_EXPECTED_MATCH':'EXACT_DUPLICATE_EXPECTED_DRIFT';
    else if(full===1)reason='UNIQUE_EXPECTED_SIGNATURE';
    else if(qc===rows.length)reason='VALUATION_OR_SOURCE_DRIFT';
    else reason='LEDGER_QTY_COST_DRIFT';
    causes[reason]=count((causes[reason]||0)+1);
  }
  const matchedFull=[...expected].filter(([k,r])=>
    (groups.get(k)||[]).some(sr=>signature(sr)===signature(r))).length;
  // Production diagnoseSnapshotIntegrity uses the FIRST stored row per code
  // for qtyMismatches and costAmtMismatches. Preserve that representative.
  const matchedQtyCost=[...expected].filter(([k,r])=>{
    const rows=groups.get(k)||[];
    return rows.length>0&&qtyCost(rows[0])===qtyCost(r);
  }).length;
  // A later duplicate can still be a candidate; never conflate it with
  // the production representative's reconciled status.
  const matchedAnyQtyCost=[...expected].filter(([k,r])=>
    (groups.get(k)||[]).some(sr=>qtyCost(sr)===qtyCost(r))).length;
  return {
    date:d.date,reportedStatus:d.status,storedRows:count(d.storedRows.length),
    expectedRows:count(d.expectedRows.length),
    duplicateGroups:count(duplicates.length),
    sourceErrors:count(d.sourceDataErrors.length),
    missingExpectedRows:count(inferredMissing.length),
    unexpectedStoredCodes:count(sourceUsable?inferredUnexpected.length:0),
    unexpectedStoredRows:count(sourceUsable?unexpectedStoredRows:0),
    sourceUnverifiedStoredCodes:count(sourceUsable?0:groups.size),
    sourceUnverifiedStoredRows:count(sourceUsable?0:d.storedRows.length),
    expectedRowsWithStoredSignature:count(matchedFull),
    expectedRowsWithoutStoredSignature:count(expected.size-matchedFull),
    expectedRowsWithStoredQtyCost:count(matchedQtyCost),
    expectedRowsWithoutStoredQtyCost:count(expected.size-matchedQtyCost),
    expectedRowsWithAnyStoredQtyCostCandidate:count(matchedAnyQtyCost),
    duplicateReasons:causes,
    readyToWrite:false,
    planStage:d.sourceDataErrors.length||d.status==='SOURCE_INCOMPLETE'
      ?'SOURCE_REPAIR_REQUIRED'
      :duplicates.length?'PROTECTED_DUPLICATES_REQUIRE_RECONCILIATION'
      :inferredMissing.length&&inferredUnexpected.length?'SNAPSHOT_KEYSET_DRIFT'
      :inferredMissing.length?'SNAPSHOT_MISSING_ROWS'
      :inferredUnexpected.length?'SNAPSHOT_ORPHAN_ROWS'
      :'VERIFY_OTHER_MISMATCHES'
  };
}
const frontierSources=new Set(['KRX','KRX_OFFICIAL','FUND_NAV']);
const carrySource=/^(FUND_NAV|KRX|KRX_OFFICIAL)_CARRY@(\d{4}-\d{2}-\d{2})$/;
function frontierSourceEvidence(d){
 // Counts only. A matching carry tag is not proof that a close or NAV exists.
 const counts={fundNavCarryAsOfVerified:0,fundNavCarryEvidencePending:0,krxCarryCloseUnverified:0,otherSourceOrNumericUnverified:0};
 const byKey=rows=>{
   const map=new Map();
   for(const row of rows){const k=code(row[1]);const group=map.get(k)||[];group.push(row);map.set(k,group);}
   return map;
 };
 const stored=byKey(d.storedRows), expected=byKey(d.expectedRows);
 const navStates=new Map(), foreignCodes=new Set();
 for(const state of Array.isArray(d.fundNavStates)?d.fundNavStates:[]){
   const k=code(state?.code), group=navStates.get(k)||[];group.push(state);navStates.set(k,group);
 }
 for(const state of Array.isArray(d.foreignFxStates)?d.foreignFxStates:[]) foreignCodes.add(code(state?.code));
 for(const k of new Set([...stored.keys(),...expected.keys()])){
   const a=stored.get(k)||[], b=expected.get(k)||[], rows=[...a,...b];
   const sources=[...new Set(rows.map(r=>String(r[10]??'').trim().toUpperCase()))];
   if(!k||rows.some(r=>![3,4,5,6,7,8,9].every(i=>typeof r[i]==='number'&&Number.isFinite(r[i])))){
     counts.otherSourceOrNumericUnverified++;continue;
   }
   if(sources.every(src=>frontierSources.has(src)))continue;
   const source=sources[0], tag=sources.length===1&&carrySource.exec(source);
   if(!tag||!iso(tag[2])||tag[2]>=d.date){
     counts.otherSourceOrNumericUnverified++;continue;
   }
   if(tag[1]!=='FUND_NAV'){
     if(/^\d[A-Z0-9]{5}$/.test(k))counts.krxCarryCloseUnverified++;
     else counts.otherSourceOrNumericUnverified++;
     continue;
   }
   const evidence=navStates.get(k)||[], nav=evidence[0], e=b[0];
   // valueDate is the NAV row's effective inclusion date, not the Snapshot date.
   // Older responses may omit it, in which case the carry remains pending.
   const fundVerified=/^F\d{5}$/.test(k)&&Array.isArray(d.foreignFxStates)&&!foreignCodes.has(k)
     &&a.length===1&&b.length===1&&signature(a[0])===signature(e)
     &&e[3]>0&&e[6]>0&&Number.isSafeInteger(e[7])&&e[7]>0&&
     Math.round(e[7]/e[3]*100)===Math.round(e[6]*100)
     &&e[7]-e[5]===e[8]
     &&evidence.length===1&&nav.source===source&&nav.temporary===true&&nav.sourceDate===tag[2]
     &&iso(nav.valueDate)&&nav.valueDate>=nav.sourceDate&&nav.valueDate<=d.date;
   counts[fundVerified?'fundNavCarryAsOfVerified':'fundNavCarryEvidencePending']++;
 }
 return counts;
}
function moveDate(date,n){
 return new Date(Date.parse(date+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
}
function validateFrontierSpec(spec,selectedDates,today){
 if(spec===undefined)return null;
 guard(spec&&Object.keys(spec).sort().join(',')==='days,expectedFrom'&&selectedDates===undefined&&iso(today)
  &&iso(spec.expectedFrom)&&spec.expectedFrom<today&&Number.isSafeInteger(spec.days)&&spec.days>=1&&spec.days<=FRONTIER_MAX_DAYS
  &&moveDate(spec.expectedFrom,spec.days-1)<today,'FRONTIER_SCOPE');
 return Array.from({length:spec.days},(_,i)=>moveDate(spec.expectedFrom,i));
}
function validateApprovedWindow(window,frontier,selectedDates,today){
 if(window===undefined)return null;
 guard(window&&Object.keys(window).sort().join(',')==='days,from,through'&&
  frontier===undefined&&selectedDates===undefined&&iso(today)&&iso(window.from)&&
  iso(window.through)&&window.from<=window.through&&window.through<today&&
  Number.isSafeInteger(window.days)&&window.days>=1&&window.days<=FRONTIER_MAX_DAYS,
  'APPROVED_WINDOW_SCOPE');
 return {from:window.from,through:window.through,days:window.days};
}
function selectApprovedWindowDates(window,pendingFrom){
 guard(iso(pendingFrom)&&pendingFrom>=window.from&&pendingFrom<=window.through,
  'FRONTIER_OUTSIDE_APPROVED_WINDOW');
 const available=Math.round((Date.parse(window.through+'T00:00:00Z')-
   Date.parse(pendingFrom+'T00:00:00Z'))/86400000)+1;
 return Array.from({length:Math.min(window.days,available)},(_,i)=>moveDate(pendingFrom,i));
}
function classifyFrontierDate(day){
 if(day.sourceErrors||day.reportedStatus==='SOURCE_INCOMPLETE')return 'SOURCE_INCOMPLETE';
 if(day.duplicateGroups)return 'DUPLICATE_ROWS';
 if(!day.storedRows||!day.expectedRows)return 'EMPTY_UNVERIFIED';
 if(day.missingExpectedRows||day.unexpectedStoredRows||day.storedRows!==day.expectedRows||
    day.expectedRowsWithoutStoredSignature!==0||!['VALID','PRICE_SUSPICIOUS'].includes(day.reportedStatus))
  return 'ROW_MISMATCH_OR_CONFLICT';
 if(day.sourceEvidence.otherSourceOrNumericUnverified)return 'SOURCE_OR_CURRENCY_UNVERIFIED';
 if(day.sourceEvidence.krxCarryCloseUnverified)return 'KRX_CARRY_CLOSE_UNVERIFIED';
 if(day.sourceEvidence.fundNavCarryEvidencePending)return 'FUND_NAV_CARRY_EVIDENCE_PENDING';
 if(day.reportedStatus!=='VALID')return 'ROW_MISMATCH_OR_CONFLICT';
 return null;
}
function planFrontierPrefix(report,wanted){
 const i=report.days.findIndex(x=>classifyFrontierDate(x)!==null);
 const last=i<0?wanted.length:i;
 return {kind:'FRONTIER_PREFIX_REVIEW_ONLY',from:wanted[0],through:wanted.at(-1),
  matchingPrefixDates:wanted.slice(0,last), firstBlocker:i<0?null:
   {date:wanted[i],reason:classifyFrontierDate(report.days[i])},
  needsSeparateReproof:true,automaticAdvanceAllowed:false,queueWrites:0,financeWrites:0};
}
export function assessBatch(response,requested,{frontierReview=false}={}){
  guard(response?.status==='ok'&&Array.isArray(response.checkedDates)
    &&Array.isArray(response.diagnostics)
    &&response.checkedDates.length===requested.length
    &&response.diagnostics.length===requested.length
    &&DIGEST.test(response.strictSourceDigest||'')
    &&typeof response.integritySourceRevision==='string'
    &&response.integritySourceRevision.length>0,
    'STRICT_REQUIRED');
  guard(response.checkedDates.join('|')===requested.join('|'),'DATE_SEQUENCE');
  const days=response.diagnostics.map(d=>{
    const result=assessDay(d);
    if(!frontierReview)return result;
    const sourceEvidence=frontierSourceEvidence(d);
    return {...result,sourceEvidence,sourceScopeUnverified:Boolean(sourceEvidence.krxCarryCloseUnverified||
      sourceEvidence.fundNavCarryEvidencePending||sourceEvidence.otherSourceOrNumericUnverified)};
  });
  guard(days.map(x=>x.date).join('|')===requested.join('|'),'DIAGNOSTIC_ORDER');
  return {days,revision:response.integritySourceRevision,
    digest:response.strictSourceDigest};
}
export function summarize(before,after,batches,selectedDates){
  const wanted=selectedDates===undefined?before?.dates:validateSelectedDates(selectedDates);
  guard(before?.dates&&after?.dates
    &&SUPPORTED_GAS_VERSIONS.has(before.gasVersion)
    &&before.gasVersion===after.gasVersion
    &&before.dates.join('|')===after.dates.join('|')
    &&before.cursor===after.cursor&&before.pendingFrom===after.pendingFrom,
    'QUEUE_CHANGED');
  const days=batches.flatMap(b=>b.days);
  guard(days.length===wanted.length
    &&days.map(x=>x.date).join('|')===wanted.join('|'),
    'INCOMPLETE_SCAN');
  const anchor=batches[0];
  guard(anchor&&DIGEST.test(anchor.digest),'STRICT_ANCHOR_MISSING');
  for(const b of batches)guard(b.revision===anchor.revision&&b.digest===anchor.digest,
    'SOURCE_CHANGED');
  const reasons={},stages={};
  for(const d of days){
    stages[d.planStage]=count((stages[d.planStage]||0)+1);
    for(const [k,v] of Object.entries(d.duplicateReasons))reasons[k]=count((reasons[k]||0)+v);
  }
  const totals={
    deferredDates:count(before.dates.length),
    checkedDates:count(days.length),
    scope:selectedDates===undefined?'DEFERRED_QUEUE':'EXPLICIT_DATES',
    duplicateGroups:count(days.reduce((sum,d)=>sum+d.duplicateGroups,0)),
    sourceErrorDates:count(days.filter(d=>d.sourceErrors>0).length),
    sourceErrorRecords:count(days.reduce((sum,d)=>sum+d.sourceErrors,0)),
    missingExpectedRows:count(days.reduce((sum,d)=>sum+d.missingExpectedRows,0)),
    expectedRowsWithStoredSignature:count(days.reduce((sum,d)=>sum+d.expectedRowsWithStoredSignature,0)),
    expectedRowsWithoutStoredSignature:count(days.reduce((sum,d)=>sum+d.expectedRowsWithoutStoredSignature,0)),
    expectedRowsWithStoredQtyCost:count(days.reduce((sum,d)=>sum+d.expectedRowsWithStoredQtyCost,0)),
    expectedRowsWithoutStoredQtyCost:count(days.reduce((sum,d)=>sum+d.expectedRowsWithoutStoredQtyCost,0)),
    expectedRowsWithAnyStoredQtyCostCandidate:count(days.reduce((sum,d)=>sum+d.expectedRowsWithAnyStoredQtyCostCandidate,0)),
    keysetDriftDates:count(days.filter(d=>d.planStage==='SNAPSHOT_KEYSET_DRIFT').length),
    unexpectedStoredCodes:count(days.reduce((sum,d)=>sum+d.unexpectedStoredCodes,0)),
    unexpectedStoredRows:count(days.reduce((sum,d)=>sum+d.unexpectedStoredRows,0)),
    sourceUnverifiedStoredCodes:count(days.reduce((sum,d)=>sum+d.sourceUnverifiedStoredCodes,0)),
    sourceUnverifiedStoredRows:count(days.reduce((sum,d)=>sum+d.sourceUnverifiedStoredRows,0))
  };
  return {mode:'STRICT_READ_ONLY_RECOVERY_DRYRUN',gasVersion:before.gasVersion,
    sourceRevisionStable:true,sourceDigestStable:true,deferredQueueStable:true,
    // Within this invocation only: prior executions can have different source rows.
    crossRunSourceStabilityCertified:false,backupRegistrySignatureVerified:false,
    ...totals,reasons,stages,days,
    rawPriceHistoryFullScanCertified:false,
    confirmedKrxNumericValuesCertified:false,
    fundCorporateActionsCertified:false,
    backupVerifiedForMutation:false,
    scriptLockWriterInstalled:false,
    changesToSourceData:0,changesToDeferredQueue:0,
    automaticDuplicateDeletionAllowed:false,writeAllowed:false,
    note:'This report classifies blockers, NOT rows to delete. A separately approved writer must re-read originals under ScriptLock and verify backups, full RAW source, historical ledger, KRX/NAV/FX, and post-write invariants.'};
}
// Only locally defined stage labels and a numeric HTTP status enter logs.
const REQUEST_STAGES=new Set(['AUTH_CHECK','STATUS_BEFORE','FIRST_BATCH',
  'ADDITIONAL_BATCH','INDEPENDENT_ANCHOR','STATUS_AFTER']);
class RequestFailure extends Error {
  constructor(code,stage,status){
    super('ISSUE507_REPAIR_DRYRUN_'+code);
    this.stage=REQUEST_STAGES.has(stage)?stage:'UNKNOWN';
    if(Number.isInteger(status)&&status>=100&&status<=599)this.httpStatus=status;
  }
}
function safeFailureLog(error){
  const value=String(error?.message||'');
  const code=/^ISSUE507_REPAIR_DRYRUN_[A-Z_]+$/.test(value)
    ?value:'ISSUE507_REPAIR_DRYRUN_UNKNOWN';
  if(!(error instanceof RequestFailure))return code;
  return code+' stage='+error.stage+
    (error.httpStatus===undefined?'':' httpStatus='+error.httpStatus);
}
async function request(url,token,action,args,fetchImpl,stage){
  let res;
  try {res=await fetchImpl(url,{method:'POST',redirect:'follow',
    headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
    body:new URLSearchParams({action,...args,accessToken:token}),
    signal:AbortSignal.timeout(240000)});}
  catch {throw new RequestFailure('NETWORK',stage);}
  if(!res?.ok)throw new RequestFailure('HTTP',stage,res?.status);
  try{return await res.json();}
  catch {throw new RequestFailure('JSON',stage,res.status);}
}
const SNAPSHOT_GAS_TIMING_KEYS=['totalMs','readMs','indexBuildMs','calculationMs'];
const durationMs=value=>Number.isFinite(value)&&value>=0&&value<=3600000?Math.round(value):null;
function snapshotGasTiming(performanceValue){
  const values={};
  if(!performanceValue||typeof performanceValue!=='object'||Array.isArray(performanceValue))return values;
  for(const key of SNAPSHOT_GAS_TIMING_KEYS){
    if(!Object.hasOwn(performanceValue,key))continue;
    const ms=durationMs(performanceValue[key]);
    if(ms!==null)values[key]=ms;
  }
  return values;
}
export async function runReadonly({url,token,fetchImpl=fetch,selectedDates,frontier,approvedWindow,
  today=new Date(Date.now()+9*3600000).toISOString().slice(0,10),now=()=>performance.now()}){
  const window=validateApprovedWindow(approvedWindow,frontier,selectedDates,today);
  let frontierDates=validateFrontierSpec(frontier,selectedDates,today);
  const requested=selectedDates===undefined?undefined:validateSelectedDates(selectedDates);
  const endpoint=validateWebAppUrl(url);
  guard(typeof token==='string'&&token.trim(),'TOKEN_MISSING');
  const bogus=token==='ISSUE507_REPAIR_DRYRUN_INVALID_TOKEN'
    ?'ISSUE507_REPAIR_DRYRUN_INVALID_TOKEN_2':'ISSUE507_REPAIR_DRYRUN_INVALID_TOKEN';
  const denied=await request(endpoint,bogus,'getAutomationStatus',{},fetchImpl,'AUTH_CHECK');
  guard(denied?.status==='error'&&denied.message==='인증 실패','AUTH_GUARD');
  const status=await request(endpoint,token,'getAutomationStatus',{},fetchImpl,'STATUS_BEFORE');
  const before=validateInventory(status);
  if(frontierDates||window){
    guard(before.gasVersion==='9.319','FRONTIER_VERSION');
    if(window)frontierDates=selectApprovedWindowDates(window,before.pendingFrom);
    else guard(before.pendingFrom===frontierDates[0],'FRONTIER_CHANGED');
  }
  const dates=frontierDates??requested??before.dates;
  guard(dates.length>0&&dates.length<=MAX_DATES,'DATE_LIMIT');
  const batches=[],auditTiming=[];
  const inspect=async(wanted,stage)=>{
    const start=now();
    const response=await request(endpoint,token,'diagnoseSnapshotIntegrityRange',
      {dates:wanted.join(','),strictReadonly:'1'},fetchImpl,stage);
    const wallMs=durationMs(now()-start);
    const batch=assessBatch(response,wanted,{frontierReview:frontierDates!==null});
    if(frontierDates&&batches.length)
      guard(batch.revision===batches[0].revision&&batch.digest===batches[0].digest,'SOURCE_CHANGED');
    // Report bounded numeric timings only. Missing server metrics are not zero.
    auditTiming.push({stage,dateCount:wanted.length,wallMs,gas:snapshotGasTiming(response.performance)});
    return batch;
  };
  // The strict range handler binds one shared source image and independently
  // rereads it after calculation. A bounded frontier does not need to repeat
  // that pair for two six-day calls. Preserve the independent anchor below
  // and the legacy chunk size for every non-frontier request.
  const batchSize=frontierDates ? FRONTIER_MAX_DAYS : CHUNK;
  for(let i=0;i<dates.length;i+=batchSize){
    const wanted=dates.slice(i,i+batchSize);
    batches.push(await inspect(wanted,i===0?'FIRST_BATCH':'ADDITIONAL_BATCH'));
  }
  // An independent complete digest re-read, not merely a cached version token.
  const anchorDate=dates.slice(0,1);
  const afterProof=await inspect(anchorDate,'INDEPENDENT_ANCHOR');
  batches.push({...afterProof,days:[]});
  const finalStatus=await request(endpoint,token,'getAutomationStatus',{},fetchImpl,'STATUS_AFTER');
  const after=validateInventory(finalStatus);
  const report={...summarize(before,after,batches,frontierDates??requested),auditTiming};
  if(!frontierDates)return report;
  return {...report,scope:'OBSERVED_QUEUE_PREFIX',frontierPlan:planFrontierPrefix(report,frontierDates),
    ...(window?{approvedWindow:{from:window.from,through:window.through,maxDates:window.days}}:{})};
}
function fixtureDay(date='2026-01-07'){
  const a=[date,'000001','INTERNAL',1,100,100,110,110,10,10,'KRX',''];
  const b=[date,'000001','INTERNAL',1,100,100,120,120,20,20,'KRX',''];
  const er=[date,'000001','INTERNAL',1,100,100,130,130,30,30,'KRX',''];
  return {date,status:'CONFLICT',storedRows:[a,b],expectedRows:[er],
    sourceDataErrors:[],duplicateKeys:[date+'|000001'],missingCodes:[],unexpectedCodes:[],
    duplicateSummary:{groups:1,exactDuplicate:0,singleExpectedMatch:0,
      manualProtected:0,unresolvedConflict:1,sourceIncomplete:0}};
}
export async function selfTest(){
  // The operational job has GAS credentials: feature-branch dispatch must not run it.
  const workflow=fs.readFileSync(new URL(
    '../.github/workflows/issue-507-supervised-repair-dryrun-readonly.yml',
    import.meta.url),'utf8');
  const runtimeIf=text=>text.match(/^  operational-readonly:\r?\n    if: ([^\r\n]+)\r?$/m)?.[1];
  const expectedIf="github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch'";
  assert.equal(runtimeIf(workflow),expectedIf,'supervised live audit must be main-only and manual');
  const branchUnsafe=workflow.replace(expectedIf,"github.event_name == 'workflow_dispatch'");
  assert.notEqual(runtimeIf(branchUnsafe),expectedIf,'feature branch live audit must be blocked');
  const invalidInventory={status:'ok',gasVersion:'9.244',automation:{
    gasVersion:'9.244',tradeSnapshotDeferredDates:['2026-01-08','2026-01-07'],
    tradeSnapshotDeferredCount:2,tradeSnapshotDeferredOldestDate:'2026-01-08',
    tradeSnapshotDeferredCursor:'',pendingTradeSnapshotRebuildFrom:''}};
  assert.throws(()=>validateInventory(invalidInventory),/INVENTORY_DATES/);
  // Do not mistake the still-running v9.281 and approved v9.282 contracts
  // for unsupported versions. Reject any undeclared/unmatched gasVersion.
  const validInventory={...invalidInventory,automation:{...invalidInventory.automation,
    tradeSnapshotDeferredDates:['2026-01-07','2026-01-08'],
    tradeSnapshotDeferredOldestDate:'2026-01-07'}};
  for(const version of ['9.244','9.281','9.282']){
    const v={...validInventory,gasVersion:version,
      automation:{...validInventory.automation,gasVersion:version}};
    assert.equal(validateInventory(v).gasVersion,version);
  }
  assert.throws(()=>validateInventory({...validInventory,gasVersion:'9.283'}),/INVENTORY_SCHEMA/);
  assert.throws(()=>validateInventory({...validInventory,gasVersion:'9.281'}),/INVENTORY_SCHEMA/);
  assert.throws(()=>validateInventory({...validInventory,gasVersion:'9.282',
    automation:{...validInventory.automation,gasVersion:'9.281'}}),/INVENTORY_SCHEMA/);
  const x=fixtureDay(),a=assessDay(x);
  assert.equal(a.duplicateGroups,1);
  assert.equal(a.duplicateReasons.VALUATION_OR_SOURCE_DRIFT,1);
  assert.equal(a.expectedRowsWithStoredQtyCost,1);
  assert.equal(a.expectedRowsWithStoredSignature,0);
  assert.equal(a.readyToWrite,false);
  const near=structuredClone(x);
  near.expectedRows[0][3]=1;
  near.expectedRows[0][5]=100;
  near.storedRows[0][3]=1.000000001;
  near.storedRows[0][5]=100.4;
  near.storedRows[1][3]=1.000000001;
  near.storedRows[1][5]=100.4;
  const withinPrecision=assessDay(near);
  assert.equal(withinPrecision.expectedRowsWithStoredQtyCost,1);
  assert.equal(withinPrecision.expectedRowsWithoutStoredQtyCost,0);
  // Both rows agree at GAS qty/cost precision, but have distinct evaluations.
  assert.equal(withinPrecision.duplicateReasons.VALUATION_OR_SOURCE_DRIFT,1);
  assert.equal(withinPrecision.expectedRowsWithAnyStoredQtyCostCandidate,1);
  // Diagnostic representative is row 1, even if row 2 exactly matches ledger.
  const firstWrongLaterCorrect=structuredClone(x);
  firstWrongLaterCorrect.storedRows[0][3]=2;
  firstWrongLaterCorrect.storedRows[0][5]=200;
  firstWrongLaterCorrect.storedRows[1][3]=1;
  firstWrongLaterCorrect.storedRows[1][5]=100;
  const representative=assessDay(firstWrongLaterCorrect);
  assert.equal(representative.duplicateReasons.LEDGER_QTY_COST_DRIFT,1);
  assert.equal(representative.expectedRowsWithStoredQtyCost,0);
  assert.equal(representative.expectedRowsWithoutStoredQtyCost,1);
  assert.equal(representative.expectedRowsWithAnyStoredQtyCostCandidate,1);
  const firstCorrectLaterWrong=structuredClone(firstWrongLaterCorrect);
  firstCorrectLaterWrong.storedRows.reverse();
  const firstCorrectResult=assessDay(firstCorrectLaterWrong);
  assert.equal(firstCorrectResult.expectedRowsWithStoredQtyCost,1);
  assert.equal(firstCorrectResult.expectedRowsWithAnyStoredQtyCostCandidate,1);
  const distinctQty=structuredClone(near);
  distinctQty.storedRows[0][3]=1.000000011;
  distinctQty.storedRows[1][3]=1.000000011;
  assert.equal(assessDay(distinctQty).expectedRowsWithStoredQtyCost,0);
  const distinctCost=structuredClone(near);
  distinctCost.storedRows[0][5]=100.51;
  distinctCost.storedRows[1][5]=100.51;
  assert.equal(assessDay(distinctCost).expectedRowsWithStoredQtyCost,0);
  const manual=structuredClone(x);manual.storedRows[1][10]='MANUAL';
  assert.equal(assessDay(manual).duplicateReasons.MANUAL_PROTECTED,1);
  const one=structuredClone(x);one.storedRows[1]=structuredClone(one.expectedRows[0]);
  assert.equal(assessDay(one).duplicateReasons.UNIQUE_EXPECTED_SIGNATURE,1);
  const absent=structuredClone(x);absent.expectedRows=[];absent.missingCodes=[];
  absent.unexpectedCodes=['000001'];
  const orphan=assessDay(absent);
  assert.equal(orphan.duplicateReasons.NO_LEDGER_EXPECTED_ROW,1);
  assert.equal(orphan.unexpectedStoredCodes,1);
  assert.equal(orphan.unexpectedStoredRows,2);
  const wrongOrphan=structuredClone(absent);wrongOrphan.unexpectedCodes=[];
  assert.throws(()=>assessDay(wrongOrphan),/UNEXPECTED_SUMMARY_DRIFT/);
  const isolated=structuredClone(x);
  isolated.storedRows.push([x.date,'000002','INTERNAL',1,10,10,9,9,-1,-10,'KRX','']);
  isolated.unexpectedCodes=['000002'];
  assert.equal(assessDay(isolated).unexpectedStoredCodes,1);
  assert.equal(assessDay(isolated).unexpectedStoredRows,1);
  const wrongSameCount=structuredClone(isolated);wrongSameCount.unexpectedCodes=['000003'];
  assert.throws(()=>assessDay(wrongSameCount),/UNEXPECTED_SUMMARY_DRIFT/);
  const mixed=structuredClone(x);
  mixed.status='PARTIAL';
  mixed.storedRows=[[x.date,'000002','INTERNAL',1,10,10,9,9,-1,-10,'KRX','']];
  mixed.duplicateKeys=[];mixed.duplicateSummary.groups=0;
  mixed.missingCodes=['000001'];mixed.unexpectedCodes=['000002'];
  const mixedResult=assessDay(mixed);
  assert.equal(mixedResult.planStage,'SNAPSHOT_KEYSET_DRIFT');
  assert.equal(mixedResult.missingExpectedRows,1);
  assert.equal(mixedResult.unexpectedStoredCodes,1);
  assert.equal(mixedResult.expectedRowsWithStoredQtyCost,0);
  assert.equal(mixedResult.readyToWrite,false);
  const source=structuredClone(x);source.status='SOURCE_INCOMPLETE';source.sourceDataErrors=['INTERNAL'];
  assert.equal(assessDay(source).duplicateReasons.SOURCE_UNVERIFIED,1);
  const incomplete=structuredClone(absent);incomplete.status='SOURCE_INCOMPLETE';
  incomplete.sourceDataErrors=['INTERNAL'];
  const safeIncomplete=assessDay(incomplete);
  assert.equal(safeIncomplete.unexpectedStoredCodes,0);
  assert.equal(safeIncomplete.unexpectedStoredRows,0);
  assert.equal(safeIncomplete.sourceUnverifiedStoredCodes,1);
  assert.equal(safeIncomplete.sourceUnverifiedStoredRows,2);
  const ledger=structuredClone(x);ledger.storedRows[0][3]=2;
  ledger.storedRows[1][3]=2;
  assert.equal(assessDay(ledger).duplicateReasons.LEDGER_QTY_COST_DRIFT,1);
  const bad=structuredClone(x);bad.duplicateKeys=[];
  assert.throws(()=>assessDay(bad),/DRIFT/);
  const d='a'.repeat(64);
  const before={dates:[x.date],cursor:x.date,pendingFrom:'2026-01-08',gasVersion:'9.244'};
  const batch={days:[a],digest:d,revision:'100'};
  const baselineReport=summarize(before,before,[batch]);
  assert.equal(baselineReport.gasVersion,'9.244');
  assert.throws(()=>summarize(before,{...before,gasVersion:'9.282'},[batch]),/QUEUE_CHANGED/);
  assert.equal(baselineReport.writeAllowed,false);
  assert.equal(baselineReport.expectedRowsWithStoredQtyCost,1);
  assert.equal(baselineReport.expectedRowsWithAnyStoredQtyCostCandidate,1);
  assert.equal(baselineReport.expectedRowsWithoutStoredSignature,1);
  assert.equal(baselineReport.crossRunSourceStabilityCertified,false);
  assert.equal(baselineReport.backupRegistrySignatureVerified,false);
  const mixedReport=summarize(before,before,[{...batch,days:[mixedResult]}]);
  assert.equal(mixedReport.keysetDriftDates,1);
  assert.throws(()=>summarize(before,before,[batch,{days:[],digest:'b'.repeat(64),revision:'100'}]),/SOURCE_CHANGED/);
  const baseStatus={status:'ok',gasVersion:'9.244',automation:{gasVersion:'9.244',
    tradeSnapshotDeferredDates:[x.date],tradeSnapshotDeferredCount:1,
    tradeSnapshotDeferredOldestDate:x.date,tradeSnapshotDeferredCursor:x.date,
    pendingTradeSnapshotRebuildFrom:'2026-01-08'}};
  const payload={status:'ok',checkedDates:[x.date],diagnostics:[x],
    strictSourceDigest:d,integritySourceRevision:'100'};
  const calls=[];
  const stub=async(_endpoint,opts)=>{
    calls.push(opts.body.get('action'));
    const obj=opts.body.get('accessToken')==='TEST_TOKEN'
      ?opts.body.get('action')==='getAutomationStatus'?baseStatus:payload
      :{status:'error',message:'인증 실패'};
    return {ok:true,json:async()=>obj};
  };
  const report=await runReadonly({
    url:'https://script.google.com/macros/s/TEST/exec',
    token:'TEST_TOKEN',fetchImpl:stub});
  assert.equal(report.duplicateGroups,1);
  assert.equal(report.gasVersion,'9.244');
  for(const version of ['9.281','9.282']){
    let count=0;
    const upgraded=await runReadonly({
      url:'https://script.google.com/macros/s/TEST/exec',token:'TEST_TOKEN',
      fetchImpl:async(_endpoint,opts)=>{
        const action=opts.body.get('action');
        const response=opts.body.get('accessToken')!=='TEST_TOKEN'
          ?{status:'error',message:'인증 실패'}
          :action==='getAutomationStatus'
            ?{...baseStatus,gasVersion:version,
              automation:{...baseStatus.automation,gasVersion:version}}
            :payload;
        count++;
        return {ok:true,json:async()=>response};
      }
    });
    assert.equal(upgraded.gasVersion,version);
    assert.equal(upgraded.writeAllowed,false);
    assert.equal(upgraded.changesToSourceData,0);
    assert.equal(count,5);
  }
  let statusCall=0;
  await assert.rejects(()=>runReadonly({
    url:'https://script.google.com/macros/s/TEST/exec',token:'TEST_TOKEN',
    fetchImpl:async(_endpoint,opts)=>{
      const obj=opts.body.get('accessToken')!=='TEST_TOKEN'
        ?{status:'error',message:'인증 실패'}
        :opts.body.get('action')==='getAutomationStatus'
          ?{...baseStatus,gasVersion:++statusCall===1?'9.281':'9.282',
             automation:{...baseStatus.automation,gasVersion:statusCall===1?'9.281':'9.282'}}
          :payload;
      return {ok:true,json:async()=>obj};
    }
  }),/QUEUE_CHANGED/,'a mid-audit release change must invalidate the proof');
  assert.equal(report.days.length,1);
  assert.equal(report.unexpectedStoredCodes,0);
  assert.equal(report.writeAllowed,false);
  assert.ok(!JSON.stringify(report).includes('000001'));
  assert.ok(!JSON.stringify(report).includes('INTERNAL'));
  // A pending cursor can exist with zero deferred dates. Inspect exactly the
  // requested stored dates without expanding, clearing or declaring the queue clean.
  const pending={...baseStatus,gasVersion:'9.319',automation:{...baseStatus.automation,
    gasVersion:'9.319',tradeSnapshotDeferredDates:[],tradeSnapshotDeferredCount:0,
    tradeSnapshotDeferredOldestDate:'',tradeSnapshotDeferredCursor:'',pendingTradeSnapshotRebuildFrom:'2026-01-01'}};
  const targetOptions={url:'https://script.google.com/macros/s/TEST/exec',token:'TEST_TOKEN'};
  const targets=['2026-08-30','2026-08-31','2026-12-03'];
  const repairRead=async(shift=false)=>{
    let statusReads=0;
    const times=[100,211.7,240,293.2],seen=[];
    const out=await runReadonly({...targetOptions,selectedDates:targets,now:()=>times.shift(),fetchImpl:async(_url,{body})=>{
      const action=body.get('action');
      if(body.get('accessToken')!=='TEST_TOKEN')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
      if(action==='getAutomationStatus'){
        statusReads++;
        const data=structuredClone(pending);
        if(shift&&statusReads===2)data.automation.pendingTradeSnapshotRebuildFrom='2026-01-02';
        return {ok:true,json:async()=>data};
      }
      assert.equal(action,'diagnoseSnapshotIntegrityRange');
      assert.equal(body.get('strictReadonly'),'1');
      const dates=body.get('dates').split(',');
      seen.push(dates);
      const performance=seen.length===1
        ?{totalMs:97.2,readMs:65,indexBuildMs:16,calculationMs:12,secret:'MUST_NOT_LOG'}
        :{totalMs:44,readMs:'MUST_NOT_LOG',indexBuildMs:-1,calculationMs:Infinity};
      return {ok:true,json:async()=>({...payload,checkedDates:dates,diagnostics:dates.map(fixtureDay),performance})};
    }});
    assert.deepEqual(seen,[targets,targets.slice(0,1)]);
    return out;
  };
  const exact=await repairRead();
  assert.equal(exact.gasVersion,'9.319');
  assert.equal(exact.deferredDates,0);
  assert.equal(exact.checkedDates,3);
  assert.equal(exact.scope,'EXPLICIT_DATES');
  assert.equal(exact.writeAllowed,false);
  assert.equal(exact.changesToDeferredQueue,0);
  assert.deepEqual(exact.auditTiming,[
    {stage:'FIRST_BATCH',dateCount:3,wallMs:112,gas:{totalMs:97,readMs:65,indexBuildMs:16,calculationMs:12}},
    {stage:'INDEPENDENT_ANCHOR',dateCount:1,wallMs:53,gas:{totalMs:44}}
  ]);
  assert.ok(!JSON.stringify(exact).includes('MUST_NOT_LOG'));
  assert.deepEqual(report.auditTiming.map(x=>[x.stage,x.gas]),[
    ['FIRST_BATCH',{}],['INDEPENDENT_ANCHOR',{}]
  ]);
  await assert.rejects(()=>repairRead(true),/QUEUE_CHANGED/);
  for(const selectedDates of [[],['2026-02-30'],[targets[1],targets[0]],[targets[0],targets[0]],Array(61).fill(targets[0])])
    await assert.rejects(()=>runReadonly({...targetOptions,selectedDates,fetchImpl:()=>assert.fail('invalid date must not start any request')}),/EXPLICIT_DATES/);
  assert.deepEqual(calls,['getAutomationStatus','getAutomationStatus',
    'diagnoseSnapshotIntegrityRange','diagnoseSnapshotIntegrityRange',
    'getAutomationStatus']);
  // A frontier is a *plan*, never a request to mutate the queue.
  const date='2026-01-12', today='2026-12-06', frontier={expectedFrom:date,days:12};
  const inventory=(pendingFrom=date,gasVersion='9.319')=>({status:'ok',gasVersion,automation:{
    gasVersion,pendingTradeSnapshotRebuildFrom:pendingFrom,tradeSnapshotDeferredDates:[],
    tradeSnapshotDeferredCount:0,tradeSnapshotDeferredOldestDate:'',tradeSnapshotDeferredCursor:''}});
  const dayFor=(d,{mismatch=false,manual=false,empty=false,missingSource=false}={})=>{
    const row=[d,'000001','SIMULATED_ONLY',1,10,10,12,12,2,20,manual?'MANUAL':'KRX',''];
    const stored=mismatch?[d,'000001','SIMULATED_ONLY',1,10,10,12,11,1,10,'KRX','']:row;
    return {date:d,status:missingSource?'SOURCE_INCOMPLETE':mismatch?'MISMATCH':'VALID',
      storedRows:empty?[]:[stored],expectedRows:empty?[]:[row],sourceDataErrors:missingSource?['SIMULATED_PRIVATE']:[],
      duplicateKeys:[],missingCodes:[],unexpectedCodes:[],duplicateSummary:{groups:0}};
  };
  const sim=(opts={})=>{
    const calls=[],ranges=[];
    let authChecks=0,strictReads=0;
    return {calls,ranges,execute:()=>runReadonly({
      url:'https://script.google.com/macros/s/TEST/exec',token:'VALID_FIXTURE_TOKEN',today,frontier,
      ...opts.input,fetchImpl:async(_url,{body,method})=>{
       assert.equal(method,'POST');
       const a=body.get('action');calls.push(a);
       assert(!body.has('apply'));assert(!body.has('write'));assert(!body.has('persist'));
       let data;
       if(a==='getAutomationStatus'){
        assert.equal(body.size,2);
        if(body.get('accessToken')!=='VALID_FIXTURE_TOKEN')data={status:'error',message:'인증 실패'};
        else data=authChecks++===0?inventory(opts.initialFrom,opts.gasVersion):inventory(opts.finalFrom,opts.gasVersion);
       }else{
        assert.equal(a,'diagnoseSnapshotIntegrityRange');assert.equal(body.size,4);
        assert.equal(body.get('strictReadonly'),'1');
        const checkedDates=body.get('dates').split(',');ranges.push(checkedDates);
        strictReads++;
        if(opts.throwAt===strictReads)throw Error('SIMULATED_PRIVATE');
        data={status:'ok',checkedDates,integritySourceRevision:'synthetic-revision',strictSourceDigest:'a'.repeat(64),
          diagnostics:checkedDates.map(d=>dayFor(d,opts.special?.[d]))};
        if(opts.driftAt===strictReads)data.strictSourceDigest='b'.repeat(64);
        if(opts.shortAt===strictReads)data.checkedDates=checkedDates.slice(0,-1);
       }
       if(opts.responseFailure?.at===calls.length){
        if(opts.responseFailure.kind==='NETWORK')throw Error('FIXTURE_PRIVATE_URL_AND_TOKEN');
        if(opts.responseFailure.kind==='HTTP')return {ok:false,status:503,
          json:()=>assert.fail('non-success HTTP body must not be parsed')};
        return {ok:true,status:200,json:async()=>{throw SyntaxError('FIXTURE_PRIVATE_BODY');}};
       }
       return {ok:true,json:async()=>data};
      }})};
  };
  const goodSim=sim(), front=await goodSim.execute();
  assert.equal(front.scope,'OBSERVED_QUEUE_PREFIX');
  assert.equal(front.checkedDates,12);assert.deepEqual(goodSim.ranges.map(r=>r.length),[12,1]);
  assert.deepEqual(goodSim.ranges[1],[date]);
  assert.equal(goodSim.calls.length,5);
  assert.equal(front.frontierPlan.matchingPrefixDates.length,12);
  assert.equal(front.frontierPlan.firstBlocker,null);assert.equal(front.writeAllowed,false);
  assert.equal(front.frontierPlan.automaticAdvanceAllowed,false);
  assert.equal(front.frontierPlan.queueWrites,0);
  assert(!JSON.stringify(front).includes('SIMULATED_ONLY'));
  for(const [kind,reason] of Object.entries({mismatch:'ROW_MISMATCH_OR_CONFLICT',manual:'SOURCE_OR_CURRENCY_UNVERIFIED',
    empty:'EMPTY_UNVERIFIED',missingSource:'SOURCE_INCOMPLETE'})){
   const check=await sim({special:{'2026-01-14':{[kind]:true}}}).execute();
   assert.deepEqual(check.frontierPlan.matchingPrefixDates,['2026-01-12','2026-01-13']);
   assert.deepEqual(check.frontierPlan.firstBlocker,{date:'2026-01-14',reason});
   assert.equal(check.checkedDates,12);assert.equal(check.frontierPlan.queueWrites,0);
  }
  const legacyExplicit=sim({input:{frontier:undefined,selectedDates:goodSim.ranges[0]}});
  const legacyExplicitResult=await legacyExplicit.execute();
  assert.deepEqual(legacyExplicit.ranges.map(r=>r.length),[6,6,1]);
  assert.equal(legacyExplicitResult.checkedDates,12);
  assert.equal(legacyExplicitResult.writeAllowed,false);
  const oneDay=sim({input:{frontier:{expectedFrom:date,days:1}}});
  await oneDay.execute();
  assert.deepEqual(oneDay.ranges,[[date],[date]],'even a one-day frontier still requires an independent anchor reread');
  // Real response shape, synthetic rows only. Exact-date mode must not change.
  const navRow=[date,'F00001','SIMULATED_ONLY',1,10,10,12,12,2,20,'FUND_NAV_CARRY@2026-01-09',''];
  const krxRow=[date,'12345A','SIMULATED_ONLY',1,10,10,12,12,2,20,'KRX_CARRY@2026-01-09',''];
  const nav={code:'F00001',source:navRow[10],sourceDate:'2026-01-09',valueDate:'2026-01-09',temporary:true};
  const inspectCarry=(rows,navStates=[nav],other={})=>assessBatch({status:'ok',checkedDates:[date],
    strictSourceDigest:'a'.repeat(64),integritySourceRevision:'synth',
    diagnostics:[{...dayFor(date),expectedRows:rows,storedRows:rows,fundNavStates:navStates,foreignFxStates:[],...other}]
  },[date],{frontierReview:true}).days[0];
  for(const [rows,navStates,overrides,reason,verified] of [
    [[navRow],[nav],{},null,1],
    [[navRow,krxRow],[nav],{},'KRX_CARRY_CLOSE_UNVERIFIED',1],
    [[krxRow],[],{},'KRX_CARRY_CLOSE_UNVERIFIED',0],
    [[navRow],[],{},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[{...nav,valueDate:undefined}],{},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[{...nav,valueDate:'2026-01-13'}],{},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[{...nav,sourceDate:'2026-01-08'}],{},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[nav,nav],{},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[nav],{foreignFxStates:[{code:'F00001'}]},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[nav],{foreignFxStates:undefined},'FUND_NAV_CARRY_EVIDENCE_PENDING',0],
    [[navRow],[nav],{status:'PRICE_SUSPICIOUS'},'ROW_MISMATCH_OR_CONFLICT',1],
    [[navRow],[nav],{storedRows:[[...navRow.slice(0,7),13,...navRow.slice(8)]]},'ROW_MISMATCH_OR_CONFLICT',0],
    [[[...navRow.slice(0,6),'12',...navRow.slice(7)]],[nav],{},'SOURCE_OR_CURRENCY_UNVERIFIED',0],
    [[[...krxRow.slice(0,10),'KRX_CARRY@2026-02-30','']],[],{},'SOURCE_OR_CURRENCY_UNVERIFIED',0],
    [[[...krxRow.slice(0,10),'KRX_CARRY@2026-01-12','']],[],{},'SOURCE_OR_CURRENCY_UNVERIFIED',0],
  ]){
    const d=inspectCarry(rows,navStates,overrides);
    assert.equal(classifyFrontierDate(d),reason);
    assert.equal(d.sourceEvidence.fundNavCarryAsOfVerified,verified);
    assert(!JSON.stringify(d).match(/SIMULATED_ONLY|F00001|12345A/));
  }
  for(const [opts,reason,maxCalls] of [
   [{initialFrom:'2026-01-13'},/FRONTIER_CHANGED/,2],
   [{gasVersion:'9.320'},/FRONTIER_VERSION/,2],
   [{driftAt:2},/SOURCE_CHANGED/,4],
   [{shortAt:2},/STRICT_REQUIRED/,4],
   [{shortAt:1},/STRICT_REQUIRED/,3],
   [{throwAt:1},/DRYRUN_NETWORK/,3],
   [{throwAt:2},/DRYRUN_NETWORK/,4],
   [{finalFrom:'2026-01-13'},/QUEUE_CHANGED/,5],
   [{input:{frontier:{expectedFrom:'2026-02-30',days:1}}},/FRONTIER_SCOPE/,0],
   [{input:{frontier:{expectedFrom:'2026-01-12',days:13}}},/FRONTIER_SCOPE/,0],
   [{input:{frontier:{expectedFrom:'2026-12-05',days:2}}},/FRONTIER_SCOPE/,0],
   [{input:{selectedDates:[date]}},/FRONTIER_SCOPE/,0],
  ]){
   const run=sim(opts);
   await assert.rejects(()=>run.execute(),reason);
   assert.equal(run.calls.length,maxCalls);
  }
  const frontierStages=['AUTH_CHECK','STATUS_BEFORE','FIRST_BATCH','INDEPENDENT_ANCHOR','STATUS_AFTER'];
  const stageCases=frontierStages.map((stage,index)=>({stage,at:index+1,kind:'JSON',http:200}));
  stageCases.push({stage:'ADDITIONAL_BATCH',at:4,kind:'JSON',http:200,
    input:{frontier:undefined,selectedDates:goodSim.ranges[0]}},
    {stage:'FIRST_BATCH',at:3,kind:'HTTP',http:503},{stage:'AUTH_CHECK',at:1,kind:'NETWORK'});
  for(const {stage,at,kind,http,input} of stageCases){
    const run=sim({input,responseFailure:{at,kind}});
    await assert.rejects(()=>run.execute(),error=>{
      assert.equal(safeFailureLog(error),'ISSUE507_REPAIR_DRYRUN_'+kind+' stage='+stage+
        (http===undefined?'':' httpStatus='+http));
      assert(!safeFailureLog(error).includes('FIXTURE_PRIVATE'));
      return true;
    });
    assert.equal(run.calls.length,at,'do not continue or retry a failed read');
  }
  assert.equal(safeFailureLog(Error('FIXTURE_PRIVATE_BODY')),'ISSUE507_REPAIR_DRYRUN_UNKNOWN');
  assert.equal(safeFailureLog(Error('ISSUE507_REPAIR_DRYRUN_FRONTIER_CHANGED')),
    'ISSUE507_REPAIR_DRYRUN_FRONTIER_CHANGED');
  // Bounds apply before any date read, including the independent recheck.
  const approvedWindow={from:'2026-01-24',through:'2026-02-15',days:12};
  const windowFixture=(initialFrom,opts={})=>sim({...opts,initialFrom,
    finalFrom:opts.finalFrom??initialFrom,
    input:{frontier:undefined,approvedWindow,...opts.input}});
  for(const [start,last,count] of [
    ['2026-01-24','2026-02-04',12],
    ['2026-01-30','2026-02-10',12],
    ['2026-02-12','2026-02-15',4],
    ['2026-02-15','2026-02-15',1],
  ]){
    const run=windowFixture(start), out=await run.execute();
    assert.equal(out.checkedDates,count); assert.deepEqual(run.ranges.map(r=>r.length),[count,1]);
    assert.deepEqual(run.ranges[1],[start]);
    assert.equal(out.frontierPlan.from,start); assert.equal(out.frontierPlan.through,last);
    assert.deepEqual(out.approvedWindow,{from:approvedWindow.from,through:approvedWindow.through,maxDates:12});
    assert.equal(out.frontierPlan.automaticAdvanceAllowed,false);
    assert.equal(out.writeAllowed,false);assert.equal(out.changesToDeferredQueue,0);assert.equal(out.changesToSourceData,0);
  }
  for(const [start,opts,error,calls] of [
    ['2026-01-23',{},'FRONTIER_OUTSIDE_APPROVED_WINDOW',2],
    ['2026-02-16',{},'FRONTIER_OUTSIDE_APPROVED_WINDOW',2],
    ['',{},'FRONTIER_OUTSIDE_APPROVED_WINDOW',2],
    ['2026-02-30',{},'INVENTORY_DATES',2],
    ['2026-02-12',{gasVersion:'9.320'},'FRONTIER_VERSION',2],
    ['2026-02-12',{finalFrom:'2026-02-13'},'QUEUE_CHANGED',5],
    ['2026-02-12',{shortAt:1},'STRICT_REQUIRED',3],
    ['2026-02-12',{driftAt:2},'SOURCE_CHANGED',4],
    ['2026-02-12',{input:{frontier}},'APPROVED_WINDOW_SCOPE',0],
    ['2026-02-12',{input:{selectedDates:[date]}},'APPROVED_WINDOW_SCOPE',0],
    ['2026-02-12',{input:{approvedWindow:{...approvedWindow,through:''}}},'APPROVED_WINDOW_SCOPE',0],
    ['2026-02-12',{input:{approvedWindow:{...approvedWindow,through:today}}},'APPROVED_WINDOW_SCOPE',0],
    ['2026-02-12',{input:{approvedWindow:{...approvedWindow,from:'2026-03-01'}}},'APPROVED_WINDOW_SCOPE',0],
    ['2026-02-12',{input:{approvedWindow:{...approvedWindow,days:13}}},'APPROVED_WINDOW_SCOPE',0],
  ]){
    const run=windowFixture(start,opts);
    await assert.rejects(()=>run.execute(),new RegExp('ISSUE507_REPAIR_DRYRUN_'+error+'$'));
    assert.equal(run.calls.length,calls);
    if(calls<=2)assert.deepEqual(run.ranges,[]);
  }
  console.log('Approved window: PASS; 4 bounded successes and 14 safe stops (no live calls).');
  console.log('Request failure stage log: PASS; 8 simulated failures, no sensitive output or retries.');
  console.log('Issue #507 recovery dry-run STRICT READ ONLY contract: PASS; 12+1 bounded frontier, exact-date 6+6+1 compatibility, 15 carry cases (no live calls).');
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
  try {
    if(process.argv.includes('--self-test'))await selfTest();
    else {
     const days=process.env.SNAPSHOT_FRONTIER_DAYS||'', expectedFrom=process.env.SNAPSHOT_EXPECTED_FRONTIER||'';
     const from=process.env.SNAPSHOT_APPROVED_WINDOW_START||'', through=process.env.SNAPSHOT_APPROVED_WINDOW_END||'';
     const limit=/^(?:[1-9]|1[0-2])$/.test(days)?Number(days):NaN;
     const approvedWindow=(from||through)?{from,through,days:limit}:undefined;
     const frontier=(expectedFrom||(!approvedWindow&&days))?{days:limit,expectedFrom}:undefined;
     if(frontier||approvedWindow)guard(process.env.GITHUB_REPOSITORY==='cyyoung111-dev/portfolio'&&
       process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_EVENT_NAME==='workflow_dispatch'&&
       process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_WORKFLOW_REF===
         'cyyoung111-dev/portfolio/.github/workflows/issue-507-supervised-repair-dryrun-readonly.yml@refs/heads/main',
       'FRONTIER_DISPATCH');
     console.log(JSON.stringify(await runReadonly({
      frontier,approvedWindow,
      url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN,
      selectedDates:process.env.SNAPSHOT_AUDIT_DATES===undefined||process.env.SNAPSHOT_AUDIT_DATES===''
        ?undefined:process.env.SNAPSHOT_AUDIT_DATES.split(',')})));
    }
  } catch(e) {
    if(process.argv.includes('--self-test'))console.error(String(e?.stack||e).slice(0,2000));
    else console.error(safeFailureLog(e));
    process.exitCode=1;
  }
}
