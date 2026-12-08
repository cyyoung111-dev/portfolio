#!/usr/bin/env node
// Post-backfill monitoring: consume ONLY the sanitized READ_ONLY output from
// diagnose-backfill-status.mjs. Never call a GAS write endpoint or log secrets.
import fs from 'node:fs';
import {krxSessionStatus} from './krx-session-calendar.mjs';
import {usSessionStatus} from './us-market-session-calendar.mjs';

// The prior READ_ONLY sanitizer already classifies these values; never
// forward free-form GAS exception text or an unrecognized reason to logs.
const HISTORICAL_REASONS=new Set(['STARTED','COMPLETE','FAILED','NO_WORK',
  'FUND_ACTIVE','CLOSE_ACTIVE','BACKFILL_BUSY','LEASE_CONFLICT',
  'BLOCKED_PRECONDITION','EXCEPTION']);
const BACKFILL_FAILURE_CLASSES=new Set([
  'DETAIL_NOT_EXPOSED','SAVED_SNAPSHOT_DATE_INVALID',
  'SAVED_SNAPSHOT_INTEGRITY_FAILED','SAVED_KRX_OR_SNAPSHOT_PROOF_FAILED',
  'CLOSE_RECONCILIATION_FAILED','BACKUP_SAFETY_FAILED',
  'PRICE_WRITE_NOT_CONFIRMED','KRX_PRICE_SOURCE_OR_COVERAGE',
  'SNAPSHOT_SAVE_OR_PROOF','LEASE_OR_WRITER_CONFLICT',
  'FUND_OR_NAV_PRECONDITION','OTHER_UNCLASSIFIED']);
const safeBucket=(value,allowed)=>value==null?'NOT_REPORTED':
  allowed.has(value)?value:'UNVERIFIED';
const safeRunDate=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return '-';
  const parsed=new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.getTime())
    &&parsed.toISOString().slice(0,10)===value?value:'-';
};

function kstDay(now) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',
    year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
function previousDay(date) {
  const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-1);
  return d.toISOString().slice(0,10);
}
// Only a single exact T-1 KRX-open date may be a known 08:00 publication wait.
// Unknown holidays, multiple backlogs and non-provider failures still alert.
function previousOpenKrxDate(date) {
  let cursor=date;
  for(let i=0;i<14;i++) {
    cursor=previousDay(cursor);
    const session=krxSessionStatus(cursor);
    if(session==='OPEN')return cursor;
    if(session!=='CLOSED')return null;
  }
  return null;
}
// Independent Apps Script process visibility requires script.processes OAuth
// scope. Existing authenticated GAS checkpoint status is useful, but cannot
// establish an actual time-driven invocation or successful Snapshot write.
// Bucket and whitelist every value: do not expose GAS worker raw detail.
const WORKER_CHECKPOINT_STATES=new Set(['RUNNING','IDLE','LEDGER_WRITE_UNVERIFIED',
  'SOURCE_UNSTABLE','DEFERRED_RETRY','DEFERRED_RESOLVED','BLOCKED',
  'NO_EXISTING_SNAPSHOT','DEFERRED_OUTSTANDING','COMPLETED','PENDING','ERROR']);
const WORKER_RUNTIME_CLASSES=new Set(['NO_CHECKPOINT','NOT_RUNNING',
  'RUNNING_START_UNAVAILABLE','FUTURE_START_UNVERIFIED',
  'STALE_RUNNING_TIMEOUT_SUSPECTED','RUNNING_RECENT_UNCONFIRMED']);
const SNAPSHOT_PUBLIC_WORKER_PHASES=new Set(['ENTRY','LEDGER_FINGERPRINT','QUEUE_READ',
 'DATE_DISCOVERY','DATE_SOURCE_COLLECTION','DATE_DISCOVERY_COMPLETE','DATE_DIAGNOSTIC',
 'CURSOR_COMMIT','DEFERRED_RETRY','DATE_PRECHECK','DATE_PRECHECK_COMPLETE','DATE_EXACT_MATCH','DATE_REBUILD',
 'DATE_REBUILD_COMPLETE','DATE_FAILURE_RECHECK','DATE_FAILURE_RECHECK_COMPLETE',
 'DATE_POSTCHECK','DATE_POSTCHECK_COMPLETE']);
export function describeTradeSnapshotQueue(data) {
  const next=safeRunDate(data?.pendingTradeSnapshotRebuildFrom);
  const count=data?.tradeSnapshotDeferredCount;
  const known=Number.isInteger(count)&&count>=0&&count<=600;
  const oldest=safeRunDate(data?.tradeSnapshotDeferredOldestDate);
  const k=next!=='-', d=known&&count>0;
  return {next, deferredCount:known?count:null,deferredOldest:d?oldest:'-',
    disposition:k?(d?'CURSOR_AND_DEFERRED':'CURSOR_PENDING'):
      d?'DEFERRED_ONLY':known?'NO_QUEUE_REPORTED':'QUEUE_UNVERIFIED',
    snapshotIntegrityVerified:false};
}
export function describeWorkerCheckpointEvidence(data,{now=new Date()}={}) {
  const last=data?.tradeSnapshotWorkerLastResult;
  const at=typeof last?.at==='string'?Date.parse(last.at):NaN;
  const delta=now.getTime()-at;
  const checkpointAge=!Number.isFinite(at)?'NOT_OBSERVED'
    :delta<0?'FUTURE_UNVERIFIED'
    :delta<=3*60*60*1000?'WITHIN_3H':'OLDER_THAN_3H';
  const rawStatus=last?.status;
  const checkpointStatus=rawStatus==null?'NOT_OBSERVED'
    :WORKER_CHECKPOINT_STATES.has(rawStatus)?rawStatus:'UNVERIFIED';
  const runtime=data?.tradeSnapshotWorkerRuntimeAssessment;
  const runtimeAssessment=runtime==null?'NOT_OBSERVED'
    :WORKER_RUNTIME_CLASSES.has(runtime)?runtime:'UNVERIFIED';
  const trigger=data?.tradeSnapshotWorkerTriggerAudit;
  const triggerVisibility=trigger==null?'NOT_OBSERVED'
    :trigger.scope!=='CURRENT_USER'?'UNVERIFIED'
    :trigger.clockReady===true?'ONE_VISIBLE_CLOCK_TRIGGER':'NOT_READY';
  return {level:'GAS_SAVED_CHECKPOINT_ONLY',
    processApiExecutionVerified:false,snapshotIntegrityVerified:false,
    checkpointStatus,checkpointAge,runtimeAssessment,triggerVisibility,
    lastPhase:SNAPSHOT_PUBLIC_WORKER_PHASES.has(last?.phase)?last.phase:'NOT_OBSERVED'};
}

// Project ONLY already-sanitized getAutomationStatus evidence; the existing
// workflow issues one authenticated READ_ONLY request and keeps its old gate.
// A GAS persisted checkpoint is not an Apps Script Executions trace.
const CLOSE_STATES=new Set(['COMPLETE','INCOMPLETE','ERROR','NEVER_RUN','UNKNOWN']);
const CLOSE_STAGES=new Set(['PRICE','FUND','FUND_PENDING','COMPLETE','ERROR','UNKNOWN']);
const FUND_ATTEMPT_STATES=new Set(['DONE','ERROR','UNKNOWN_LEGACY','TIMEOUT_SUSPECTED','IN_PROGRESS','UNKNOWN']);
const FUND_WORK_STAGES=new Set(['REQUEST','OWNER_CHECK','OWNER_READY','PRICE_VERIFY',
  'SCHEDULE','RESERVATION','LEASE','VALUATION','RECONCILE','DONE','FAILED',
  'fundUnitsRead','storedNavRead','priceHistoryRead','fundUnitsResolve',
  'storedNavResolve','externalNavFetch','navConfirm','valuationCalculate',
  'writeLockWait','navWrite','priceHistoryWrite','snapshotTargetCalculate','snapshotWrite']);
const FUND_FAILURE_CLASSES=new Set(['NONE','CONTINUATION','BUSY',
  'PRICE_WRITE_VERIFICATION','NAV_CONFLICT','PROPERTY_LIMIT',
  'SHEET_CAPACITY','TIMEOUT','BACKUP_FAILURE','SNAPSHOT_PROTECTED',
  'WRITE_VERIFICATION','INTERNAL_RUNTIME','NAV_PROCESSING','UNCLASSIFIED']);
export function describeFundCloseCheckpoint(data) {
  const close=data?.close, checkpoint=data?.fundResumeCheckpoint;
  return {
    level:'GAS_SAVED_CHECKPOINT_ONLY',processApiExecutionVerified:false,
    closeState:safeBucket(close?.state,CLOSE_STATES),
    closeStage:safeBucket(close?.stage,CLOSE_STAGES),
    closeRunDate:safeRunDate(close?.runDate),
    priceOk:typeof close?.priceOk==='boolean'?close.priceOk:null,
    fundOk:typeof close?.fundOk==='boolean'?close.fundOk:null,
    fundAttemptState:safeBucket(close?.fundState,FUND_ATTEMPT_STATES),
    fundFailureClass:safeBucket(close?.fundErrorCode,FUND_FAILURE_CLASSES),
    fundWorkStage:safeBucket(checkpoint?.lastWorkStage,FUND_WORK_STAGES),
    // No raw checkpoint ID, error, writer token or financial number is logged.
    fundResumeCheckpointPresent:!!checkpoint
  };
}

function isExpectedPublicationWait(data,{now,today,issues,slots}) {
  if(krxSessionStatus(today)!=='OPEN')return false;
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
    timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(now).map(p=>[p.type,p.value]));
  const minute=Number(parts.hour)*60+Number(parts.minute);
  if(!Number.isFinite(minute)||minute>=480)return false;
  const target=previousOpenKrxDate(today);
  if(!target||data.pendingCount!==1||data.pendingDates[0]!==target)return false;
  // The GAS producer marks exact KRX publication waiting as WARNING.
  // An ERROR/INCOMPLETE overall result can represent independent failures.
  if(data.overallStatus!=='WARNING')return false;
  // An ERROR automation can also represent a separate fund or ledger failure.
  // Only the sanitized, independently verified publication-wait state may
  // suppress the overnight incident exit status. Missing proof fails closed.
  const close=data.close;
  if(!close||close.state!=='ERROR'||close.stage!=='ERROR'||close.priceOk!==false
    ||close.runDate!==target||close.summaryPresent!==true||close.summaryRunDate!==target
    ||close.fundState!=='DONE'||close.fundOk!==true
    ||close.fundErrorPresent!==false||close.fundWarningPresent!==false
    // Production _krxClosePublicationState_ requires nonempty price-only
    // close.errors and validates EVERY entry against the exact T/T-1 dates.
    // A zero count is therefore incompatible with waiting=true.
    ||!Number.isSafeInteger(close.closeErrorCount)||close.closeErrorCount<1
    ||close.runStale===true||close.snapshotStale===true
    ||close.krxPublicationWaiting!==true||close.krxPublicationTradeDate!==target
    ||close.krxPublicationAvailableAfter!==today+'T08:00:00+09:00')return false;
  if(data.officialKrxPriceHistoryLastDate!==previousOpenKrxDate(target)
    ||data.snapshotLastDate<data.officialKrxPriceHistoryLastDate
    ||data.snapshotLastDate>target)return false;
  if(data.triggerReady!==true||data.tradeLedgerWriteUnverified===true
    ||data.tradeSnapshotDeferredCount!==0
    ||(data.tradeSnapshotWorkerTriggerAudit
       &&data.tradeSnapshotWorkerTriggerAudit.clockReady!==true)
    ||(data.pendingTradeSnapshotRebuildFrom&&data.pendingTradeSnapshotRebuildFrom!=='-'))return false;
  if(data.latestBackfill?.attempted!==true||data.latestBackfill?.ok!==false
    ||data.latestBackfill?.failureClass!=='KRX_PRICE_SOURCE_OR_COVERAGE'
    ||data.latestHistoricalBackfill?.attempted!==true
    ||data.latestHistoricalBackfill?.ok!==false
    ||data.latestHistoricalBackfill?.failureClass!=='KRX_PRICE_SOURCE_OR_COVERAGE')return false;
  if(!['NO_WORK','SUCCEEDED'].includes(slots['2310'])||slots['0030']!=='FAILED')return false;
  const expected=['AUTOMATION_NOT_NORMAL','HISTORICAL_0030_FAILED','PENDING_KRX_DATES'];
  return issues.length===expected.length&&issues.every(issue=>expected.includes(issue));
}
// KRX nightly recovery is separate from *unpublished/unverified fund NAV*.
// Allow a non-failing, explicitly qualified KRX-only verdict only when the
// persisted close, dates, owner checkpoint, trigger and both recovery slots
// are all independently consistent. Preserve raw GAS WARNING as evidence.
// Do NOT infer that the official fund NAV was published or imported.
function isolatedFundWarningAfterCompleteKrx(data,{now,issues,slots}) {
 if(data.overallStatus!=='WARNING'||issues.length!==1
   ||issues[0]!=='AUTOMATION_NOT_NORMAL'
   ||!['PARTIAL_FUND_VALUATION','NAV_PUBLICATION_OR_INPUT_PENDING']
     .includes(data.fundWarningClass)
   ||data.triggerReady!==true||data.pendingCount!==0
   ||data.tradeLedgerWriteUnverified!==false
   ||data.tradeSnapshotDeferredCount!==0
   ||data.pendingTradeSnapshotRebuildFrom!=='-'
   ||(data.latestBackfill?.attempted===true&&data.latestBackfill.ok===false)
   ||(data.latestHistoricalBackfill?.attempted===true
      &&data.latestHistoricalBackfill.ok===false)
   ||!['NO_WORK','SUCCEEDED'].includes(slots['2310'])
   ||!['NO_WORK','SUCCEEDED'].includes(slots['0030']))return false;
 const c=data.close, date=c?.runDate;
 if(!c||c.state!=='COMPLETE'||c.stage!=='COMPLETE'
   ||c.summaryPresent!==true||c.summaryRunDate!==date
   ||c.priceOk!==true||c.fundOk!==true
   ||c.fundState!=='DONE'||c.fundAttemptDate!==date
   ||c.fundErrorPresent!==false||c.fundErrorCode!=='NONE'
   ||c.fundWarningPresent!==true
   ||c.closeErrorPresent!==false||c.closeErrorCount!==0
   ||c.runStale!==false||c.snapshotStale!==false
   ||c.krxPublicationWaiting===true)return false;
 const today=kstDay(now), actualLastSession=previousOpenKrxDate(today);
 if(!actualLastSession||!['expectedRunDate','expectedSnapshotDate'].every(k=>c[k]===date)
   ||data.officialKrxPriceHistoryLastDate!==actualLastSession
   ||data.snapshotLastDate!==date||data.priceHistoryLastDate!==date)return false;
 if(date===actualLastSession)return true;
 // A Friday US session can complete the Saturday KST mixed-asset close.
 // Limit the exception to Sunday, with exact Friday KRX/US sessions and
 // Saturday stored/expected dates. No stale or unknown session waiver.
 const saturday=previousDay(today), friday=previousDay(saturday);
 return new Date(today+'T00:00:00Z').getUTCDay()===0
   &&date===saturday&&actualLastSession===friday
   &&krxSessionStatus(today)==='CLOSED'&&krxSessionStatus(saturday)==='CLOSED'
   &&usSessionStatus(friday)==='OPEN'
   &&data.tradeSnapshotWorkerLastResult?.status==='IDLE'
   &&data.tradeSnapshotWorkerTriggerAudit?.clockReady===true;
}
// Weekend/holiday recovery may leave a non-terminal KRX PRICE marker when
// no Korean regular session existed. A later US close can legitimately create
// an all-asset Snapshot dated Saturday. This is NOT evidence of a completed
// financial CLOSE: expose the original INCOMPLETE status, but avoid a red KRX
// recovery incident ONLY for this narrowly verified no-queue/no-error state.
// Never suppress a weekday incomplete close, a missing KRX session, an
// unresolved writer, a failed recovery slot, or unknown error provenance.
function isolatedNonTradingKrxCloseHold(data,{now,issues,slots}){
 const today=kstDay(now),prior=previousDay(today);
 if(krxSessionStatus(today)!=='CLOSED'
   ||krxSessionStatus(prior)!=='CLOSED')return false;
 const lastOpen=previousOpenKrxDate(prior),c=data.close;
 if(!lastOpen||!c||data.overallStatus!=='INCOMPLETE'
   ||issues.length!==1||issues[0]!=='AUTOMATION_NOT_NORMAL'
   ||data.triggerReady!==true||data.pendingCount!==0
   ||data.tradeLedgerWriteUnverified!==false
   ||data.pendingTradeSnapshotRebuildFrom!=='-'
   ||data.tradeSnapshotDeferredCount!==0
   ||data.tradeSnapshotWorkerLastResult?.status==='RUNNING'
   ||data.tradeSnapshotWorkerTriggerAudit?.clockReady===false
   ||data.officialKrxPriceHistoryLastDate!==lastOpen
   ||data.snapshotLastDate!==prior
   ||c.runDate!==prior||c.summaryPresent!==true
   ||c.summaryRunDate!==prior||c.state!=='INCOMPLETE'
   ||c.stage!=='PRICE'||c.priceOk!==false||c.fundOk!==true
   ||c.fundState!=='DONE'||c.fundAttemptDate!==prior
   ||c.fundErrorPresent!==false||c.fundErrorCode!=='NONE'
   ||c.closeErrorPresent!==false||c.closeErrorCount!==0
   ||c.runStale!==false||c.snapshotStale!==false
   ||c.krxPublicationWaiting===true
   ||!['NO_WORK','SUCCEEDED'].includes(slots['2310'])
   ||!['NO_WORK','SUCCEEDED'].includes(slots['0030'])
   ||(data.latestBackfill?.attempted===true&&data.latestBackfill.ok===false)
   ||(data.latestHistoricalBackfill?.attempted===true
      &&data.latestHistoricalBackfill.ok===false))return false;
 return true;
}
// A complete stored CLOSE + matching KRX/Snapshot dates can coexist with
// a non-normal GAS *overall* status. Diagnose that provenance separately,
// but NEVER downgrade ACTION_REQUIRED without an independently classified,
// explicitly allowlisted warning (see isolatedFundWarningAfterCompleteKrx).
function confirmedCloseButOtherAutomationNotNormal(data,{now,issues,slots}){
 const c=data.close,d=c?.runDate;
 if(issues.length!==1||issues[0]!=='AUTOMATION_NOT_NORMAL'
   ||!['WARNING','ERROR','INCOMPLETE'].includes(data.overallStatus)
   ||data.triggerReady!==true||data.pendingCount!==0
   ||data.tradeLedgerWriteUnverified!==false
   ||data.pendingTradeSnapshotRebuildFrom!=='-'
   ||data.tradeSnapshotDeferredCount!==0
   ||!['NO_WORK','SUCCEEDED'].includes(slots['2310'])
   ||!['NO_WORK','SUCCEEDED'].includes(slots['0030'])
   ||(data.latestBackfill?.attempted===true&&data.latestBackfill.ok===false)
   ||(data.latestHistoricalBackfill?.attempted===true
       &&data.latestHistoricalBackfill.ok===false)
   ||!c||c.state!=='COMPLETE'||c.stage!=='COMPLETE'
   ||c.summaryPresent!==true||c.summaryRunDate!==d
   ||c.priceOk!==true||c.fundOk!==true
   ||c.closeErrorPresent!==false||c.closeErrorCount!==0
   ||c.fundState!=='DONE'||c.fundAttemptDate!==d
   ||c.fundErrorPresent!==false||c.fundErrorCode!=='NONE'
   ||c.runStale!==false||c.snapshotStale!==false
   ||c.krxPublicationWaiting===true
   ||d!==previousOpenKrxDate(kstDay(now))
   ||!['expectedRunDate','expectedSnapshotDate'].every(k=>c[k]===d)
   ||!['officialKrxPriceHistoryLastDate','snapshotLastDate',
       'priceHistoryLastDate'].every(k=>data[k]===d))return false;
 return true;
}

export function assessKrxOvernightHealth(data,{now=new Date()}={}) {
  if (!data || data.mode !== 'READ_ONLY' || !Array.isArray(data.pendingDates)
      || !Number.isSafeInteger(data.pendingCount)
      || data.pendingCount !== data.pendingDates.length
      || typeof data.triggerReady !== 'boolean'
      || !['NORMAL','WARNING','ERROR','INCOMPLETE','NEVER_RUN'].includes(data.overallStatus)) {
    throw new Error('KRX_OVERNIGHT_BAD_DIAGNOSTIC');
  }
  // The pending queue is an all-asset Snapshot recovery queue, NOT a
  // KRX-open-only price backlog. A holiday entry can require a legitimate
  // foreign/fund Snapshot. Classify without clearing or treating it as READY.
  const pendingSessionCounts={open:0,closed:0,unknown:0};
  for (const date of data.pendingDates) {
    const session=krxSessionStatus(date);
    if (session==='OPEN') pendingSessionCounts.open++;
    else if (session==='CLOSED') pendingSessionCounts.closed++;
    else pendingSessionCounts.unknown++;
  }
  const issues=[];
  if (!data.triggerReady) issues.push('TRIGGERS_NOT_READY');
  if (data.pendingCount>0) issues.push('PENDING_KRX_DATES');
  if (pendingSessionCounts.unknown>0) issues.push('PENDING_KRX_SESSION_UNVERIFIED');
  if(data.tradeLedgerWriteUnverified===true)issues.push('TRADE_LEDGER_WRITE_UNVERIFIED');
  const ledgerPending=data.pendingTradeSnapshotRebuildFrom;
  if (ledgerPending!==undefined && ledgerPending!=='-' && ledgerPending!=='') {
    if(typeof ledgerPending!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(ledgerPending))
      throw new Error('KRX_OVERNIGHT_BAD_DIAGNOSTIC');
    issues.push('PENDING_TRADE_LEDGER_REBUILD');
  }
  if (data.overallStatus!=='NORMAL') issues.push('AUTOMATION_NOT_NORMAL');
  // At 02:30 KST the 23:10 run belongs to the prior calendar day,
  // while the 00:30 run must belong to the current KST date. Do not
  // promote a trigger's registration to proof of its execution.
  const version=String(data.gasVersion||'').split('.').map(Number);
  const checkpointRelease=version.length===2 && (
    version[0]>9 || version[0]===9&&version[1]>=236);
  const today=kstDay(now), prior=previousDay(today);
  const expectedSlots=[['2310',prior],['0030',today]];
  const slotStates={};
  const historicalSlotReasons={};
  const historicalSlotRunDates={};
  for(const [slot,date] of expectedSlots) {
    const record=data['historical'+slot];
    if(!checkpointRelease||!record){
      issues.push('HISTORICAL_'+slot+'_NOT_OBSERVED');
      slotStates[slot]='NOT_OBSERVED';
      historicalSlotReasons[slot]='NOT_OBSERVED';
      historicalSlotRunDates[slot]='-';
      continue;
    }
    historicalSlotReasons[slot]=safeBucket(record.reason,HISTORICAL_REASONS);
    historicalSlotRunDates[slot]=safeRunDate(record.runDate);
    const state=String(record.state||'');
    if(record.runDate!==date){
      issues.push('HISTORICAL_'+slot+'_STALE');
      slotStates[slot]='STALE';continue;
    }
    if(!['SUCCEEDED','NO_WORK','DEFERRED','FAILED','RUNNING'].includes(state))
      throw new Error('KRX_OVERNIGHT_BAD_DIAGNOSTIC');
    slotStates[slot]=state;
    if(state==='RUNNING')issues.push('HISTORICAL_'+slot+'_UNFINISHED');
    if(state==='FAILED')issues.push('HISTORICAL_'+slot+'_FAILED');
    if(state==='DEFERRED')issues.push('HISTORICAL_'+slot+'_DEFERRED');
  }
  // On Korean holidays US markets can advance the Snapshot after the
  // latest KRX session; that is healthy. Alert only when the persisted
  // Snapshot is strictly BEHIND an already-confirmed official KRX close.
  // Missing dates must never be silently carried forward.
  const official=data.officialKrxPriceHistoryLastDate;
  const snapshot=data.snapshotLastDate;
  if (official==='-' || snapshot==='-') issues.push('LAST_DATE_UNAVAILABLE');
  else if (snapshot < official) issues.push('KRX_SNAPSHOT_STALE');
  // Date alignment is an operational signal, NOT a proof of per-code
  // official source, Snapshot row contents, or CLOSE ownership.
  const snapshotDateAlignment=(official==='-'||snapshot==='-')?'UNVERIFIED'
    :snapshot<official?'SNAPSHOT_BEHIND_OFFICIAL'
    :snapshot===official?'DATES_MATCH':'SNAPSHOT_AHEAD_OF_KRX';
  const closeEvidence=describeFundCloseCheckpoint(data);
  // Retain ACTION_REQUIRED whenever the persisted CLOSE is incomplete.
  // Narrowly label the actual Nov12/13 case so users do not mistake the
  // red overnight workflow for another lost financial Snapshot.
  const completedButNonNormal=confirmedCloseButOtherAutomationNotNormal(data,{
    now,issues,slots:slotStates
  });
  const alertFocus=issues.length===1&&issues[0]==='AUTOMATION_NOT_NORMAL'
    &&closeEvidence.closeState==='INCOMPLETE'
    &&snapshotDateAlignment!=='SNAPSHOT_BEHIND_OFFICIAL'
    &&data.pendingCount===0
      ?'PERSISTED_CLOSE_FINALITY_UNVERIFIED'
    :completedButNonNormal?'CLOSE_SAVED_COMPLETE_UPSTREAM_STATUS_UNVERIFIED'
    :issues.length===0?'NONE':'MIXED_OR_UNVERIFIED';
  // The overnight 00:30 KRX producer cannot receive T-1 official bars
  // before the following KRX trading day's 08:00 publication. This is not
  // healthy/completed; keep the pending/failed evidence and never write data.
  const publicationWaiting=isExpectedPublicationWait(data,{now,today,issues,slots:slotStates});
  const isolatedFundWarning=isolatedFundWarningAfterCompleteKrx(data,{
    now,issues,slots:slotStates
  });
  const nonTradingCloseHold=isolatedNonTradingKrxCloseHold(data,{
    now,issues,slots:slotStates
  });
  return {
    mode:'READ_ONLY',
    status:publicationWaiting?'AWAITING_PROVIDER_PUBLICATION'
      :isolatedFundWarning?'KRX_COMPLETE_FUND_NAV_WARNING_UNVERIFIED'
      :nonTradingCloseHold?'KRX_NONTRADING_CLOSE_FINALITY_UNVERIFIED'
      :issues.length?'ACTION_REQUIRED':'HEALTHY',
    nonTradingCloseHold,
    publicationWaitTargetDate:publicationWaiting?data.pendingDates[0]:null,
    gasVersion:String(data.gasVersion||''),
    rawOverallStatus:data.overallStatus,
    fundWarningClass:['NONE','PARTIAL_FUND_VALUATION','NAV_PUBLICATION_OR_INPUT_PENDING',
      'SNAPSHOT_PROTECTED','UNCLASSIFIED'].includes(data.fundWarningClass)
      ?data.fundWarningClass:'UNVERIFIED',
    isolatedFundWarning,
    issues,
    closeSavedCompleteButOverallNonNormal:completedButNonNormal,
    snapshotDateAlignment,
    // Dates are sanitized; expose the exact alignment inputs for future audits.
    expectedCloseRunDate:safeRunDate(data.close?.expectedRunDate),
    expectedSnapshotDate:safeRunDate(data.close?.expectedSnapshotDate),
    priceHistoryLastDate:safeRunDate(data.priceHistoryLastDate),
    alertFocus:isolatedFundWarning
      ?'KRX_COMPLETE_FUND_NAV_WARNING_SEPARATE_REVIEW'
      :nonTradingCloseHold?'NO_KRX_SESSION_CLOSE_FINALITY_UNVERIFIED'
      :alertFocus,
    historicalSlotStates:slotStates,
    // Supplemental provenance of a checkpoint, not Apps Script Executions.
    historicalSlotReasons,
    historicalSlotRunDates,
    workerCheckpointEvidence:describeWorkerCheckpointEvidence(data,{now}),
    tradeSnapshotQueueEvidence:describeTradeSnapshotQueue(data),
    fundCloseCheckpointEvidence:closeEvidence,
    lastBackfillFailureClass:safeBucket(
      data.latestBackfill?.failureClass,BACKFILL_FAILURE_CLASSES),
    lastHistoricalFailureClass:safeBucket(
      data.latestHistoricalBackfill?.failureClass,BACKFILL_FAILURE_CLASSES),
    pendingCount:data.pendingCount,
    pendingDates:data.pendingDates,
    pendingSessionCounts,
    pendingTradeSnapshotRebuildFrom:ledgerPending||'-',
    tradeLedgerWriteUnverified:data.tradeLedgerWriteUnverified===true,
    officialKrxPriceHistoryLastDate:official,
    snapshotLastDate:snapshot,
    lastBackfillAttempted:data.latestBackfill?.attempted??null,
    lastBackfillOk:data.latestBackfill?.ok??null,
    lastHistoricalAttempted:data.latestHistoricalBackfill?.attempted??null,
    lastHistoricalOk:data.latestHistoricalBackfill?.ok??null
  };
}

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('KRX_OVERNIGHT_INVALID_ARGS');
    const payload=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
    const result=assessKrxOvernightHealth(payload);
    console.log(JSON.stringify(result));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const lines=[
        '### KRX 백필 후 자동 진단 (읽기 전용)',
        '',
        '| 항목 | 결과 |',
        '|---|---|',
        '| 운영 판정 | '+result.status+' |',
        '| 공식 게시 대기 대상일 | '+(result.publicationWaitTargetDate||'-')+' |',
        '| GAS 버전 | '+result.gasVersion.replace(/[^0-9.]/g,'')+' |',
        '| GAS 원본 전체 상태 | '+result.rawOverallStatus+' |',
        '| 펀드 경고 (민감정보 제외) | '+result.fundWarningClass+' |',
        '| KRX 점검과 펀드 경고 분리 | '+result.isolatedFundWarning+' |',
        '| KRX 휴장·미완료 CLOSE 별도 표시 (정상 완료 증명 아님) | '
          +result.nonTradingCloseHold+' |',
        '| 잔여 큐 | '+result.pendingCount+'건 |',
        '| KRX 개장일 대기 | '+result.pendingSessionCounts.open+'건 |',
        '| KRX 휴장일 대기 (전체 Snapshot 검증 필요) | '+result.pendingSessionCounts.closed+'건 |',
        '| 거래일 확인 불가 대기 | '+result.pendingSessionCounts.unknown+'건 |',
        '| 공식 KRX 마지막 날 | '+result.officialKrxPriceHistoryLastDate+' |',
        '| Snapshot 마지막 날 | '+result.snapshotLastDate+' |',
        '| 종가/Snapshot 날짜 정렬 (내용 증명 아님) | '+result.snapshotDateAlignment+' |',
        '| 주된 점검 상태 (원인 확정 아님) | '+result.alertFocus+' |',
        '| 저장 CLOSE COMPLETE vs GAS overall 비정상 분리 | '+result.closeSavedCompleteButOverallNonNormal+' |',
        '| 점검 코드 | '+(result.issues.join(', ')||'없음')+' |',
        '| 23:10 결과 | '+result.historicalSlotStates['2310']+' |',
        '| 23:10 기록일·사유 | '+result.historicalSlotRunDates['2310']+
          ' / '+result.historicalSlotReasons['2310']+' |',
        '| 00:30 결과 | '+result.historicalSlotStates['0030']+' |',
        '| 00:30 기록일·사유 | '+result.historicalSlotRunDates['0030']+
          ' / '+result.historicalSlotReasons['0030']+' |',
        '| Worker GAS 저장 체크포인트 | '+result.workerCheckpointEvidence.checkpointStatus+' |',
        '| Worker 체크포인트 최신성 | '+result.workerCheckpointEvidence.checkpointAge+' |',
        '| Worker RUNNING 평가 | '+result.workerCheckpointEvidence.runtimeAssessment+' |',
        '| Worker 마지막 기록 단계 | '+result.workerCheckpointEvidence.lastPhase+' |',
        '| 스냅샷 대기 위치 / 보류 건수 | '+result.tradeSnapshotQueueEvidence.next+' / '+(result.tradeSnapshotQueueEvidence.deferredCount??'미확인')+' |',
        '| Worker 트리거 현재 사용자 관측 | '+result.workerCheckpointEvidence.triggerVisibility+' |',
        '| Worker 실제 프로세스 실행 증명 | 미확인 (별도 script.processes 권한 필요) |',
        '| 마감 상태·단계 (GAS 저장값) | '+result.fundCloseCheckpointEvidence.closeState+
          ' / '+result.fundCloseCheckpointEvidence.closeStage+' |',
        '| 마감 PRICE / FUND (GAS 저장값) | '+result.fundCloseCheckpointEvidence.priceOk+
          ' / '+result.fundCloseCheckpointEvidence.fundOk+' |',
        '| 펀드 시도 상태 | '+result.fundCloseCheckpointEvidence.fundAttemptState+' |',
        '| 펀드 장애 유형 | '+result.fundCloseCheckpointEvidence.fundFailureClass+' |',
        '| 펀드 마지막 단계 | '+result.fundCloseCheckpointEvidence.fundWorkStage+' |',
        '| 펀드 GAS 프로세스 실행 증명 | 미확인 (별도 Apps Script 실행 이력 필요) |',
        '| KRX 백필 장애 분류 | '+result.lastBackfillFailureClass+' |',
        '| 과거 재처리 장애 분류 | '+result.lastHistoricalFailureClass+' |',
        '',
        '기록일·사유는 비식별 저장 체크포인트 기준이며 실제 GAS 실행 로그나 원인 확정이 아닙니다.',
        'Worker 저장 체크포인트는 독립 GAS 프로세스 조회·가격이력/스냅샷 저장 검증을 대체하지 않습니다.',
        '가격이력·Snapshot·ScriptProperties를 변경하지 않는 점검입니다.'
      ];
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
    }
    if(result.status==='ACTION_REQUIRED')process.exitCode=1;
  } catch(error) {
    const code=String(error?.message||'');
    console.error(/^KRX_OVERNIGHT_[A-Z_]+$/.test(code)?code:'KRX_OVERNIGHT_DIAGNOSTIC_FAILED');
    process.exitCode=1;
  }
}
