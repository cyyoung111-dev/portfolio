// Offline release candidate. This module never writes, dispatches or deploys.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotMatchedPrefixGasReview} from './prepare-snapshot-matched-prefix-gas-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const releaseReviewBlob='a0f0f73ea9c163de4b5a55d82e052b4b9e79f215';
const baseBlob='ec5f13cbd0b4bf1869fa0cfb3163255c32300e39';
const dateHook='    if (false && ss.getId() === "!ISOLATED_MATCHED_PREFIX_FIXTURE!") return _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, startedMs + 180000, deadline, markPhase);';
const recoveryHook=`    if (false && ss.getId() === "!ISOLATED_MATCHED_PREFIX_FIXTURE!") {
      var matchRecovery = _snapshotMatchResumeAfterCursor_(ss, lock, startedMs + 180000);
      if (matchRecovery) return matchRecovery;
    }`;
const admission=String.raw`
var SNAPSHOT_MATCH_PILOT_KEY_='snapshot_matched_prefix_clock_review_v1';
function _snapshotMatchPilotAdmission_(props, ss, event, lock, now) {
  var raw=props.getProperty(SNAPSHOT_MATCH_PILOT_KEY_);
  var bailout=function(reason){return {allowed:false,reason:reason};};
  var journal=props.getProperty(SNAPSHOT_MATCH_RECEIPT_);
  if(raw===null)return journal===null?null:bailout('MATCH_PILOT_JOURNAL_HELD');
  try{
    if(typeof raw!=='string'||raw.length>550)return bailout('MATCH_PILOT_SCOPE_UNVERIFIED');
    var a=JSON.parse(raw), uid=event&&event.triggerUid;
    if(!a||Array.isArray(a)||Object.keys(a).sort().join(',')!=='expiresAt,from,mode,startsAt,triggerId,workbookId'||
       a.mode!=='SINGLE_DATE_EXISTING_CLOCK'||!_snapshotMatchRealDate_(a.from)||a.from>=today()||
       typeof a.workbookId!=='string'||!/^[a-zA-Z0-9_-]{15,150}$/.test(a.workbookId)||ss.getId()!==a.workbookId||
       typeof a.triggerId!=='string'||!/^\d{1,40}$/.test(a.triggerId)||
       !(typeof uid==='string'||Number.isSafeInteger(uid))||String(uid)!==a.triggerId||
       !Number.isSafeInteger(a.startsAt)||!Number.isSafeInteger(a.expiresAt)||
       a.startsAt>now||a.expiresAt<=now||a.expiresAt-a.startsAt>3*60*60*1000||
       !lock.hasLock()||props.getProperty('trade_snapshot_split_scheduled_observe_v1')!==null||
       props.getProperty('trade_snapshot_split_review_v1')!==null||
       props.getProperty('trade_snapshot_split_review_permit_v1')!==null)
      return bailout('MATCH_PILOT_SCOPE_UNVERIFIED');
    var q=_snapshotMatchCursorRecord_(props.getProperty(TRADE_SNAPSHOT_REBUILD_PENDING_KEY));
    if(!q)return bailout('MATCH_PILOT_SCOPE_UNVERIFIED');
    if(journal!==null&&_snapshotMatchReadBackupReceipt_(journal).date!==a.from)
      return bailout('MATCH_PILOT_SCOPE_UNVERIFIED');
    if(q.from!==a.from&&!(journal!==null&&q.from===_dateOffset(a.from,1)))
      return bailout('MATCH_PILOT_DATE_OUTSIDE_SCOPE');
    var owner=ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='runPendingTradeSnapshotRebuild';});
    if(owner.length!==1||owner[0].getEventType()!==ScriptApp.EventType.CLOCK||owner[0].getUniqueId()!==a.triggerId)
      return bailout('MATCH_PILOT_TRIGGER_UNVERIFIED');
    return {allowed:true,from:a.from,valid:function(){
      return lock.hasLock()&&Date.now()<a.expiresAt&&props.getProperty(SNAPSHOT_MATCH_PILOT_KEY_)===raw&&
        props.getProperty('trade_snapshot_split_scheduled_observe_v1')===null;
    }};
  }catch(ignore){return bailout('MATCH_PILOT_SCOPE_UNVERIFIED');}
}
function _snapshotMatchPilotTerminal_(result, at) {
  return _markTradeSnapshotWorkerResult_(Object.assign({},result,{phase:'MATCH_PILOT_TERMINAL',runStartedAt:at}));
}
`;

const closure=(source,name)=>{
 const m=source.match(new RegExp('^function '+name+'\\([^]*?^\\}','m'));
 assert.ok(m,'Missing unchanged contract: '+name);
 return m[0].replace(/9\.32[01]/g,'<version>');
};
export function prepareSnapshotMatchedPrefixReleaseReview({base=prepareSnapshotMatchedPrefixGasReview().candidate}={}){
 assert.equal(gitBlob(base),baseBlob,'exact tested #1557 source required');
 let src=base;
 const replace=(before,after)=>{assert.equal(src.split(before).length,2,'unique exact source anchor');src=src.replace(before,()=>after);};
 const route="  if(splitArm!==null){";
 replace(route,`  if(splitArm!==null&&(PropertiesService.getScriptProperties().getProperty('snapshot_matched_prefix_clock_review_v1')!==null||
    PropertiesService.getScriptProperties().getProperty(SNAPSHOT_MATCH_RECEIPT_)!==null))
    return {status:'PENDING',reason:'MATCH_PILOT_OBSERVER_CONFLICT',processed:0,financeWrites:0};
`+route);
 const entry=`    markPhase('ENTRY');
    var ss = getss();
    if (_tradeLedgerWriteUnverified_())`;
 replace(entry,`    markPhase('ENTRY');
    var ss = getss();
    var matchPilot=_snapshotMatchPilotAdmission_(PropertiesService.getScriptProperties(),ss,event,lock,Date.now());
    if(matchPilot&&!matchPilot.allowed)
      return _snapshotMatchPilotTerminal_({status:'PENDING',reason:matchPilot.reason,processed:0,financeWrites:0},runStartedAt);
    if (_tradeLedgerWriteUnverified_())`);
 const fingerprint="    markPhase('LEDGER_FINGERPRINT');\n    var fingerprint = _detectExternalTradeLedgerChanges_(ss);";
 replace(fingerprint,`    markPhase('LEDGER_FINGERPRINT');
    var fingerprint;
    if(matchPilot){
      var heldLedger=PropertiesService.getScriptProperties().getProperty(TRADE_LEDGER_FINGERPRINT_KEY);
      var firstLedger=_tradeLedgerContentFingerprint_(ss), secondLedger=_tradeLedgerContentFingerprint_(ss);
      if(!/^[a-f0-9]{64}$/.test(heldLedger||'')||heldLedger!==firstLedger||firstLedger!==secondLedger||!matchPilot.valid())
        return _snapshotMatchPilotTerminal_({status:'PENDING',reason:'MATCH_PILOT_LEDGER_UNVERIFIED',processed:0,financeWrites:0},runStartedAt);
      fingerprint={state:'UNCHANGED'};
    }else fingerprint=_detectExternalTradeLedgerChanges_(ss);`);
 replace(recoveryHook,`    if(matchPilot){
      if(!matchPilot.valid())return _snapshotMatchPilotTerminal_({status:'PENDING',reason:'MATCH_PILOT_REVOKED',processed:0,financeWrites:0},runStartedAt);
      var matchRecovery = _snapshotMatchResumeAfterCursor_(ss,lock,startedMs+180000,matchPilot.valid);
      if (matchRecovery) return _snapshotMatchPilotTerminal_(matchRecovery,runStartedAt);
      if(!pending||pending.from!==matchPilot.from)
        return _snapshotMatchPilotTerminal_({status:'PENDING',reason:'MATCH_PILOT_DATE_OUTSIDE_SCOPE',processed:0,financeWrites:0},runStartedAt);
    }`);
 const missing="      _clearPendingTradeSnapshotRebuild();\n      return _markTradeSnapshotWorkerResult_({status:'NO_EXISTING_SNAPSHOT',processed:0});";
 replace(missing,`      if(matchPilot)return _snapshotMatchPilotTerminal_({status:'PENDING',reason:'MATCH_PILOT_SNAPSHOT_UNVERIFIED',processed:0,financeWrites:0},runStartedAt);\n`+missing);
 replace(dateHook,`    if(matchPilot)return _snapshotMatchPilotTerminal_(
      _snapshotMatchedPrefixGasReview_(ss,lock,pending,ordered.slice(0,1),startedMs+180000,deadline,markPhase,matchPilot.valid),runStartedAt);`);
 replace('function _snapshotMatchResumeAfterCursor_(ss, lock, proofDeadline)', 'function _snapshotMatchResumeAfterCursor_(ss, lock, proofDeadline, permit)');
 replace('function _snapshotMatchFinalizeAfterCursor_(ss, lock, props, raw, r, proofDeadline)', 'function _snapshotMatchFinalizeAfterCursor_(ss, lock, props, raw, r, proofDeadline, permit)');
 replace('var cleared=_snapshotMatchFinalizeAfterCursor_(ss,lock,props,raw,r,proofDeadline);','var cleared=_snapshotMatchFinalizeAfterCursor_(ss,lock,props,raw,r,proofDeadline,permit);');
 replace('stagedRaw,staged,proofDeadline))','stagedRaw,staged,proofDeadline,permit))');
 replace("return _issue507GateInside_===true&&lock.hasLock()&&Date.now()<proofDeadline&&\n      props", "return _issue507GateInside_===true&&lock.hasLock()&&permit()&&Date.now()<proofDeadline&&\n      props");
 replace('function _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, proofDeadline, workerDeadline, markPhase)', 'function _snapshotMatchedPrefixGasReview_(ss, lock, pending, ordered, proofDeadline, workerDeadline, markPhase, permit)');
 replace('return _issue507GateInside_===true&&lock.hasLock()&&Date.now()<proofDeadline&&today()', 'return _issue507GateInside_===true&&lock.hasLock()&&permit()&&Date.now()<proofDeadline&&today()');
 assert.equal([...src.matchAll(/9\.320/g)].length,15);
 src=src.replaceAll('9.320','9.321')+admission;
 for(const name of ['doPost','handlePreviewFundNavImport','_inspectFundNavImport','_applyFundNavImport','handleImportFundNav','handleCollectKbFundNav','_fetchFundNav','_parseHanwhaNavDate'])
   assert.equal(closure(src,name),closure(base,name));
 assert.doesNotMatch(src,/!ISOLATED_MATCHED_PREFIX_FIXTURE!/);
 new vm.Script(src,{filename:'snapshot-matched-prefix-release-review.gs'});
 assert.equal(gitBlob(src),releaseReviewBlob,'exact reviewed deployment candidate');
 assert.throws(()=>assertGasReleaseReady(src),/GAS_RELEASE_(?:UNREVIEWED_VERSION|SOURCE_NOT_APPROVED)/);
 return {candidate:src,manifest:{kind:'SNAPSHOT_CLOCK_PILOT_OFFLINE',candidateBlob:gitBlob(src),reviewVersion:'9.321',
   deployed:false,publishAuthorized:false,activationAuthorized:false,navContractsUnchanged:true,createTriggers:false,liveCalls:0}};
}
