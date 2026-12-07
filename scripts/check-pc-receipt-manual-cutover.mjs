import assert from 'node:assert/strict';
import {MAINTENANCE_MODEL as MODEL,simulatePcReceiptManualCutover as run} from './review-pc-receipt-manual-cutover.mjs';
import {RECEIPT_RELEASE_PIN as p} from './prepare-pc-receipt-diagnostic-release.mjs';

const oldPub={sourceBlob:p.rollbackBlob,manifest:p.publishedManifest};
const oldHead={sourceBlob:p.rollbackBlob,manifest:p.editorManifest};
const stage={sourceBlob:p.candidateBlob,manifest:p.publishedManifest};
const stagedVersion=541;
const h=c=>c.repeat(64);
const t=1796630000000;
function fixture(mod={}) {
  let now=t;
  const ops=[], checks=[], versionFiles=new Map([[376,oldPub]]);
  const approval={scope:'RECEIPT_DIAGNOSTIC_ONLY',rollback:'SAME_PROJECT_VERSION_376_ONLY',attempt:1,
    candidateBlob:p.candidateBlob,baselineBlob:p.rollbackBlob,versionNumber:376,expiresAt:t+120000,
    projectProof:h('a'),deploymentProof:h('b'),mainProof:h('c'),holderProof:h('d'),...mod.approval};
  const live={projectProof:h('a'),deploymentProof:h('b'),inventoryProof:h('e'),operationsSettled:true,
    writerGate:'DRAINING',activeWriters:0,activeScheduledWork:0,versionNumber:376,published:oldPub,
    editor:oldHead,lease:{id:h('f'),holderProof:h('d'),expiresAt:t+120000,editorsExcluded:true,
      webWritersExcluded:true,externalWritersExcluded:true,triggerOwnersVerified:true,sameServicePaused:true,...mod.lease},...mod.state};
  const recovery={versionNumber:376,editorCopyVerified:true,publishedCopyVerified:true,editor:oldHead,published:oldPub,...mod.backup};
  const checkLease=id=>assert.equal(id,live.lease.id);
  const event=(name,apply)=>{
    ops.push(name);
    const eventName=name+'#'+ops.filter(x=>x===name).length;
    if (mod.failBefore===eventName||mod.failBefore?.includes?.(eventName)) throw Error('TEST_WRITE_FAILURE');
    apply();
    if (mod.uncertain===eventName) {live.operationsSettled=false;throw Error('TEST_UNCERTAIN');}
    if (mod.failAfter===eventName) throw Error('TEST_RESPONSE_LOST');
  };
  const port={
    mode:mod.mode||MODEL,
    readMainProof:async()=>{checks.push('main');return mod.mainChanges&&checks.filter(x=>x==='main').length>=mod.mainChanges?h('9'):h('c');},
    readState:async()=>{
      checks.push('state');
      return structuredClone({observedAt:mod.stale?t-10001:now,...live});
    },
    readRecovery:async()=>structuredClone(recovery),
    putEditor:async({expected,next,leaseId})=>{
      checkLease(leaseId);assert.deepEqual(live.editor,expected);
      event(next.sourceBlob===p.candidateBlob?'stage':'restore-head',()=>{live.editor=next;});
    },
    createImmutableVersion:async({expected,leaseId})=>{
      checkLease(leaseId);assert.deepEqual(live.editor,expected);
      event('create',()=>{versionFiles.set(stagedVersion,live.editor);});
      return mod.badVersionNumber?376:stagedVersion;
    },
    readVersion:async versionNumber=>({versionNumber,...versionFiles.get(versionNumber),...mod.badVersion}),
    setDeployment:async({expectedVersion,nextVersion,leaseId})=>{
      checkLease(leaseId);assert.equal(live.versionNumber,expectedVersion);
      assert.deepEqual(live.editor,oldHead,'editable HEAD must be restored before the web pointer changes');
      event(nextVersion===376?'restore-pointer':'activate',()=>{live.versionNumber=nextVersion;live.published=versionFiles.get(nextVersion);});
    },
    verifyPublishedWithoutReceipt:async({versionNumber,scope})=>{
      checks.push('probe');assert.equal(scope,'RECEIPT_DIAGNOSTIC_ONLY');
      assert.equal(versionNumber,stagedVersion);
      if(mod.foreign){live.editor={sourceBlob:h('0'),manifest:p.editorManifest};}
      if(mod.unknownPointer){live.versionNumber=999;}
      if(mod.expireAfterActivation)now=t+110000;
      if(mod.changeSchedules)live.inventoryProof=h('1');
      return {ok:!mod.badHealth,readOnly:!mod.writingHealth,versionNumber,sourceBlob:p.candidateBlob};
    }
  };
  return {ops,checks,live,go:()=>run({port,approval,clock:()=>now})};
}
const verified=fixture();
const good=await verified.go();
assert.equal(good.status,'SIMULATED_PUBLISH_VERIFIED');
assert.equal(good.reason,'REAL_RECEIPT_NOT_READ');
assert.deepEqual(verified.ops,['stage','create','restore-head','activate']);
assert.deepEqual(verified.live.editor,oldHead);
assert.deepEqual(verified.live.published,stage);
assert.deepEqual(good.visited,['preflight','stage-editor','create-version','verify-version','restore-editor',
  'verify-editor-before-publish','activate-diagnostic','verify-published']);

for (const options of [
  {mode:'PRODUCTION'}, {approval:{scope:'GLOBAL'}}, {approval:{rollback:'ANY'}}, {approval:{attempt:2}},
  {approval:{candidateBlob:h('0')}}, {approval:{baselineBlob:h('0')}}, {approval:{versionNumber:999}},
  {approval:{expiresAt:t}}, {approval:{mainProof:h('1')}}, {mainChanges:2},
  {state:{activeWriters:1}}, {state:{activeScheduledWork:1}}, {state:{writerGate:'OPEN'}},
  {state:{operationsSettled:false}}, {state:{editor:stage}}, {state:{versionNumber:999}},
  {state:{published:{...oldPub,manifest:p.editorManifest}}}, {state:{projectProof:h('9')}},
  {state:{deploymentProof:h('9')}}, {lease:{editorsExcluded:false}}, {lease:{holderProof:h('9')}},
  {lease:{triggerOwnersVerified:false}}, {lease:{webWritersExcluded:false}}, {lease:{sameServicePaused:false}},
  {lease:{externalWritersExcluded:false}}, {lease:{expiresAt:t+29999}}, {stale:true},
  {backup:{publishedCopyVerified:false}},{backup:{editorCopyVerified:false}},
  {backup:{editor:{...oldHead,manifest:p.publishedManifest}}}
]) {
  const f=fixture(options), result=await f.go();
  assert.equal(result.status,'BLOCKED',JSON.stringify(options));
  assert.deepEqual(f.ops,[],JSON.stringify(options));
  assert.equal(result.productionAuthorized,false);
}
for(const options of [{failBefore:'stage#1'},{failAfter:'stage#1'}, {failBefore:'create#1'},
  {failAfter:'create#1'}, {badVersionNumber:true}, {badVersion:{manifest:p.editorManifest}},
  {failBefore:'restore-head#1'}, {failAfter:'restore-head#1'}, {mainChanges:3},
  {failBefore:'activate#1'}, {failAfter:'activate#1'}, {badHealth:true}, {writingHealth:true}]){
  const f=fixture(options), result=await f.go();
  assert.equal(result.status,'SIMULATED_ROLLBACK_VERIFIED',JSON.stringify(options));
  assert.equal(f.live.versionNumber,376);
  assert.deepEqual(f.live.published,oldPub);
  assert.deepEqual(f.live.editor,oldHead);
  assert(f.ops.filter(x=>x==='activate').length<=1);
  assert.equal(result.productionWrites,0);
}
for(const options of [{uncertain:'stage#1'},{uncertain:'activate#1'},{foreign:true},{unknownPointer:true},
  {expireAfterActivation:true},{changeSchedules:true},{badHealth:true,failBefore:'restore-pointer#1'},
  {failBefore:['create#1','restore-head#1']}]) {
  const f=fixture(options), result=await f.go();
  assert.equal(result.status,'ROLLBACK_UNVERIFIED',JSON.stringify(options));
  assert.equal(result.requiresMaintenanceHold,true);
  assert.equal(result.productionAuthorized,false);
  assert(f.ops.filter(x=>x==='activate').length<=1);
  assert(f.ops.filter(x=>x==='restore-pointer').length<=1);
  if(options.foreign)assert.equal(f.live.editor.sourceBlob,h('0'));
}
console.log('PC_RECEIPT_MANUAL_CUTOVER_ISOLATED_PASS safe order, blocked preflight, split rollback, lost response and maintenance hold');
