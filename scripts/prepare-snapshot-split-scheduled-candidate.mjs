// Candidate for review; NOT selected by deploy-gas or any workflow.
// The existing trigger may only use the new path as a one-date, no-write observer.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotSplitGasAdapterReview} from './prepare-snapshot-split-gas-adapter-review.mjs';

const REVIEW_BLOB='24568b94cd48aa91adda7ec60cb56b6b00d32c76';
const ADAPTER_BLOB='09e4e120d3903c3b28010d502bbeeaa5fd6b0aef';
const gateAnchor="function runPendingTradeSnapshotRebuild() {\n  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('runPendingTradeSnapshotRebuild', runPendingTradeSnapshotRebuild, this, arguments);\n";
const adapterEntry='function _snapshotSplitGasAdapterReview_(ss) {';
const adapterExit='  return _reviewSnapshotSplitStepNative_({io:io,startedAt:begun});';
const route=String.raw`
function _snapshotSplitScheduledOutcome_(status, reason) {
  return {status:status,reason:reason,advanced:false,financeWrites:0,cursorWrites:0};
}
function _snapshotSplitScheduleContract_(raw, now) {
  if(typeof raw!=='string'||raw.length>512)return null;
  var c;
  try{c=JSON.parse(raw);}catch(ignored){return null;}
  if(!c||Array.isArray(c)||Object.keys(c).sort().join(',')!=='date,expiresAt,mode,startsAt,triggerId,workbookId'||
     c.mode!=='OBSERVE_ONE_DATE'||typeof c.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||
     !Number.isFinite(Date.parse(c.date+'T00:00:00Z'))||
     new Date(c.date+'T00:00:00Z').toISOString().slice(0,10)!==c.date||
     typeof c.workbookId!=='string'||!/^[A-Za-z0-9_-]{15,150}$/.test(c.workbookId)||
     typeof c.triggerId!=='string'||!/^[0-9]{1,40}$/.test(c.triggerId)||
     !Number.isSafeInteger(c.startsAt)||!Number.isSafeInteger(c.expiresAt)||
     c.startsAt>now||c.expiresAt<=now||c.expiresAt-c.startsAt>3*60*60*1000)return null;
  return c;
}
function _snapshotSplitScheduledObserve_(event, raw, began) {
  var p=_snapshotSplitScheduledOutcome_;
  try{
    var arm=_snapshotSplitScheduleContract_(raw,Date.now());
    if(!arm)return p('PENDING','SCHEDULE_APPROVAL_INVALID_OR_EXPIRED');
    // A rounded IEEE-754 UID is not an exact identity. Fail closed if Google
    // supplies a numeric value that cannot be represented without loss.
    var uid=event&&event.triggerUid;
    if(!(typeof uid==='string'||Number.isSafeInteger(uid))||String(uid)!==arm.triggerId)
      return p('PENDING','SCHEDULE_TRIGGER_UNVERIFIED');
    var owned=ScriptApp.getProjectTriggers().filter(function(t){
      return t.getHandlerFunction()==='runPendingTradeSnapshotRebuild';
    });
    if(owned.length!==1||owned[0].getEventType()!==ScriptApp.EventType.CLOCK||
       owned[0].getUniqueId()!==arm.triggerId)return p('PENDING','SCHEDULE_TRIGGER_UNVERIFIED');
    var book=getss();
    if(!book||book.getId()!==arm.workbookId)return p('PENDING','SCHEDULE_WORKBOOK_UNVERIFIED');
    return _snapshotSplitGasAdapterReview_(book,{kind:'SCHEDULED_OBSERVE',raw:raw,arm:arm,began:began});
  }catch(ignored){return p('PENDING','SCHEDULE_OBSERVATION_UNVERIFIED');}
}
`;
const observe=String.raw`
  if(scheduled!==undefined){
    var pending=_snapshotSplitScheduledOutcome_;
    if(!scheduled||scheduled.kind!=='SCHEDULED_OBSERVE')return pending('PENDING','SCHEDULE_MODE_UNVERIFIED');
    return io.withExclusive(function(l){
      var arm=scheduled.arm, beganAt=scheduled.began;
      var validWindow=function(limit){
        var now=Date.now();
        return Number.isSafeInteger(beganAt)&&now>=beganAt&&now-beganAt<limit&&now<arm.expiresAt;
      };
      var anchor=function(){
        return props.getProperty('trade_snapshot_split_scheduled_observe_v1')===scheduled.raw&&
          props.getProperty(ckKey)===null&&props.getProperty(permitKey)===null&&
          _readPendingTradeSnapshotRebuild()?.from===arm.date&&arm.date<today();
      };
      // Never consume the maintenance journal, permit, or pending cursor.
      // Only one admitted invocation under the existing ScriptLock.
      if(!validWindow(90000)||!anchor())return pending('PENDING','SCHEDULE_SCOPE_UNVERIFIED');
      var proof=io.inspectDate(l,arm.date);
      if(!validWindow(220000))return pending('PENDING','SCHEDULE_PROOF_TIME_LIMIT');
      var fence=composite(l,arm.date,proof);
      verifyTargetFormulas(arm.date);
      if(!validWindow(275000))return pending('PENDING','SCHEDULE_PROOF_TIME_LIMIT');
      if(!anchor()||fence.revision!==proof.revision||
         fence.ledgerHash!==proof.ledgerHash||fence.sourceHash!==proof.sourceHash||
         fence.snapshotHash!==proof.preimageHash)return pending('PENDING','SCHEDULE_SOURCE_CHANGED');
      return fence.snapshotHash===proof.expectedHash
        ?pending('OBSERVED','SCHEDULE_EXISTING_ROWS_MATCH')
        :pending('OBSERVED','SCHEDULE_MISMATCH_MAINTENANCE_REQUIRED');
    });
  }
`;
function once(src, before, after) {
  assert.equal(src.split(before).length,2,'exact, unique source anchor required');
  return src.replace(before,()=>after);
}

export function prepareSnapshotSplitScheduledCandidate({
 review=prepareSnapshotSplitGasAdapterReview().candidate,
 adapterSource=readFileSync(new URL('./prepare-snapshot-split-gas-adapter-review.mjs',import.meta.url),'utf8')
}={}){
 assert.equal(gitBlob(review),REVIEW_BLOB,'exact merged #1548 review artifact required');
 assert.equal(gitBlob(adapterSource),ADAPTER_BLOB,'exact reviewed adapter source required');
 let candidate=once(review,gateAnchor,gateAnchor.replace('Rebuild()','Rebuild(event)')+
 "  var splitStartedAt=Date.now();\n  var splitArm=PropertiesService.getScriptProperties().getProperty('trade_snapshot_split_scheduled_observe_v1');\n"+
 "  if(splitArm!==null){\n    var splitResult=_snapshotSplitScheduledObserve_(event,splitArm,splitStartedAt);\n"+
 "    Logger.log(JSON.stringify({kind:'SNAPSHOT_SPLIT_SCHEDULE_OBSERVE',status:splitResult.status,reason:splitResult.reason}));\n    return splitResult;\n  }\n");
 candidate=once(candidate,adapterEntry,'function _snapshotSplitGasAdapterReview_(ss, scheduled) {');
 candidate=once(candidate,adapterExit,observe+adapterExit)+route;
 new vm.Script(candidate,{filename:'snapshot-scheduled-candidate.not-for-deployment.gs'});
 return {candidate,manifest:Object.freeze({kind:'SNAPSHOT_EXISTING_TRIGGER_OBSERVER_REVIEW',reviewBlob:REVIEW_BLOB,
  candidateBlob:gitBlob(candidate),triggerHandler:'runPendingTradeSnapshotRebuild',createsTriggers:false,
  scheduledWrites:false,automaticActivation:false,personalTriggerInventoryIsNotAllActors:true,
  runtimeMounted:false,deploymentAuthorized:false,financeWrites:0,liveCalls:0})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(prepareSnapshotSplitScheduledCandidate().manifest));
