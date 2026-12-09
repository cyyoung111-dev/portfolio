import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composeSnapshot283OwnerControl} from './snapshot283-owner-control.mjs';
const {candidate:base}=prepareCloseQueueRelease();
const H=t=>createHash('sha256').update(t).digest('hex');
const projectId='owner-control-project-123',workbookId='owner-control-workbook-123',owner='operator@example.invalid';
const scopeDigest=H('reviewed 283');
const keys={claim:'portfolio_snapshot283_control_claim_v1',state:'portfolio_snapshot283_control_state_v1',
  journal:'portfolio_snapshot283_write_terminal_v1',resume:'portfolio_snapshot283_resume_receipt_v1'};
function make(fault){
  let now=2000000000000,held=false,ownerEmail=owner;
  const kv=new Map();
  const props={getProperty:k=>kv.get(k)??null,setProperty:(k,v)=>kv.set(k,v),getProperties:()=>Object.fromEntries(kv)};
  const lock={hasLock:()=>held,waitLock(){assert.equal(held,false);held=true;},releaseLock(){held=false;}};
  const ctx=vm.createContext({Date:class extends Date{static now(){return now;}},
    Session:{getActiveUser:()=>({getEmail:()=>ownerEmail}),getEffectiveUser:()=>({getEmail:()=>owner})},
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getId:()=>fault==='book'?'wrong':workbookId})},
    ScriptApp:{getScriptId:()=>fault==='project'?'wrong':projectId},PropertiesService:{getScriptProperties:()=>props},
    LockService:{getScriptLock:()=>lock},Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},
      computeDigest:(a,t)=>[...createHash('sha256').update(t).digest()]},console});
  vm.runInContext(base,ctx);
  const releaseId=vm.runInContext('ISSUE507_GATE_RELEASE_ID',ctx);
  kv.set('issue507_writer_gate_v1',JSON.stringify({releaseId,mode:'OPEN',barrierAt:0,
    active:fault==='active'?{one:{name:'scheduled',startedAt:now-30}}:{},finished:0,completed:[]}));
  const rollout=JSON.stringify({releaseId,oldDeploymentsDisabled:true,externalWritersBlocked:true,editorsBlocked:true,
    legacyDrainEvidence:{kind:'EXECUTIONS_UI',scope:'ALL_PROJECT_ACTORS_AND_VERSIONS',terminalOnly:true,reference:'isolated-fixture'},
    verifiedAt:now});
  kv.set('issue507_writer_gate_rollout_v1',rollout);
  const claim={projectId,workbookId,rows:283,scopeDigest,verifiedAt:now,expiresAt:now+900000,
    cardReleaseReceipt:H('tested update card'),writerExclusionReceipt:H('independent exclusion'),
    backupReceipt:H('independent retained copy'),runbookReceipt:H('authorized scope'),rolloutDigest:H(rollout)};
  if(fault==='bad-rollout')claim.rolloutDigest=H('different version');
  const raw=JSON.stringify(claim),claimDigest=H(raw);
  kv.set(keys.claim,fault==='mismatch'?raw+' ':raw);
  const addition=composeSnapshot283OwnerControl(base,{projectId,workbookId,ownerDigest:H(owner),scopeDigest,claimDigest});
  assert.equal(addition.webRouteCreated,false);
  assert.equal(addition.financialWrites,0);
  vm.runInContext(addition.file.source,ctx);
  const gate=()=>JSON.parse(kv.get('issue507_writer_gate_v1'));
  return {ctx,claim,claimDigest,kv,gate,advance:n=>now+=n,otherOwner:()=>ownerEmail='unknown@example.invalid',
    terminal:(edit={})=>{
      const j=JSON.stringify({claimDigest,scopeDigest,barrierAt:gate().barrierAt,exactReadbacks:2,
        resultDigest:H('postimage'),uiPauseReceipt:H('visible blocked notice'),unsettledWrite:false,
        permissionTokenPresent:false,status:'VERIFIED',...edit});
      kv.set(keys.journal,j);
      kv.set(keys.resume,JSON.stringify({claimDigest,terminalDigest:H(j),observedAt:now,externalExclusionReceipt:claim.writerExclusionReceipt}));
    }};
}
assert.throws(()=>composeSnapshot283OwnerControl(base+' ',{}),/OPERATING_SOURCE_MISMATCH/);
assert.throws(()=>composeSnapshot283OwnerControl(base,{}),/OWNER_SCOPE_UNVERIFIED/);
for(const [fault,reason] of [['book','BOUND_PROJECT_MISMATCH'],['project','BOUND_PROJECT_MISMATCH'],
  ['mismatch','MAINTENANCE_CLAIM_UNVERIFIED'],['bad-rollout','ROLLOUT_CLAIM_MISMATCH']]){
  const f=make(fault);assert.throws(()=>f.ctx.portfolioSnapshot283Pause(),{message:reason});assert.equal(f.gate().mode,'OPEN');
}
{
 const f=make();f.otherOwner();assert.throws(()=>f.ctx.portfolioSnapshot283Pause(),/OWNER_NOT_VERIFIED/);
 assert.equal(f.gate().mode,'OPEN');
}
{
 const f=make('active');
 assert.equal(f.ctx.portfolioSnapshot283Pause().activeCount,1);
 f.advance(420000);
 assert.throws(()=>f.ctx.portfolioSnapshot283VerifyPaused(),/GATE_NOT_DRAINED/);
 assert.throws(()=>f.ctx.portfolioSnapshot283Resume(),/GATE_NOT_DRAINED/);
 assert.equal(f.gate().mode,'DRAINING');
}
for(const edit of [{unsettledWrite:true},{exactReadbacks:1},{uiPauseReceipt:null},
  {permissionTokenPresent:true},{status:'UNKNOWN'},{claimDigest:H('stale')}]) {
 const f=make();f.ctx.portfolioSnapshot283Pause();f.advance(420000);f.terminal(edit);
 assert.throws(()=>f.ctx.portfolioSnapshot283Resume(),/TERMINAL_RECEIPT_UNVERIFIED/);
 assert.equal(f.gate().mode,'DRAINING');
}
const f=make();
assert.equal(f.ctx.portfolioSnapshot283Pause().phase,'DRAINING');
assert.throws(()=>f.ctx.portfolioSnapshot283Pause(),/PAUSE_PRECONDITION/);
assert.throws(()=>f.ctx.portfolioSnapshot283VerifyPaused(),/GATE_NOT_DRAINED/);
f.advance(420000);
assert.equal(f.ctx.portfolioSnapshot283VerifyPaused().phase,'DRAIN_VERIFIED');
assert.throws(()=>f.ctx.portfolioSnapshot283Resume(),/TERMINAL_RECEIPT_UNVERIFIED/);
f.terminal();
assert.equal(f.ctx.portfolioSnapshot283Resume().phase,'OPEN');
assert.equal(f.gate().mode,'OPEN');
assert.equal(JSON.parse(f.kv.get(keys.state)).phase,'OPEN');
console.log('Pinned v376 snapshot owner controls: authorization, real gate calls, unsettled and resumed paths passed; no operating installation.');
