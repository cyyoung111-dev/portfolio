import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composeSnapshot283OwnerConsoleReview} from './snapshot-283-owner-console-review.mjs';
const {candidate:base}=prepareCloseQueueRelease();
const review=composeSnapshot283OwnerConsoleReview(base);
assert.equal(review.liveAuthorized,false);
assert.equal(review.operationCanEditFinance,false);
assert.equal(review.source.startsWith(base+'\n'),true);
assert.throws(()=>composeSnapshot283OwnerConsoleReview(base+'\n'),/OPERATING_SOURCE_MISMATCH/);
const configKey='snapshot283_fixture_console_config',boundKey='snapshot283_fixture_console_bound',
 journalKey='snapshot283_fixture_repair_journal',gateKey='issue507_writer_gate_v1';
const start=2e12,operator='snapshot-operator@example.invalid';
const config={scopeDigest:'a'.repeat(64),sourceDigest:'b'.repeat(64),backupDigest:'c'.repeat(64),
 expiresAt:start+650000,targetRows:283,backupVerified:true,
 accessProof:Object.entries({SHEET_ACL:'NON_OPERATOR_EDITORS_EXCLUDED',SAME_OWNER_OAUTH:'DIRECT_WRITES_EXCLUDED',
  OTHER_SCRIPT_PROJECTS:'DIRECT_WRITES_EXCLUDED',PROJECT_AUTOMATIONS:'BOUND_TO_GATE',
  MANUAL_OWNER_SESSIONS:'DIRECT_WRITES_EXCLUDED'}).map(([kind,status],i)=>({kind,status,
    workbookId:'!SNAPSHOT_283_EDITOR_FIXTURE!',sourceDigest:'b'.repeat(64),observedAt:start,
    validThrough:start+650000,receipt:`fixture:access-${i}`}))};
function changeProof(i,delta){return config.accessProof.map((r,j)=>i===j?{...r,...delta}:r);}
function setup({target='!SNAPSHOT_283_EDITOR_FIXTURE!',active=operator,effective=operator, patch={}, busy=false}={}){
 let locked=false,now=start,seq=0;
 const p=new Map();const props={getProperty:k=>p.get(k)??null,getProperties:()=>Object.fromEntries(p),
  setProperty:(k,v)=>p.set(k,v),deleteProperty:k=>p.delete(k)};
 const lock={tryLock(){if(locked||busy)return false;locked=true;return true;},hasLock:()=>locked,
   waitLock(){assert.equal(locked,false);locked=true;},releaseLock(){locked=false;}};
 const c=vm.createContext({Date:class extends Date{static now(){return now;}},
  SpreadsheetApp:{getActiveSpreadsheet:()=>({getId:()=>target})},
  Session:{getActiveUser:()=>({getEmail:()=>active}),getEffectiveUser:()=>({getEmail:()=>effective})},
  PropertiesService:{getScriptProperties:()=>props},LockService:{getScriptLock:()=>lock},
  Utilities:{getUuid:()=>`fixture-${++seq}`},Logger:{log(){}}});
 new vm.Script(review.source).runInContext(c);
 const releaseId=vm.runInContext('ISSUE507_GATE_RELEASE_ID',c);
 p.set(gateKey,JSON.stringify({releaseId,mode:'OPEN',active:{},completed:[],finished:0,barrierAt:start}));
 p.set('issue507_writer_gate_rollout_v1',JSON.stringify({releaseId,oldDeploymentsDisabled:true,externalWritersBlocked:true,editorsBlocked:true,
  legacyDrainEvidence:{kind:'EXECUTIONS_UI',scope:'ALL_PROJECT_ACTORS_AND_VERSIONS',terminalOnly:true,reference:'fixture only'},verifiedAt:start}));
 p.set(configKey,JSON.stringify({...config,...patch}));
 return {c,p,advance:ms=>{now+=ms;}};
}
let tested=0;
for(const [opts,reason] of [[{target:'operating-workbook'},/FIXTURE_TARGET_REQUIRED/],[{active:''},/OPERATOR_UNVERIFIED/],
 [{effective:'other@example.invalid'},/OPERATOR_UNVERIFIED/],[{busy:true},/MAINTENANCE_BUSY/],
 [{patch:{accessProof:[config.accessProof[0]],externalWritersExcluded:true}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(1,{status:'UNKNOWN'})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(2,{status:'NO_RESULT'})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(3,{status:'ACTIVE_COUNT_ZERO'})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(4,{status:'OWNER_ACL_ONLY'})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(1,{workbookId:'another-workbook'})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(1,{sourceDigest:'d'.repeat(64)})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(1,{validThrough:start+649999})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(1,{receipt:config.accessProof[0].receipt})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:changeProof(1,{observedAt:start-1})}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{accessProof:config.accessProof.map(r=>({...r,observedAt:start-300001}))}},/WRITE_ACCESS_UNVERIFIED/],
 [{patch:{backupVerified:false}},/WINDOW_UNVERIFIED/],
 [{patch:{targetRows:284}},/WINDOW_UNVERIFIED/],[{patch:{expiresAt:start+489999}},/BEGIN_UNVERIFIED/]]){
 const {c,p}=setup(opts);assert.throws(()=>c.snapshot283PauseForRepair(),reason);
 assert.equal(JSON.parse(p.get(gateKey)).mode,'OPEN');assert.equal(p.has(boundKey),false);tested++;
}
const f=setup(),g=f.c;
assert.equal(g.snapshot283PauseForRepair().phase,'DRAINING');
assert.throws(()=>g.snapshot283PauseForRepair(),/BEGIN_UNVERIFIED/);
assert.throws(()=>g.snapshot283VerifyPaused(),/GATE_NOT_DRAINED/);
f.advance(420000);
assert.equal(g.snapshot283VerifyPaused().phase,'DRAIN_VERIFIED');
assert.throws(()=>g.snapshot283ResumeAfterRepair(),/REPAIR_RESULT_UNVERIFIED/);
const row={scopeDigest:config.scopeDigest,sourceDigest:config.sourceDigest,backupDigest:config.backupDigest,
 phase:'WRITING',revisionConfirmed:true,consumeOnceStillOpen:false,exactReadbackCount:2};
f.p.set(journalKey,JSON.stringify(row));assert.throws(()=>g.snapshot283ResumeAfterRepair(),/REPAIR_RESULT_UNVERIFIED/);
f.p.set(journalKey,JSON.stringify({...row,phase:'VERIFIED',consumeOnceStillOpen:true}));assert.throws(()=>g.snapshot283ResumeAfterRepair(),/REPAIR_RESULT_UNVERIFIED/);
f.p.set(journalKey,JSON.stringify({...row,phase:'VERIFIED'}));
assert.equal(g.snapshot283ResumeAfterRepair().phase,'OPEN');assert.equal(JSON.parse(f.p.get(gateKey)).mode,'OPEN');tested++;
const u=setup();
const original=JSON.parse(u.p.get(gateKey));
u.p.set(gateKey,JSON.stringify({...original,expiredUnconfirmedCount:1}));
assert.throws(()=>u.c.snapshot283PauseForRepair(),/WRITER_END_UNVERIFIED/);tested++;
const v=setup();const pending=v.c._issue507GateEnter_('fixture-trigger');
v.c.snapshot283PauseForRepair();v.advance(420000);
assert.throws(()=>v.c.snapshot283VerifyPaused(),/GATE_NOT_DRAINED/);
v.c._issue507GateExit_(pending);assert.equal(v.c.snapshot283VerifyPaused().phase,'DRAIN_VERIFIED');tested++;
const drift=setup();
drift.c.snapshot283PauseForRepair();
drift.advance(420000);
drift.p.set(configKey,JSON.stringify({...config,accessProof:changeProof(1,{status:'UNKNOWN'})}));
assert.throws(()=>drift.c.snapshot283VerifyPaused(),/WRITE_ACCESS_UNVERIFIED/);
assert.equal(JSON.parse(drift.p.get(gateKey)).mode,'DRAINING');tested++;
const expiredNow=start+650003, recoveryKey='snapshot283_fixture_recovery_proof';
const preimageDigest='d'.repeat(64);
const abortJournal={...row,phase:'ABORTED_NO_WRITE',writeIntentRecorded:false,preimageDigest};
const recoveryProof={workbookId:'!SNAPSHOT_283_EDITOR_FIXTURE!',barrierAt:start,
 scopeDigest:config.scopeDigest,sourceDigest:config.sourceDigest,backupDigest:config.backupDigest,
 firstAt:expiredNow-2,secondAt:expiredNow-1,firstDigest:preimageDigest,secondDigest:preimageDigest,
 accessProof:config.accessProof.map((r,i)=>({...r,observedAt:expiredNow,validThrough:expiredNow+90000,
  receipt:`fixture:recovery-${i}`}))};
function expiredFixture(journal=abortJournal,proof=recoveryProof){
 const a=setup();a.c.snapshot283PauseForRepair();a.advance(expiredNow-start);
 if(journal)a.p.set(journalKey,JSON.stringify(journal));
 if(proof)a.p.set(recoveryKey,JSON.stringify(proof));
 return a;
}
for(const [journal,proof,capability,reason] of [
 [null,recoveryProof,false,/REPAIR_RESULT_UNVERIFIED/],
 [{...abortJournal,phase:'VERIFIED'},recoveryProof,false,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/],
 [{...abortJournal,writeIntentRecorded:true},recoveryProof,false,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/],
 [abortJournal,recoveryProof,true,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/],
 [abortJournal,{...recoveryProof,barrierAt:start-1},false,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/],
 [abortJournal,{...recoveryProof,secondDigest:'e'.repeat(64)},false,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/],
 [abortJournal,{...recoveryProof,firstAt:start},false,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/],
 [abortJournal,{...recoveryProof,accessProof:config.accessProof},false,/EXPIRED_NO_WRITE_RECOVERY_UNVERIFIED/]
]){
 const a=expiredFixture(journal,proof);
 if(capability)a.p.set('snapshot283_fixture_repair_capability','open');
 assert.throws(()=>a.c.snapshot283RecoverExpiredNoWrite(),reason);
 assert.equal(JSON.parse(a.p.get(gateKey)).mode,'DRAINING');tested++;
}
const early=setup();
early.c.snapshot283PauseForRepair();
assert.throws(()=>early.c.snapshot283RecoverExpiredNoWrite(),/WINDOW_UNVERIFIED/);tested++;
const expired=expiredFixture();
assert.throws(()=>expired.c.snapshot283VerifyPaused(),/WINDOW_UNVERIFIED/);
assert.throws(()=>expired.c.snapshot283ResumeAfterRepair(),/WINDOW_UNVERIFIED/);
assert.equal(expired.c.snapshot283RecoverExpiredNoWrite().phase,'OPEN');
assert.throws(()=>expired.c.snapshot283RecoverExpiredNoWrite(),/GATE_NOT_BOUND/);
assert.equal(JSON.parse(expired.p.get(gateKey)).mode,'OPEN');tested++;
// Names copied from the owner Apps Script trigger inventory. This proves the
// entrypoints of the pinned code, not that every live trigger uses this project
// or release; a same-title project is not an identity check.
const ownerSchedule20261209=[
 'runPortfolioHistoricalBackfill2240','runPortfolioMorningKrxBackfill0845','runDailyPortfolioClose1900',
 'runPendingTradeSnapshotRebuild','runPortfolioCloseBackfill2210','handleSnapshotIntegritySheetChange',
 'syncMortgageFromSchedule','runDeferredFundAfterPortfolioCloseFailure','handleSnapshotIntegritySheetEdit',
 'runPortfolioHistoricalBackfill0010','runPortfolioCloseWatchdog2030','runCodeNormalize1550'
];
assert.equal(new Set(ownerSchedule20261209).size,12);
for(const name of ownerSchedule20261209){
 const a=setup();
 a.c.snapshot283PauseForRepair();
 assert.equal(typeof a.c[name],'function',name);
 const initial=a.p.get(gateKey);
 assert.throws(()=>a.c[name]({}),{message:'GATE_MAINTENANCE'},name);
 assert.equal(a.p.get(gateKey),initial,name);
 tested++;
}
console.log(JSON.stringify({snapshot283OwnerConsoleChecks:tested,fixture:true,financialWrites:0,operatingMutations:0}));

await import('./snapshot283-owner-control-fixture.mjs');

await import('./snapshot-storage-inventory-fixture.mjs');

await import('./snapshot-separate-reader-review-fixture.mjs');
