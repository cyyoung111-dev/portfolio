// Postflight for the existing protected KB/Hanwha collector. READ ONLY.
// Distinguishes official publication, exact persisted NAV/derived rows, and
// the independent GAS closeRun state. Never logs NAV amounts, units, holdings,
// private response bodies, access tokens or raw exception text.
import {pathToFileURL} from 'node:url';
import {runBackfillStatus} from './diagnose-backfill-status.mjs';
import {runPublicSourceOnly} from './collect-kb-fund-nav.mjs';
import {runPublicHanwhaSource,HANWHA_NAV_SOURCES} from './collect-hanwha-public-nav.mjs';
import {summarizeFundRows} from './diagnose-fund-valuation-readonly.mjs';
import {validateWebAppUrl} from './diagnose-krx-operational.mjs';
import {describeFundCloseCheckpoint} from './assess-krx-overnight-health.mjs';
import {hasFundNavPublicationGrace} from './nav-publication-grace.mjs';
import {krxSessionStatus} from './krx-session-calendar.mjs';

const DAY=/^\d{4}-\d{2}-\d{2}$/;
const isDay=d=>typeof d==='string'&&DAY.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
// GAS CLOSE can be dated on a weekend or a confirmed KRX holiday.
// Require the most recent open-day reference unless the exact fund source
// independently published a newer NAV. Never infer a holiday from no rows.
export function expectedKbOfficialReferenceDate(closeDate,rows=[]) {
 if(!isDay(closeDate)||!Array.isArray(rows))return null;
 if(krxSessionStatus(closeDate)!=='CLOSED'||rows.some(x=>x?.date===closeDate))return closeDate;
 for(let offset=1;offset<=14;offset++){
   const day=shift(closeDate,-offset),session=krxSessionStatus(day);
   if(session==='UNKNOWN')return closeDate;
   if(session==='OPEN')return rows.filter(x=>isDay(x?.date)&&x.date>=day&&x.date<=closeDate)
     .map(x=>x.date).sort().at(-1)||day;
 }
 return closeDate;
}
const kstToday=now=>new Intl.DateTimeFormat('en-CA',{
 timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'
}).format(now);

// The automated collector only admits completed calendar days. Its postflight
// must check the same horizon even if the separate GAS CLOSE advances today.
// The general daily-ops reader retains its current-close reference semantics.
function navAuditTarget(closeDate,today,completedDaysOnly){
 return completedDaysOnly&&closeDate===today?shift(today,-1):closeDate;
}
export function assessKbNavPostflight({close,officialRows,fundRow,today,officialNavMatched,
 completedDaysOnly=false}) {
 if(!isDay(today)||!close||!isDay(close.runDate)||close.runDate>today
   ||!['COMPLETE','INCOMPLETE','ERROR','NEVER_RUN'].includes(close.state)
   ||typeof close.priceOk!=='boolean'||typeof close.fundOk!=='boolean'
   ||!Array.isArray(officialRows)||officialRows.length>35
   ||officialRows.some(x=>!x||!isDay(x.date)||x.date>=today
     ||!Number.isFinite(x.nav)||x.nav<=0)
   ||new Set(officialRows.map(x=>x.date)).size!==officialRows.length)
   throw Error('KB_POSTFLIGHT_SCHEMA_UNVERIFIED');
 const date=close.runDate,navTargetDate=navAuditTarget(date,today,completedDaysOnly);
 const referenceDate=expectedKbOfficialReferenceDate(navTargetDate,officialRows);
 const latestPublishedDate=officialRows.map(x=>x.date).sort().at(-1)||'-';
 const officiallyPublished=officialRows.some(x=>x.date===referenceDate);
 // Do not substitute a Saturday carried valuation for Friday's confirmed NAV.
 const storedNavConfirmed=fundRow?.date===referenceDate&&fundRow?.navState==='EXISTING_CONFIRMED';
 const derivedConfirmed=fundRow?.date===referenceDate
   &&fundRow?.valuationRequired===true&&fundRow?.unitsApplied===true
   &&fundRow?.reconciled===true
   &&fundRow?.evaluationState==='EXISTING_VALID'
   &&fundRow?.snapshotState==='EXISTING_VALID';
 // GAS's expectedRunDate is a MINIMUM acceptable session, not exact:
 // before 21:00 KST it can still point to yesterday even after today's
 // 19:00 close has legitimately completed. Reject an older stored run while
 // permitting a newer, verified one; the independent stale flags must agree.
 const closeDateVerified=close.runStale===false&&close.snapshotStale===false
   &&isDay(close.expectedRunDate)&&close.expectedRunDate<=date
   &&isDay(close.expectedSnapshotDate)&&close.expectedSnapshotDate<=date;
 const closeComplete=closeDateVerified&&close.state==='COMPLETE'
   &&close.priceOk===true&&close.fundOk===true;
 let verdict,pass;
 if(!closeDateVerified) {
   verdict='CLOSE_DATE_STALE_OR_UNVERIFIED';pass=false;
 } else if(!officiallyPublished) {
   // No NAV can be imported before official publication, but an unrelated
   // incomplete GAS close must still fail the job rather than appear green.
   verdict=closeComplete?'OFFICIAL_NAV_NOT_YET_PUBLISHED'
     :'OFFICIAL_NAV_NOT_YET_PUBLISHED_CLOSE_INCOMPLETE';
   pass=closeComplete;
 } else if(!fundRow||!storedNavConfirmed) {
   verdict='OFFICIAL_NAV_NOT_IMPORTED';pass=false;
 } else if(officialNavMatched!==true) {
   // A self-consistent NAV/price/snapshot set is NOT proof of the exact
   // externally published class NAV. Confirm the value via GAS preview only.
   verdict='OFFICIAL_NAV_VALUE_MISMATCH_OR_UNVERIFIED';pass=false;
 } else if(!derivedConfirmed) {
   verdict='PUBLISHED_NAV_DERIVED_UNVERIFIED';pass=false;
 } else if(!closeComplete) {
   verdict='NAV_VERIFIED_CLOSE_INCOMPLETE';pass=false;
 } else if(date!==navTargetDate) {
   // Two different dates can have good evidence without proving the
   // current close day's final official NAV. Keep combined proof false.
   verdict='PRIOR_NAV_VERIFIED_CURRENT_CLOSE_COMPLETE';pass=false;
 } else {
   verdict='NAV_AND_CLOSE_VERIFIED';pass=true;
 }
 // The NAV collection job must not fail merely because its independent
 // GAS CLOSE is incomplete. Preserve 'pass' as the stricter full
 // NAV-and-CLOSE finality verdict for reporting; this separate result
 // verifies only the published source vs exact persisted NAV and valuation.
 // It never modifies CLOSE, retries a writer, or invents a publication.
 const navVerified=officiallyPublished&&latestPublishedDate===referenceDate
   &&storedNavConfirmed&&officialNavMatched===true&&derivedConfirmed;
 const navAwaitingPublication=!officiallyPublished&&hasFundNavPublicationGrace({
   date:referenceDate,today,latestPublishedDate
 });
 // A once-valid NAV from an abandoned CLOSE date cannot be reported
 // healthy indefinitely merely because the public provider is also stale.
 // Allow a week for long market holidays; older gaps need investigation.
 const referenceAgeDays=(Date.parse(today+'T00:00:00Z')
   -Date.parse(referenceDate+'T00:00:00Z'))/86400000;
 const referenceRecent=referenceAgeDays>=0&&referenceAgeDays<=7;
 const navWorkflowStatus=!referenceRecent?'NAV_REFERENCE_STALE'
   :navVerified?'NAV_DATA_VERIFIED'
   :navAwaitingPublication?'OFFICIAL_NAV_AWAITING_PUBLICATION'
   :'NAV_INTEGRITY_UNVERIFIED';
 const navWorkflowPass=referenceRecent&&(navVerified||navAwaitingPublication);
 return {kind:'KB_NAV_CLOSE_POSTFLIGHT_READ_ONLY',asOfKst:today,
   closeDate:date,navTargetDate,
   navScope:completedDaysOnly?'COMPLETED_DAYS_ONLY':'CLOSE_SESSION',
   officialReferenceDate:referenceDate,latestPublishedDate,officiallyPublished,
   storedNavConfirmed,derivedConfirmed,officialNavMatched:officialNavMatched===true,
   closeState:close.state,
   expectedRunDate:close.expectedRunDate||'-',
   expectedSnapshotDate:close.expectedSnapshotDate||'-',
   runStale:close.runStale,snapshotStale:close.snapshotStale,
   closeDateVerified,priceOk:close.priceOk,fundOk:close.fundOk,closeComplete,
   verdict,pass,navWorkflowStatus,navWorkflowPass,
   financialWrites:0,gasDeployments:0,telegramSends:0};
}

export async function readKbValuation({url,token,from,to,fetchImpl=fetch,code='F00002'}) {
 if(!['F00001','F00002'].includes(code))throw Error('KB_POSTFLIGHT_CONFIG');
 const endpoint=validateWebAppUrl(url);
 if(typeof token!=='string'||!token.trim()||!isDay(from)||!isDay(to)||from>to)
   throw Error('KB_POSTFLIGHT_CONFIG');
 let response;
 try{
   response=await fetchImpl(endpoint,{method:'POST',redirect:'follow',
     headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
     body:new URLSearchParams({action:'getFundValuationStatus',from,to,
       code,accessToken:token}),signal:AbortSignal.timeout(90000)});
 }catch{throw Error('KB_POSTFLIGHT_GAS_NETWORK_UNVERIFIED');}
 if(!response?.ok)throw Error('KB_POSTFLIGHT_GAS_HTTP_UNVERIFIED');
 try{return await response.json();}
 catch{throw Error('KB_POSTFLIGHT_GAS_JSON_UNVERIFIED');}
}


// The audited source can be published after the private collector finishes.
// A stored NAV + matching derived amount is only internally consistent; this
// exact-value GAS preview independently compares it with the public class NAV.
// Preview is read-only. No NAV values/response bodies are written to logs.
export function verifyKbOfficialNavPreview(date,nav,payload,code='F00002') {
 return ['F00001','F00002'].includes(code)&&isDay(date)&&Number.isFinite(nav)&&nav>0
   &&payload?.status==='ok'&&payload.code===code
   &&['candidates','updates','warnings','errors','duplicates','zeroUnits']
     .every(key=>Array.isArray(payload[key])&&payload[key].length===0)
   &&Array.isArray(payload.identical)&&payload.identical.length===1
   &&payload.identical[0]?.date===date
   &&Number(payload.identical[0].existingNav)===nav
   &&Number(payload.identical[0].uploadedNav)===nav;
}
// A value mismatch is different from a missing source or an unavailable
// preview. This does NOT establish that the old value is automation-owned
// and never authorizes a write, even when the review sees a changed NAV.
export function assessOfficialNavMatch(date,nav,payload,code='F00002') {
 if(verifyKbOfficialNavPreview(date,nav,payload,code))return 'EXACT_MATCH';
 if(!['F00001','F00002'].includes(code)||!isDay(date)||!Number.isFinite(nav)||nav<=0||
   payload?.status!=='ok'||payload.code!==code||
   !['candidates','identical','errors','duplicates','zeroUnits']
     .every(key=>Array.isArray(payload[key])&&payload[key].length===0)||
   !Array.isArray(payload.updates)||payload.updates.length!==1||
   !Array.isArray(payload.warnings))return 'UNVERIFIED';
 const {date:actual,existingNav,uploadedNav}=payload.updates[0]??{};
 if(actual!==date||uploadedNav!==nav||!Number.isFinite(existingNav)||existingNav<=0||
   existingNav===nav)return 'UNVERIFIED';
 const changes=payload.warnings.filter(w=>w?.reason==='기존 NAV와 다른 값');
 return changes.length===1&&changes[0].date===date&&changes[0].previousNav===existingNav&&
   changes[0].nav===nav?'PUBLISHED_STORED_VALUE_CONFLICT':'UNVERIFIED';
}

export async function readKbExactNavPreview({url,token,date,nav,fetchImpl=fetch,
 retryDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),code='F00002',sourceUsed}={}) {
 const endpoint=validateWebAppUrl(url);
 if(typeof token!=='string'||!token.trim()||!isDay(date)
   ||!Number.isFinite(nav)||nav<=0)throw Error('KB_POSTFLIGHT_PREVIEW_CONFIG');
 if(!['F00001','F00002'].includes(code))throw Error('KB_POSTFLIGHT_PREVIEW_CONFIG');
 if(code==='F00001'&&!Object.hasOwn(HANWHA_NAV_SOURCES,sourceUsed))
   throw Error('HANWHA_POSTFLIGHT_SOURCE_UNVERIFIED');
 const input=code==='F00002'
   ?{code,provider:'KB_VALUE_ST',classCode:'AQ018',
     appendOnly:true,ackWarnings:true,
     sourceText:'KR5223AQ0185 AQ018 S-T OFFICIAL_READ_ONLY',rows:[{date,nav}]}
   :{code,provider:'HANWHA_2045_CRPE',classCode:'C-RPe',
     appendOnly:true,ackWarnings:false,
     sourceText:HANWHA_NAV_SOURCES[sourceUsed].sourceText+' OFFICIAL_READ_ONLY',
     rows:[{date,nav}]};
 // Retrying an exact, READ-ONLY preview once is safe after a transient
 // transport, rate-limit, or 200/HTML response. Never retry an unauthorized
 // request or a valid but mismatched NAV payload; never invoke a writer.
 for(let attempt=0;attempt<2;attempt++){
   let response;
   try{
     response=await fetchImpl(endpoint,{method:'POST',redirect:'follow',
       headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
       body:new URLSearchParams({action:'previewFundNavImport',
         data:JSON.stringify(input),accessToken:token}),
       signal:AbortSignal.timeout(90000)});
   }catch{
     if(attempt===0){await retryDelay(1500);continue;}
     throw Error('KB_POSTFLIGHT_PREVIEW_NETWORK_UNVERIFIED');
   }
   if(!response?.ok){
     if(attempt===0&&[429,502,503,504].includes(Number(response?.status))){
       await retryDelay(1500);continue;
     }
     throw Error('KB_POSTFLIGHT_PREVIEW_HTTP_UNVERIFIED');
   }
   try{return await response.json();}
   catch{
     if(attempt===0){await retryDelay(1500);continue;}
     throw Error('KB_POSTFLIGHT_PREVIEW_JSON_UNVERIFIED');
   }
 }
 throw Error('KB_POSTFLIGHT_PREVIEW_UNVERIFIED');
}

export async function auditKbNavPostflight({url,token,now=new Date(),
 statusReader=runBackfillStatus,sourceReader=runPublicSourceOnly,
 valuationReader=readKbValuation,previewReader=readKbExactNavPreview,
 fetchImpl=fetch,completedDaysOnly=false,fundCode='F00002'}={}) {
 if(!['F00001','F00002'].includes(fundCode))throw Error('KB_POSTFLIGHT_CONFIG');
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))
   throw Error('KB_POSTFLIGHT_CLOCK');
 const today=kstToday(now),from=shift(today,-6);
 const status=await statusReader({url,token,fetchImpl});
 const close=status?.close;
 if(!close||!isDay(close.runDate)||close.runDate<from||close.runDate>today)
   throw Error('KB_POSTFLIGHT_CLOSE_DATE_UNVERIFIED');
 const source=await sourceReader({now,fetchImpl});
 if(source?.writerInvoked!==false||!Array.isArray(source.rows))
   throw Error('KB_POSTFLIGHT_SOURCE_UNVERIFIED');
 if(fundCode==='F00001'&&(source.code!=='F00001'
   ||source.provider!=='HANWHA_2045_CRPE'||source.classCode!=='C-RPe'
   ||!Object.hasOwn(HANWHA_NAV_SOURCES,source.sourceUsed)
   ||source.lookupCode!==HANWHA_NAV_SOURCES[source.sourceUsed].lookupCode))
   throw Error('HANWHA_POSTFLIGHT_SOURCE_UNVERIFIED');
 const target=navAuditTarget(close.runDate,today,completedDaysOnly);
 const valuationTo=completedDaysOnly?target:today;
 const valuationFrom=shift(valuationTo,-6);
 const proof=await valuationReader({url,token,from:valuationFrom,to:valuationTo,fetchImpl,code:fundCode});
 // Reuse the existing date-scoped, read-only GAS response validator.
 const rangeEvidence=summarizeFundRows(proof,fundCode,valuationFrom,valuationTo);
 const referenceDate=expectedKbOfficialReferenceDate(target,source.rows);
 if(!isDay(referenceDate))throw Error('KB_POSTFLIGHT_REFERENCE_DATE_UNVERIFIED');
 const matching=proof.fundResults[fundCode].dates.filter(x=>x.date===referenceDate);
 if(matching.length>1)throw Error('KB_POSTFLIGHT_DUPLICATE_DATE');
 const official=source.rows.find(x=>x.date===referenceDate);
 const officialValueStatus=official?assessOfficialNavMatch(referenceDate,
   official.nav,await previewReader({url,token,date:referenceDate,
     nav:official.nav,fetchImpl,code:fundCode,sourceUsed:source.sourceUsed}),fundCode)
   :'NOT_PUBLISHED';
 const officialNavMatched=officialValueStatus==='EXACT_MATCH';
 // Expose only allow-listed GAS checkpoint enums. This is persisted runtime
 // evidence, not independent Apps Script Executions / successful close proof.
 const assessment=assessKbNavPostflight({close,officialRows:source.rows,
   fundRow:matching[0]||null,today,officialNavMatched,completedDaysOnly});
 // The same bounded read already covers prior days. Do not let a valid
 // latest NAV (or a publication wait) conceal a known older published gap.
 // Only active, required rows with explicit evidence are considered; absence
 // of a row or a non-publication carry is not assumed to be a missing NAV.
 const publishedDates=new Set(source.rows.map(row=>row.date));
 const priorPublishedPendingDates=proof.fundResults[fundCode].dates.filter(row=>
   row.date<referenceDate&&row.valuationRequired===true&&
   publishedDates.has(row.date)&&(
     row.navState!=='EXISTING_CONFIRMED'||!row.unitsApplied||!row.reconciled||
     row.evaluationState!=='EXISTING_VALID'||row.snapshotState!=='EXISTING_VALID'
   )).map(row=>row.date).sort();
 const priorGap=priorPublishedPendingDates.length>0;
 return {...assessment,officialValueStatus,
   ...(officialValueStatus==='PUBLISHED_STORED_VALUE_CONFLICT'?{
     verdict:'OFFICIAL_NAV_STORED_VALUE_CONFLICT',pass:false,
     navWorkflowStatus:'NAV_VALUE_CONFLICT',navWorkflowPass:false
   }:{}),
   ...(priorGap&&assessment.navWorkflowPass?{
     verdict:'PRIOR_PUBLISHED_NAV_OR_DERIVED_UNVERIFIED',pass:false,
     navWorkflowStatus:'NAV_INTEGRITY_UNVERIFIED',navWorkflowPass:false
   }:{}),
   rangeEvidence:{...rangeEvidence,priorPublishedPendingDates},
   ...(fundCode==='F00001'?{kind:'HANWHA_NAV_CLOSE_POSTFLIGHT_READ_ONLY',code:fundCode,sourceUsed:source.sourceUsed}:{}),
   fundCloseCheckpointEvidence:describeFundCloseCheckpoint(status)};
}

// Only known, transport-safe source error codes may be recorded in
// read-only postflight evidence. Unknown/private exception strings remain
// fully redacted. No source fallback or writer authorization is implied.
const KB_PUBLIC_FAILURES=new Set([
 'NAV_SOURCE_NETWORK_UNVERIFIED','NAV_SOURCE_JSON_UNVERIFIED',
 'NAV_SOURCE_EMPTY','NAV_SOURCE_SCHEMA','NAV_SOURCE_DATE',
 'NAV_SOURCE_CONFLICT','NAV_SOURCE_NO_RANGE_ROWS',
 'NAV_SOURCE_NO_PRIOR_DAY_ROWS'
]);
const HANWHA_PUBLIC_FAILURES=new Set([
 'HANWHA_SOURCE_HTTP_UNVERIFIED','HANWHA_SOURCE_JSON_UNVERIFIED',
 'HANWHA_SOURCE_NETWORK_UNVERIFIED','HANWHA_SOURCE_TIMEOUT_UNVERIFIED',
 'HANWHA_SOURCE_EMPTY','HANWHA_SOURCE_SCHEMA','HANWHA_SOURCE_DATE',
 'HANWHA_SOURCE_CONFLICT','HANWHA_SOURCE_NO_RANGE_ROWS',
 'HANWHA_SOURCE_NO_PRIOR_DAY_ROWS','HANWHA_SECONDARY_DATE_UNVERIFIED',
 'HANWHA_FUNETF_NETWORK_UNVERIFIED','HANWHA_FUNETF_HTTP_UNVERIFIED',
 'HANWHA_FUNETF_JSON_UNVERIFIED','HANWHA_FUNETF_SCHEMA_OR_RANGE_UNVERIFIED',
 'HANWHA_FUNETF_PRIOR_PUBLICATION_MISSING','HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED',
 'HANWHA_WOORI_NAV_CONFLICT','HANWHA_WOORI_NAV_OVERLAP_UNVERIFIED'
]);
export function safeNavPostflightFailureReason(code,error){
 const reason=typeof error?.message==='string'?error.message:'';
 if(/^(?:KB_POSTFLIGHT|HANWHA_POSTFLIGHT|FUND_AUDIT)_[A-Z_]+$/.test(reason))
   return reason;
 if(code==='F00002'&&(KB_PUBLIC_FAILURES.has(reason)
   ||/^NAV_SOURCE_HTTP_(?:4[0-9]{2}|5[0-9]{2}|UNKNOWN)$/.test(reason)))
   return reason;
 if(code==='F00001'&&HANWHA_PUBLIC_FAILURES.has(reason))return reason;
 return 'FUND_NAV_POSTFLIGHT_UNVERIFIED';
}

// Both funds share the same close status read. Each source and amount is
// independently checked; a failure in one fund does not mask the other.
export async function auditHanwhaNavPostflight({sourceReader=runPublicHanwhaSource,...options}={}) {
 return auditKbNavPostflight({...options,sourceReader,fundCode:'F00001'});
}
export async function auditBothNavPostflight({statusReader=runBackfillStatus,
 kbReader=auditKbNavPostflight,hanwhaReader=auditHanwhaNavPostflight,emit=()=>{},
 ...options}={}) {
 let sharedStatus;
 const readStatus=args=>sharedStatus??=(Promise.resolve().then(()=>statusReader(args)));
 let complete=true;
 for(const [code,reader] of [['F00002',kbReader],['F00001',hanwhaReader]]){
   try{
     const result=await reader({...options,completedDaysOnly:true,statusReader:readStatus});
     emit(code,result);
     if(!result.navWorkflowPass)complete=false;
   }catch(error){
     emit(code,{kind:'FUND_NAV_POSTFLIGHT_UNVERIFIED',code,navWorkflowPass:false,
       reason:safeNavPostflightFailureReason(code,error),financialWrites:0});
     complete=false;
   }
 }
 return complete;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
 try{
   const {appendFileSync}=await import('node:fs');
   const emit=(code,result)=>{
     console.log(JSON.stringify(result));
     if(process.env.GITHUB_STEP_SUMMARY)
       appendFileSync(process.env.GITHUB_STEP_SUMMARY,
         (code==='F00001'?'Hanwha':'KB')+' NAV postflight: **'
         +(result.verdict||result.reason||'UNVERIFIED')+'**'
         +' · NAV 기준일='+(result.officialReferenceDate||'-')
         +' · NAV-only='+(result.navWorkflowStatus||'UNVERIFIED')
         +' · 마감 기준일='+(result.closeDate||'-')
         +' · published='+String(result.officiallyPublished??'-')
         +' · NAV='+String(result.storedNavConfirmed??'-')
         +' · exactOfficialNAV='+String(result.officialNavMatched??'-')
         +' · derived='+String(result.derivedConfirmed??'-')
         +' · close='+(result.closeState||'-')
         +' · stage='+(result.fundCloseCheckpointEvidence?.closeStage||'-')
         +' · fundAttempt='+(result.fundCloseCheckpointEvidence?.fundAttemptState||'-')
         +' · fundFailure='+(result.fundCloseCheckpointEvidence?.fundFailureClass||'-')
         +' · lastFundWork='+(result.fundCloseCheckpointEvidence?.fundWorkStage||'-')+'\n');
     // CLOSE finality is reported separately from the NAV-only verdict.
     if(!result.navWorkflowPass)process.exitCode=1;
   };
   const options={url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN,
     now:new Date(),completedDaysOnly:true};
   if(process.argv.includes('--both')){
     if(!await auditBothNavPostflight({...options,emit}))process.exitCode=1;
   }else emit('F00002',await auditKbNavPostflight(options));
 }catch(error){
   const code=String(error?.message||'');
   console.error(/^KB_POSTFLIGHT_[A-Z_]+$/.test(code)
     ?code:'KB_POSTFLIGHT_UNVERIFIED');
   process.exitCode=1;
 }
}
