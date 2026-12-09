import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {advanceSnapshotLiveSession,advanceSnapshotWithOwnerJournal,createSnapshotReleasePort} from './snapshot-release-port.mjs';
import {bindSnapshotSession} from './snapshot-maintenance-session.mjs';
import {openSnapshotOwnerJournals} from './snapshot-session-journal.mjs';

const win='fixture-window-staging', projectId='fixture-apps-script-project', deploymentId='fixture-deployment-id';
const binding='a'.repeat(64), sourceSha=createHash('sha256').update('new').digest('hex'), now=2e12;
const files=(source,manifest)=>[{name:'Code',type:'SERVER_JS',source},{name:'appsscript',type:'JSON',source:manifest}];
const previous={version:376,editor:files('old','{"v4":true}'),published:files('old','{}')};
const plan={baseVersion:376,serverSha:sourceSha,requiresMaintenance:true,forEditor:files('new','{"v4":true}'),forVersioned:files('new','{}')};
const map=()=>{const m=new Map();return {read:k=>m.get(k),put:(k,v)=>m.set(k,v),
 compareAndSet:(k,prev,next)=>{if(JSON.stringify(m.get(k))!==JSON.stringify(prev))return false;m.set(k,next);return true;}}};
let active=376,editor=previous.editor,immutable={376:previous.published},financeOps=0,mutations=[];
const release={projectId,deploymentId,plan,previous,token:'fixture-token',clock:()=>now,journal:map(),
 readFence:()=>({window:win,projectId,deploymentId,candidateSha:sourceSha,mode:'DRAINING',activeWriters:0,
 filesLocked:true,dataVerified:true,legacyPointer:true,checkedAt:now,validUntil:now+60000}),
 fetchImpl:async(url,{method,body})=>{
  const p=url.split('/'+projectId+'/')[1], payload=body?JSON.parse(body):null, dep='deployments/'+deploymentId;
  const configuration=()=>({scriptId:projectId,versionNumber:active,manifestFileName:'appsscript',description:'pinned'});
  const ok=x=>({ok:true,json:async()=>structuredClone(x)});
  if(method==='GET'){
   if(p===dep)return ok({deploymentId,deploymentConfig:configuration(),entryPoints:[{entryPointType:'WEB_APP'}]});
   if(p==='content')return ok({scriptId:projectId,files:editor});
   return ok({scriptId:projectId,files:immutable[Number(p.split('=')[1])]});
  }
  mutations.push(p);
  if(p==='content'){editor=payload.files;return ok({scriptId:projectId});}
  if(p==='versions'){immutable[377]=editor;return ok({versionNumber:377,scriptId:projectId});}
  assert.equal(p,dep);active=payload.deploymentConfig.versionNumber;return ok({deploymentId});
 }};
const live={observe:()=>({project:projectId,deployment:deploymentId,window:win,binding,at:now}),
 execute:()=>{financeOps++}};
const port=createSnapshotReleasePort({window:win,release,runtime:live,statusMarker:map()});
const cmd=(step,op='b'.repeat(64))=>({step,binding,window:win,op});
assert.equal((await port.observe(cmd('RECOVER_LEGACY'))).legacyDeploymentAndEditorVerified,true);
await port.execute(cmd('STAGE'));
assert.equal(active,377);
assert.equal((await port.observe({...cmd('STAGE'),expectedOp:'b'.repeat(64)})).sameReleaseOnEditAndWeb,true);
assert.equal((await port.observe(cmd('RECOVER_LEGACY'))).legacyDeploymentAndEditorVerified,false);
await assert.rejects(()=>port.execute(cmd('RECOVER_LEGACY')),/POINTER_DRIFT/);
assert.equal((await port.observe(cmd('ROLLBACK_STAGE'))).releaseRollbackReady,true);
await port.execute(cmd('ROLLBACK_STAGE','c'.repeat(64)));
assert.equal(active,376);
assert.equal((await port.observe({...cmd('ROLLBACK_STAGE'),expectedOp:'c'.repeat(64)})).legacyReleaseRestored,true);
assert.equal((await port.observe({...cmd('ROLLBACK_STAGE'),expectedOp:'d'.repeat(64)})).receiptSettled,false);
assert.equal((await port.observe(cmd('RECOVER_LEGACY'))).legacyDeploymentAndEditorVerified,true);
await assert.rejects(()=>port.execute({...cmd('STAGE'),window:'wrong-window'}),/MISMATCH/);
assert.equal(financeOps,0);
assert.equal(mutations.length,6);
console.log('paired live provider transport fixture passed: 6 code mutations simulated, 0 financial operations');

// Exercise the session + real code transport together. The only simulated
// services are Apps Script HTTP, durable records and the owner's storage port.
const c={window:win,project:projectId,deployment:deploymentId,oldStore:'fixture-original-store',
 newStore:'fixture-target-store',backup:'fixture-backup-store',generation:0,rows:283,source:'b'.repeat(64),
 scope:'c'.repeat(64),data:'d'.repeat(64),release:sourceSha,approvedAt:now-10000,expiresAt:now+60000};
let paused=false,lastOp=null,stableOriginal=true;
const transitions=[];
const signer='fixture-private-locked-metadata',nonce='e'.repeat(64);
const keys=generateKeyPairSync('rsa',{modulusLength:2048});
let supplyProof=true;
const ownerProof={signer,publicKey:keys.publicKey.export({type:'spki',format:'pem'}),
 publicKeySha:createHash('sha256').update(keys.publicKey.export({type:'spki',format:'der'})).digest('hex')};
const owner={
 observe:v=>{
  const e={window:win,project:projectId,deployment:deploymentId,binding:bindSnapshotSession(c),at:now,
  op:lastOp,receiptSettled:lastOp===v.expectedOp,store:c.oldStore,generation:0,gate:paused?'DRAINING':'OPEN',
  barrierAt:now-9000,unlockReceipt:{source:'DRIVE_FILES_GET',window:c.window,actionAt:now-6000,
   samples:[now-4500,now-3000].map(at=>({at,files:[c.oldStore,c.newStore].map(id=>({id,locked:false,lockedAt:null,canModifyContent:true}))}))},
  activeWriters:0,pauseAccepted:paused,drainVerified:paused,approvalCurrent:true,exclusiveLeaseHeld:true,
  singleOperatingDeployment:true,pauseControlReady:true,recoveryControlReady:true,noticeControlReady:true,
  recoveryBackupReadback:true,bothFilesLocked:true,sourceAndBackupMatched:true,storageReleaseReady:true,
  noticeShowsPaused:paused,noticeShowsReopened:!paused,recoveryLeaseHeld:true,exactPreimageTwice:stableOriginal,
  noPromotionIntent:true,noCapabilityIssued:true,bothLocksCanBeRestored:true,preimageSha:c.source,
  originalIntact:stableOriginal,rollbackConfirmed:!paused
  };
  if(v.step==='RECOVER_LEGACY'&&supplyProof){
   const receipt=e.unlockReceipt;
   const payload=Buffer.from(JSON.stringify({schema:1,signer,project:projectId,deployment:deploymentId,
    window:win,binding:e.binding,nonce,observedFor:v.step,receipt})).toString('base64url');
   e.unlockEnvelope={payload,signature:sign('RSA-SHA256',Buffer.from('snapshot-drive-unlock-v1.'+payload),keys.privateKey).toString('base64url')};
  }
  return e;
 },
 execute:v=>{transitions.push(v.step);lastOp=v.op;
  if(v.step==='PAUSE')paused=true;
  else if(v.step==='RECOVER_LEGACY'){assert.equal(active,376);assert.deepEqual(editor,previous.editor);paused=false;}
  else throw Error('UNEXPECTED_FINANCE_ACTION');
 }};
let transaction;
const sessionJournal={read:()=>structuredClone(transaction),compareAndSet:(_,revision,entry)=>{
 if((transaction?.rev??0)!==revision)return false;
 transaction=structuredClone(entry);return true;
}};
const root=process.platform==='win32'?null:await mkdtemp(join(tmpdir(),'snapshot-integrated-fixture-'));
try {
const statusFallback=map(),deploymentFallback=map();
const run=(extra={})=>root
 ?advanceSnapshotWithOwnerJournal({directory:root,config:c,runtime:owner,release,ownerProof,clock:()=>now,...extra})
 :advanceSnapshotLiveSession({config:c,journal:sessionJournal,statusMarker:statusFallback,
   runtime:owner,release:{...release,journal:deploymentFallback},clock:()=>now,...extra});
assert.equal((await run()).step,'PAUSE');
assert.equal((await run()).step,'STAGE');
assert.equal(active,377);
assert.equal((await run({abort:true})).step,'ROLLBACK_STAGE');
assert.equal(active,376);assert.equal(paused,true);
stableOriginal=false;
assert.deepEqual(await run(),{status:'PRECONDITION_MISSING',step:'RECOVER_LEGACY'});
stableOriginal=true;
if(root){
 const {unlockChallenge}=await openSnapshotOwnerJournals(root);
 const input={step:'RECOVER_LEGACY',window:win,binding:bindSnapshotSession(c),nonce};
 assert.deepEqual(await run(),{status:'PRECONDITION_MISSING',step:'RECOVER_LEGACY'});
 assert.equal(await unlockChallenge.prepare({...input,preparedAt:now-7000}),true);
 assert.deepEqual(await run(),{status:'PRECONDITION_MISSING',step:'RECOVER_LEGACY'});
 assert.equal(await (await openSnapshotOwnerJournals(root)).unlockChallenge.observeAction({
  ...input,actionAt:now-6000,actionDigest:'9'.repeat(64)}),true);
 supplyProof=false;
 assert.deepEqual(await run(),{status:'PRECONDITION_MISSING',step:'RECOVER_LEGACY'});
 supplyProof=true;
}
assert.deepEqual(await run(),{status:'ABORTED_LEGACY_RESUMED',step:'RECOVER_LEGACY'});
assert.equal(paused,false);assert.deepEqual(transitions,['PAUSE','RECOVER_LEGACY']);
console.log('integrated stage → exact release rollback → legacy reopen verified in isolation');

} finally { if(root)await rm(root,{recursive:true,force:true}); }

