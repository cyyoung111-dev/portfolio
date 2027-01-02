// Offline C2 operator contract. This module does not read GAS, issue approvals,
// write any record or run a job. Inputs must be actual independently verified evidence.
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const integer=v=>Number.isSafeInteger(v);
const fail=k=>{throw Error('C2_OPERATOR_'+k)};
const require=(ok,k)=>{if(!ok)fail(k)};
const budgetKeys=['fence','editReadback','open','openVerify','openCommit','rollback','rollbackRestore','rollbackControl','margin'].sort();
const total=b=>b.fence+b.editReadback+b.open+b.rollback+b.margin;
export function validateOperatorBudget734(b){
 require(b&&JSON.stringify(Object.keys(b).sort())===JSON.stringify(budgetKeys)&&budgetKeys.every(k=>integer(b[k])&&b[k]>0),'BUDGET_SCHEMA');
 require(b.open===b.openVerify+b.openCommit&&b.rollback===b.rollbackRestore+b.rollbackControl&&integer(total(b))&&total(b)>=425000,'BUDGET_RESERVE');
 return total(b);
}
export function buildOwnerOperatorGrant734({prepared:p,preparedRef,approval,live,records,candidate,phaseBudget:b,now,canonical:c,hash:h}){
 const same=(x,y)=>c(x)===c(y),q=p?.proposal,owner=records?.approval,activation=records?.activation,nav=records?.nav;
 require(typeof c==='function'&&typeof h==='function'&&integer(now)&&q&&hex(preparedRef?.sha),'EVIDENCE');
 require(p.scope==='C15_REBIND_PREPARATION_ONLY_734'&&p.ownerApproved===false&&p.publicationAuthorized===false&&p.proposalSha===h(c(q)),'PREPARED');
 require(hex(candidate?.consumerSha)&&p.consumerSha===candidate.consumerSha&&p.operationSha===q.operationSha&&hex(q.operationSha)&&hex(q.previousConsumerSha)&&q.previousConsumerSha!==p.consumerSha,'RELEASE');
 require(hex(q.baseline)&&hex(q.inventorySha)&&hex(q.clockFence)&&q.cleanStageEligible===true&&!q.recovery&&!q.claimSha,'CLEAN_STAGE');
 require(live?.pending===false&&live.routeAbsent===true&&live.consumerSha===q.previousConsumerSha&&same(live.before,q.before)&&same(live.predecessorRef,q.predecessorRef)&&same(live.predecessorTerminal,q.predecessorTerminal)&&live.baseline===q.baseline&&live.inventorySha===q.inventorySha&&live.clockFence===q.clockFence,'LIVE_DRIFT');
 require(Array.isArray(candidate.originalFiles)&&candidate.originalFiles.length>0&&Array.isArray(candidate.stagedFiles)&&candidate.stagedFiles.length>candidate.originalFiles.length&&Array.isArray(candidate.bootstrapFiles)&&candidate.bootstrapFiles.length===candidate.stagedFiles.length&&same(live.stagedFiles,candidate.stagedFiles)&&hex(candidate.tempWitness?.sha)&&same(live.tempWitness,candidate.tempWitness),'SOURCE_WITNESS');
 const origNames=candidate.originalFiles.map(f=>f.name),stageNames=candidate.stagedFiles.map(f=>f.name),bootNames=candidate.bootstrapFiles.map(f=>f.name);
 require(new Set(stageNames).size===stageNames.length&&same(stageNames,bootNames)&&candidate.originalFiles.every(f=>hex(f.sha)&&same(f,candidate.stagedFiles.find(s=>s.name===f.name)))&&candidate.bootstrapFiles.every(f=>hex(f.sha)),'FILE_GRAPH');
 const changed=candidate.bootstrapFiles.filter((f,i)=>!same(f,candidate.stagedFiles[i])).map(f=>f.name);
 require(changed.length>0&&changed.every(n=>origNames.includes(n))&&same([...changed].sort(),[...candidate.changedFiles].sort()),'SELECTED_FILES');
 require(owner?.ownerApproved===true&&integer(owner.approvedAt)&&integer(owner.expiresAt)&&integer(activation?.approvedAt)&&hex(q.before?.control_ref?.sha),'CURRENT_AUTHORITY');
 require(approval?.ownerApproved===true&&/^issue734-comment-[1-9]\d*$/.test(approval.receipt||'')&&integer(approval.approvedAt)&&approval.approvedAt>Math.max(owner.approvedAt,activation.approvedAt)&&approval.receipt!==owner.approvalReceipt&&approval.receipt!==activation.approvalReceipt,'OWNER_APPROVAL');
 const approvedAt=approval.approvedAt;
 require(integer(p.preparedAt)&&integer(p.expiresAt)&&p.preparedAt<=approvedAt&&approvedAt<=now&&p.expiresAt>p.preparedAt&&p.expiresAt-p.preparedAt<=1200000&&integer(q.until)&&integer(q.maintenanceUntil),'PREPARE_TIME');
 const expiresAt=Math.min(approvedAt+900000,p.expiresAt,q.until,q.maintenanceUntil,owner.expiresAt);
 const navRef=q.before.rolling_nav_inbox_observation_ref??null,retired=q.retiredObservationRef??null;
 let disposition='ABSENT';
 if(navRef){
  require(nav&&integer(nav.expiresAt)&&integer(nav.notBefore)&&integer(nav.approvedAt),'NAV_RECORD');
  if(retired){
   require(same(retired,navRef)&&nav.expiresAt<=approvedAt&&nav.notBefore<nav.expiresAt,'NAV_HISTORY');
   disposition='EXPIRED_HISTORY_ONLY';
  }else{
   require(nav.expiresAt>now&&approvedAt>nav.approvedAt&&approvedAt>=nav.notBefore&&approval.receipt!==nav.approvalReceipt&&nav.consumerSha===q.previousConsumerSha&&same(nav.activationRef,records.activationRef)&&expiresAt<=nav.expiresAt,'NAV_ACTIVE');
   disposition='ACTIVE_EXACT_REBIND';
  }
 }else require(!retired&&!nav,'NAV_ABSENT');
 const required=validateOperatorBudget734(b);
 require(now+required+60000<expiresAt,'COMPLETE_WINDOW');
 const grant={...q,scope:'C15_CONSUMER_ONLY_734',ownerApproved:true,approvalReceipt:approval.receipt,approvedAt,expiresAt,consumerSha:p.consumerSha,preparedRef,cleanStageApproved:true,clockHoldApproved:true,retainExpiredObservationOnly:disposition==='EXPIRED_HISTORY_ONLY',phaseBudget:b};
 return Object.freeze({grant,disposition,required,changedFiles:changed,originalReadbackShas:candidate.originalFiles.map(f=>f.sha),stageWitness:candidate.stagedFiles,openWitness:candidate.bootstrapFiles,tempWitness:candidate.tempWitness});
}
export function validateOperatorStage734(plan,grantRef,stage,stageRecord,intentRef,now,c,h){
 const g=plan.grant,same=(x,y)=>c(x)===c(y);
 require(stage?.outcome==='STAGED_NOT_FENCED'&&stage.published===false&&hex(stage.intent?.sha)&&same(intentRef,stage.intent),'STAGE_RECEIPT');
 require(typeof h==='function'&&stageRecord&&same(stageRecord.grantRef,grantRef)&&same(stageRecord.preparedRef,g.preparedRef)&&same(stageRecord.predecessorRef??null,g.predecessorRef??null)&&same(stageRecord.predecessorTerminal??null,g.predecessorTerminal??null)&&(stageRecord.predecessorOutcome??null)===(g.predecessorOutcome??null)&&stageRecord.operationSha===g.operationSha&&stageRecord.baseline===g.baseline&&stageRecord.clockFence===g.clockFence&&stageRecord.maintenanceUntil===g.maintenanceUntil&&stageRecord.previousSha===h(c(g.before))&&stageRecord.afterSha===h(c(stageRecord.after))&&integer(stageRecord.stageVerifiedAt)&&stageRecord.stageVerifiedAt>=g.approvedAt&&stageRecord.stageVerifiedAt<=now&&integer(stageRecord.verifiedUntil)&&stageRecord.verifiedUntil>=g.expiresAt&&stageRecord.verifiedUntil<=g.until&&stageRecord.stageProofSha===h(c([grantRef,g.operationSha,g.baseline,stageRecord.previousSha,stageRecord.afterSha,stageRecord.verifiedUntil,stageRecord.stageVerifiedAt,g.preparedRef])),'STAGE_SEAL');
 const after=stageRecord.after;
 require(after&&same(Object.keys(after).sort(),Object.keys(g.before).sort())&&after.control_ref?.sha&&after.control_ref.sha!==g.before.control_ref.sha&&after.c15_owner_approval_ref?.sha&&(!g.retiredObservationRef||same(after.rolling_nav_inbox_observation_ref,g.retiredObservationRef)),'STAGE_GRAPH');

 return after;
}

// Each gate is a read-only prerequisite; original GAS guard/lock/CAS remains mandatory.
// No fabricated idle time, phase shrinkage, automatic grant extension or rollback after effects.
export function checkOperatorPhase734(plan,{phase,now,observedAt,safeUntil,activeExecutions,inventorySha,grantRef,intentRef,stage,fence,stageRecord,currentIntentRef,currentPins,readback,tempWitness,controlPresent,pending,effectUnknown=false,canonical:c,hash:h}){
 const same=(x,y)=>c(x)===c(y),g=plan.grant,b=g.phaseBudget;
 require(integer(now)&&pending===false&&effectUnknown===false&&hex(grantRef?.sha)&&inventorySha===g.inventorySha,'PHASE_EVIDENCE');
 require(integer(observedAt)&&observedAt>=g.approvedAt&&observedAt<=now&&now-observedAt<=120000&&integer(safeUntil)&&safeUntil<=observedAt+300000&&activeExecutions===0,'IDLE_WITNESS');
 const before=phase==='FENCE',forward=phase==='OPEN',rollback=phase==='ROLLBACK';
 require(before||forward||rollback,'PHASE');
 const after=validateOperatorStage734(plan,grantRef,stage,stageRecord,intentRef,now,c,h);
 require(currentPins&&same(Object.keys(currentPins).sort(),Object.keys(g.before).sort())&&same(currentIntentRef,before?g.predecessorRef:intentRef)&&
  (before?same(currentPins,g.before):currentPins.control_ref===null&&Object.keys(currentPins).every(k=>k==='control_ref'||same(currentPins[k],g.before[k])||same(currentPins[k],after[k]))),'PHASE_GRAPH');

 if(!before)require(fence?.outcome==='FENCED'&&fence.published===false&&same(fence.intent,intentRef)&&controlPresent===false,'FENCE_RECEIPT');
 else require(controlPresent===true,'CONTROL_BEFORE');
 require(same(readback,before||rollback?plan.stageWitness:plan.openWitness)&&same(tempWitness,plan.tempWitness),'PHASE_SOURCE_WITNESS');
 const required=before?total(b):forward?b.open+b.rollback+b.margin:b.rollbackControl+b.margin;
 const window=before?b.fence+b.margin:forward?b.open+b.margin:b.rollbackControl+b.margin;
 require(now+required<g.expiresAt&&now+window<safeUntil,'PHASE_WINDOW');
 return {phase,ownerReviewed:true,grantRef,intentRef,activeExecutions,inventorySha,observedAt,safeUntil,remainingMs:b,...(rollback?{originalReadbackShas:plan.originalReadbackShas}:{})};
}

// The generated private driver owns sequencing. A caller supplies actual
// read-only observations and existing immutable ports; it cannot issue on a
// failed contract. No retry after an unknown write; reconcile actual records.
export function runCheckedOwnerStage734(input,ports){
 const plan=buildOwnerOperatorGrant734(input),c=input.canonical,same=(x,y)=>c(x)===c(y);
 const grantRef=ports.issueGrant(plan.grant);
 require(hex(grantRef?.sha),'GRANT_READBACK');
 const stored=ports.readGrant(grantRef);
 require(stored&&same(Object.fromEntries(Object.keys(plan.grant).map(k=>[k,stored[k]])),plan.grant),'GRANT_READBACK');
 const stage=ports.stage(grantRef);
 require(stage?.outcome==='STAGED_NOT_FENCED'&&stage.published===false&&hex(stage.intent?.sha),'STAGE_RECEIPT');
 const stageRecord=ports.readIntent(stage.intent);
 validateOperatorStage734(plan,grantRef,stage,stageRecord,stage.intent,ports.now(),input.canonical,input.hash);
 return {plan,grantRef,stage,stageRecord};
}
export function runCheckedOwnerPhase734(plan,evidence,ports){
 const idle=checkOperatorPhase734(plan,evidence),c=evidence.canonical,same=(x,y)=>c(x)===c(y);
 const ref=ports.issueIdle(idle);
 require(hex(ref?.sha),'IDLE_READBACK');
 const stored=ports.readIdle(ref);
 require(stored&&same(Object.fromEntries(Object.keys(idle).map(k=>[k,stored[k]])),idle),'IDLE_READBACK');
 const result=ports.invoke(idle.phase,idle.grantRef,ref);
 const expected={FENCE:['FENCED'],OPEN:['C15_REBOUND_READBACK','ALREADY_OPEN'],ROLLBACK:['C15_ROLLBACK_READBACK']}[idle.phase];
 require(result&&result.published===false&&expected.includes(result.outcome),'PHASE_UNCERTAIN_RECONCILE');
 if(idle.phase==='FENCE')require(same(result.intent,idle.intentRef),'FENCE_READBACK');
 return result;
}
// Render the very same tested contract for the private owner helper; no
// manually transcribed grant fields. Loading the wrapper has zero effects.
export function renderOwnerOperatorContract734(){
 const declarations=[['hex',hex],['integer',integer],['fail',fail],['require',require],['total',total]].map(([n,f])=>'const '+n+'='+String(f)+';').join('\n');
 return 'function _ownerC2OperatorContract734_(){\n'+declarations+'\nconst budgetKeys='+JSON.stringify(budgetKeys)+';\n'+[validateOperatorBudget734,buildOwnerOperatorGrant734,validateOperatorStage734,checkOperatorPhase734,runCheckedOwnerStage734,runCheckedOwnerPhase734].map(String).join('\n')+'\nreturn Object.freeze({buildOwnerOperatorGrant734,checkOperatorPhase734,validateOperatorBudget734,runCheckedOwnerStage734,runCheckedOwnerPhase734});\n}\n';
}
