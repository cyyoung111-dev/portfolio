import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {createDormantCodeFence} from './stage-fence.mjs';
const keys=generateKeyPairSync('rsa',{modulusLength:2048});
const pk=keys.publicKey.export({type:'spki',format:'pem'});
const signerSha=createHash('sha256').update(keys.publicKey.export({type:'spki',format:'der'})).digest('hex');
const t=1800000000000;
const project='fixture-project-case',deployment='fixture-deployment-case',workbook='fixture-workbook-case',window='fixture-rollout-window',sourceSha='a'.repeat(64);
const legacyDataSha='b'.repeat(64),rollbackPairSha='c'.repeat(64),expiredAuditSha='d'.repeat(64);
function rig(opts={}){
 let now=t, count=0;
 const v={scope:'DORMANT_CODE_ONLY',project,deployment,workbook,window,sourceSha,legacyDataSha,rollbackPairSha,expiredAuditSha,
  expiredAuditCount:90,lockedAt:t-400,barrierAt:t-300,issuedAt:t-200,validUntil:t+40000,workbookVersion:'12345',...opts.witness};
 const env=()=>{
   let b=Buffer.from(JSON.stringify(v));return {payload:b.toString('base64url'),
     signature:sign('sha256',opts.tamper?Buffer.from('different'):b,keys.privateKey).toString('base64url')};
 };
 const lock=()=>({source:'DRIVE_FILES_GET',fileId:workbook,readOnly:true,restrictionTime:v.lockedAt,
   version:opts.driveDrift&&++count>1?'12346':'12345',checkedAt:now});
 return {go:createDormantCodeFence({project,deployment,workbook,window,sourceSha,signerKey:pk,signerSha,
   readSignedWindow:env,readDriveLock:lock,
   readProcessState:()=>({source:'APPS_SCRIPT_PROCESS_LIST',project,allProjectExecutions:true,paginationComplete:true,unsettled:0,checkedAt:now,...opts.run}),
   readGate:()=>({project,deployment,phase:'DRAINING',barrierAt:v.barrierAt,storage:'LEGACY',activeAppDataPointer:false,activeWriters:0,
     expiredAuditSha,expiredAuditCount:90,currentRollbackPairSha:rollbackPairSha,recoveryPreimageSha:legacyDataSha,checkedAt:now,...opts.gate}),
   clock:()=>now}),tick:()=>{now+=41000;},change:()=>{v.validUntil++;}};
}
test('permits only a dormant code observation while retaining the full audit',async()=>{
 const x=await rig().go();
 assert.equal(x.preservedAuditCount,90);assert.equal(x.phase,'DRAINING');
 assert.equal(x.storageActivationAuthorized,false);
});
test('rejects a stale or invalid owner signature or wrong source and intent',async()=>{
 for(const a of [{tamper:true},{witness:{validUntil:t-1}},{witness:{sourceSha:'f'.repeat(64)}},{witness:{scope:'CUTOVER'}}])
   await assert.rejects(rig(a).go,/APPDATA_CODE_FENCE_/);
});
test('any lock change, pagination gap, new writer or pointer change blocks',async()=>{
 for(const a of [{driveDrift:true},{run:{paginationComplete:false}},{run:{unsettled:1}},
  {gate:{activeWriters:1}},{gate:{activeAppDataPointer:true}},{gate:{expiredAuditCount:0}},{gate:{currentRollbackPairSha:'f'.repeat(64)}}])
   await assert.rejects(rig(a).go,/APPDATA_CODE_FENCE_/);
});
test('rejects substituting a different window witness mid-operation',async()=>{
 const f=rig();await f.go();f.change();await assert.rejects(f.go,/WINDOW_CHANGED/);
});
