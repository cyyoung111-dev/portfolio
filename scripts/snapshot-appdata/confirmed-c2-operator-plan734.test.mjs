import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {buildOwnerOperatorGrant734 as build,checkOperatorPhase734 as gate,validateOperatorBudget734 as budgetCheck,renderOwnerOperatorContract734 as render,runCheckedOwnerStage734 as checkedStage,runCheckedOwnerPhase734 as checkedPhase} from './confirmed-c2-operator-plan734.mjs';
const c=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const h=x=>createHash('sha256').update(x).digest('hex'),ref=x=>({sha:h(x),id:x});
const receipt='issue734-comment-1234567890',approvalAt=1_100_000,now=1_120_000,old=ref('old').sha,next=ref('next').sha;
const b={fence:45000,editReadback:150000,open:90000,openVerify:55000,openCommit:35000,rollback:195000,rollbackRestore:150000,rollbackControl:45000,margin:40000};
const w=(name,s)=>({name,sha:h(s),type:'SERVER_JS'});
function fixture(mode='retired'){
 const prev=ref('prev'),terminal={sha:h('terminal')},activationRef=ref('activation'),navRef=mode==='absent'?null:ref('nav');
 const q={before:{control_ref:ref('control'),c15_owner_approval_ref:ref('oldapproval'),rolling_nav_inbox_observation_ref:navRef},claimSha:null,recovery:null,operationSha:h('operation'),baseline:h('baseline'),inventorySha:h('inventory'),clockFence:h('fence'),previousConsumerSha:old,predecessorRef:prev,predecessorTerminal:terminal,predecessorOutcome:'COMMITTED',cleanStageEligible:true,retiredObservationRef:mode==='retired'?navRef:null,until:2_500_000,maintenanceUntil:2_500_000};
 const p={scope:'C15_REBIND_PREPARATION_ONLY_734',ownerApproved:false,publicationAuthorized:false,consumerSha:next,operationSha:q.operationSha,preparedAt:1_000_000,expiresAt:2_200_000,proposal:q,proposalSha:h(c(q))};
 const originalFiles=[w('A','old')],stagedFiles=[...originalFiles,w('B','inert')],bootstrapFiles=[w('A','new'),stagedFiles[1]],tempWitness=w('Temp','operator');
 return {prepared:p,preparedRef:ref('prepared'),approval:{ownerApproved:true,approvedAt:approvalAt,receipt},live:{pending:false,routeAbsent:true,consumerSha:old,before:q.before,predecessorRef:prev,predecessorTerminal:terminal,baseline:q.baseline,inventorySha:q.inventorySha,clockFence:q.clockFence,stagedFiles,tempWitness},records:{approval:{ownerApproved:true,approvedAt:800_000,expiresAt:3_000_000,approvalReceipt:'issue734-comment-12'},activation:{approvedAt:900_000,approvalReceipt:'issue734-comment-13'},activationRef,nav:navRef?{expiresAt:mode==='retired'?950_000:2_100_000,notBefore:700_000,approvedAt:650_000,approvalReceipt:'issue734-comment-14',consumerSha:old,activationRef}:null},candidate:{consumerSha:next,originalFiles,stagedFiles,bootstrapFiles,changedFiles:['A'],tempWitness},phaseBudget:b,now,canonical:c,hash:h};
}
const get=mode=>build(fixture(mode));
test('expired history flag derived only from exact existing expired observation',()=>{const p=get('retired');assert.equal(p.disposition,'EXPIRED_HISTORY_ONLY');assert.equal(p.grant.retainExpiredObservationOnly,true);assert.equal(p.grant.ownerApproved,true);assert.equal(p.grant.expiresAt,approvalAt+900000);assert.equal(p.required,520000);assert.deepEqual(p.grant.retiredObservationRef,ref('nav'));});
test('active NAV remains exact existing authority rebind, no retirement',()=>{const p=get('active');assert.equal(p.disposition,'ACTIVE_EXACT_REBIND');assert.equal(p.grant.retainExpiredObservationOnly,false);});
test('absent NAV no fabricated authority',()=>{assert.equal(get('absent').disposition,'ABSENT');});
const bad=[
 ['tampered proposal',x=>x.prepared.proposal.clockFence=h('tampered'),/PREPARED/],
 ['permission-bearing prepare',x=>x.prepared.ownerApproved=true,/PREPARED/],
 ['release mismatch',x=>x.candidate.consumerSha=h('other'),/RELEASE/],
 ['pending financial write',x=>x.live.pending=true,/LIVE_DRIFT/],
 ['unexpected C2 route',x=>x.live.routeAbsent=false,/LIVE_DRIFT/],
 ['changed control pin',x=>x.live.before={...x.live.before,control_ref:ref('different')},/LIVE_DRIFT/],
 ['changed prior terminal',x=>x.live.predecessorTerminal=null,/LIVE_DRIFT/],
 ['missing source evidence',x=>x.live.stagedFiles=[],/SOURCE_WITNESS/],
 ['changed temporary operator',x=>x.live.tempWitness=w('Temp','different'),/SOURCE_WITNESS/],
 ['nonselected original',x=>x.candidate.changedFiles=['B'],/SELECTED_FILES/],
 ['owner approval missing',x=>x.approval.ownerApproved=false,/OWNER_APPROVAL/],
 ['approval before preparation',x=>x.approval.approvedAt=980_000,/PREPARE_TIME/],
 ['NAV not really expired',x=>x.records.nav.expiresAt=1_200_000,/NAV_HISTORY/],
 ['NAV ref mismatch',x=>{x.prepared.proposal.retiredObservationRef=ref('different');x.prepared.proposalSha=h(c(x.prepared.proposal));},/NAV_HISTORY/],
 ['malformed budget',x=>x.phaseBudget={...b,open:1},/BUDGET_RESERVE/],
 ['expired complete window',x=>x.now=1_500_000,/COMPLETE_WINDOW/]
];
for(const [name,mut,err] of bad)test(name,()=>{const x=fixture();mut(x);assert.throws(()=>build(x),err);});
test('active NAV expiry must cover operation grant',()=>{const x=fixture('active');x.records.nav.expiresAt=1_300_000;assert.throws(()=>build(x),/NAV_ACTIVE/);});
const p=get('retired'),grantRef=ref('grant'),intent=ref('intent'),stage={outcome:'STAGED_NOT_FENCED',published:false,intent},fence={outcome:'FENCED',published:false,intent};
const after={...p.grant.before,control_ref:ref('newcontrol'),c15_owner_approval_ref:ref('newapproval')};
const stageRecord={grantRef,preparedRef:p.grant.preparedRef,predecessorRef:p.grant.predecessorRef,predecessorTerminal:p.grant.predecessorTerminal,predecessorOutcome:p.grant.predecessorOutcome,operationSha:p.grant.operationSha,baseline:p.grant.baseline,clockFence:p.grant.clockFence,maintenanceUntil:p.grant.maintenanceUntil,previousSha:h(c(p.grant.before)),afterSha:h(c(after)),after,stageVerifiedAt:1_125_000,verifiedUntil:p.grant.until};
stageRecord.stageProofSha=h(c([grantRef,p.grant.operationSha,p.grant.baseline,stageRecord.previousSha,stageRecord.afterSha,stageRecord.verifiedUntil,stageRecord.stageVerifiedAt,p.grant.preparedRef]));
function phase(phase='FENCE'){return {phase,now:1_150_000,observedAt:1_140_000,safeUntil:1_400_000,activeExecutions:0,inventorySha:p.grant.inventorySha,grantRef,intentRef:intent,stage,fence,stageRecord,currentIntentRef:phase==='FENCE'?p.grant.predecessorRef:intent,currentPins:phase==='FENCE'?p.grant.before:{...p.grant.before,control_ref:null},readback:phase==='OPEN'?p.openWitness:p.stageWitness,tempWitness:p.tempWitness,controlPresent:phase==='FENCE',pending:false,canonical:c,hash:h};}
test('FENCE only after exact stage, original source and idle witness',()=>assert.equal(gate(p,phase()).phase,'FENCE'));
test('OPEN only after exact fence and complete seven-file readback',()=>assert.equal(gate(p,phase('OPEN')).phase,'OPEN'));
test('ROLLBACK only after original witness and no uncertain effects',()=>assert.deepEqual(gate(p,phase('ROLLBACK')).originalReadbackShas,p.originalReadbackShas));
for(const [name,which,mut,err] of [
 ['no stage','FENCE',x=>x.stage=null,/STAGE_RECEIPT/],
 ['stage bound to wrong grant','FENCE',x=>x.stageRecord={...x.stageRecord,grantRef:ref('wronggrant')},/STAGE_SEAL/],
 ['stage proof altered','FENCE',x=>x.stageRecord={...x.stageRecord,stageProofSha:h('wrong')},/STAGE_SEAL/],
 ['prior intent drift','FENCE',x=>x.currentIntentRef=ref('wrong'),/PHASE_GRAPH/],
 ['unrelated live graph change','OPEN',x=>x.currentPins={...x.currentPins,c15_owner_approval_ref:ref('foreign')},/PHASE_GRAPH/],
 ['missing fence','OPEN',x=>x.fence=null,/FENCE_RECEIPT/],
 ['unclosed control','OPEN',x=>x.controlPresent=true,/FENCE_RECEIPT/],
 ['partial updated source','OPEN',x=>x.readback=p.stageWitness,/PHASE_SOURCE_WITNESS/],
 ['restore source wrong','ROLLBACK',x=>x.readback=p.openWitness,/PHASE_SOURCE_WITNESS/],
 ['unknown financial effect','ROLLBACK',x=>x.effectUnknown=true,/PHASE_EVIDENCE/],
 ['execution overlap','FENCE',x=>x.activeExecutions=1,/IDLE_WITNESS/],
 ['operation expires before failure path','FENCE',x=>{x.now=1_600_000;x.observedAt=1_590_000;x.safeUntil=1_850_000;},/PHASE_WINDOW/],
 ['idle too short','FENCE',x=>x.safeUntil=x.now+1000,/PHASE_WINDOW/]
])test(name,()=>{const x=phase(which);mut(x);assert.throws(()=>gate(p,x),err);});

test('rendered GAS private contract is inert and identical to offline contract',()=>{const context=vm.createContext({});vm.runInContext(render(),context);const g=context._ownerC2OperatorContract734_();assert.equal(c(g.buildOwnerOperatorGrant734(fixture())),c(build(fixture())));assert.equal(c(g.checkOperatorPhase734(p,phase('OPEN'))),c(gate(p,phase('OPEN'))));const bad=fixture();bad.live.pending=true;assert.throws(()=>g.buildOwnerOperatorGrant734(bad),/LIVE_DRIFT/);});

function stagePorts(){const calls=[];let made;return {calls,port:{now:()=>1_130_000,issueGrant:g=>{calls.push('issue');made=g;return grantRef;},readGrant:()=>{calls.push('read');return made;},stage:()=>{calls.push('stage');return stage;},readIntent:()=>{calls.push('intent');return stageRecord;}}};}
test('checked STAGE refuses all issuance if operator preflight fails',()=>{const x=fixture();x.live.pending=true;const {calls,port}=stagePorts();assert.throws(()=>checkedStage(x,port),/LIVE_DRIFT/);assert.deepEqual(calls,[]);});
test('checked STAGE validates grant reread before staging, then sealed immutable intent',()=>{const {calls,port}=stagePorts();const r=checkedStage(fixture(),port);assert.deepEqual(calls,['issue','read','stage','intent']);assert.equal(r.stageRecord.stageProofSha,stageRecord.stageProofSha);});
test('checked STAGE blocks on wrong grant readback before STAGE',()=>{const {calls,port}=stagePorts();port.readGrant=()=>null;assert.throws(()=>checkedStage(fixture(),port),/GRANT_READBACK/);assert.deepEqual(calls,['issue']);});
test('checked STAGE rejects invalid stage seal; does not run another stage',()=>{const {calls,port}=stagePorts();port.readIntent=()=>({...stageRecord,stageProofSha:h('bad')});assert.throws(()=>checkedStage(fixture(),port),/STAGE_SEAL/);assert.deepEqual(calls,['issue','read','stage']);});
function phasePorts(){const calls=[];let made;return {calls,port:{issueIdle:v=>{calls.push('idle');made=v;return ref('idle');},readIdle:()=>{calls.push('read');return made;},invoke:(phase)=>{calls.push(phase);return phase==='FENCE'?fence:{outcome:'C15_REBOUND_READBACK',published:false};}}};}
test('checked phase preflight stops before any idle issuance or phase effect',()=>{const {calls,port}=phasePorts();const x=phase();x.activeExecutions=1;assert.throws(()=>checkedPhase(p,x,port),/IDLE_WITNESS/);assert.deepEqual(calls,[]);});
test('checked phase issues and verifies actual idle receipt before delegated phase',()=>{const {calls,port}=phasePorts();assert.equal(checkedPhase(p,phase(),port).outcome,'FENCED');assert.deepEqual(calls,['idle','read','FENCE']);});
test('checked phase failure requires reconciliation and never retries',()=>{const {calls,port}=phasePorts();port.invoke=()=>{calls.push('FENCE');return {outcome:'UNKNOWN',published:false};};assert.throws(()=>checkedPhase(p,phase(),port),/PHASE_UNCERTAIN_RECONCILE/);assert.deepEqual(calls,['idle','read','FENCE']);});
