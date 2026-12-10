import test from 'node:test';
import assert from 'node:assert/strict';
import {stageProtectedAppData,rollbackProtectedAppData,restoreUnpublishedAppDataEditor} from './protected-stage.mjs';
const blank=()=>({name:'appsscript',type:'JSON',source:'{}'});
function setup({busy=false,lose=false,inactive=false,loseRollback=false,publishNoAck=false,publishNotApplied=false,rejectAt='',rejectStatus=403,loseRecovery=false,backupFailure=false,backupDrift=false}={}){
 const project='fixture-project-id',deployment='fixture-deployment-id',token='auth-fixture';
 const s=source=>({name:'Code',type:'SERVER_JS',source});
 const base=[blank(),s('v376')], staging=[blank(),s('v377')];
 const edt=[...staging,{name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'untouched'}];
 const sourceSha='e'.repeat(64);
 let unsafe=false, drift=false, rejected=false;
 let head=base, versions={376:base}, published=376, j,saved;
 const log=[],source='fixture';
 const cfg={scriptId:project,versionNumber:published,manifestFileName:'appsscript'};
 const endpoint='deployments/'+deployment;
 const args={project,deployment,token,source,clock:()=>200,
  readFence:()=>({project,deployment,phase:'DRAINING',storage:'LEGACY',activeAppDataPointer:unsafe,activeWriters:busy?1:0,
     externalWriterExclusion:true,rollbackReady:true,sourceSha,witness:'9'.repeat(64),checkedAt:199,validUntil:2000}),
  approval:key=>({key,project,deployment,sourceSha,id:'a'.repeat(64),scope:'PUBLISH_DORMANT_APPDATA_RELEASE',expiresAt:3000}),
  savePrevious:previous=>{
   assert.equal(log.length,0);assert.equal(j,undefined);
   if(backupFailure)throw Error('BACKUP_FAILED');
   saved=previous;return backupDrift?{...saved,version:375}:saved;
  },
  readDeploymentHealth:()=>({route:'LEGACY',appdataActivated:false,executedSource:inactive?'old':'canonical'}),
  journal:{read:()=>j,cas:(_key,prev,next)=>{if(j!==prev)return false;j=next;return true;}},
  plan:()=>({exactSourceSha:sourceSha,normalizedSourceSha:'canonical',forVersioned:staging,forEditor:edt}),
  fetchImpl:async(url,{method,body})=>{
   const path=url.split('/'+project+'/')[1];const json=obj=>({ok:true,json:()=>obj});
   if(method==='GET'){
    if(path===endpoint)return json({deploymentId:deployment,deploymentConfig:{...cfg,versionNumber:published},entryPoints:[{entryPointType:'WEB_APP'}]});
    return json({scriptId:project,files:path==='content'?(drift?[s('other')]:head):versions[+path.split('=')[1]]});
   }
   log.push([method,path]);
   const step=path===endpoint?'DEPLOYMENT':path==='versions'?'VERSION':
     (head===base?'WEB_CODE':'EDITOR_CODE');
   if(!rejected&&step===rejectAt){rejected=true;return {ok:false,status:rejectStatus};}
   if(path==='content'&&loseRecovery&&j.phase==='PARTIAL_EDITOR_RESTORE_WAIT_ACK')throw Error('RESTORE_ACK_LOST');

   if(path==='content'){head=JSON.parse(body).files;return json({scriptId:project});}
   if(path==='versions'){versions[377]=head;if(lose)throw Error('TRANSPORT_LOST');return json({scriptId:project,versionNumber:377});}
   if(path===endpoint){const next=JSON.parse(body).deploymentConfig.versionNumber;if(next===377&&publishNotApplied)throw Error('PUBLISH_NOT_APPLIED');published=next;if(published===377&&publishNoAck)throw Error('PUBLISH_ACK_LOST');if(published===376&&loseRollback)throw Error('ROLLBACK_ACK_LOST');return json({deploymentId:deployment});}
   throw Error('unexpected');
  }};
 return {go:()=>stageProtectedAppData(args),log,checkpoint:()=>j,
   unsafe:()=>{unsafe=true;},drift:()=>{drift=true;},
   head:()=>head, baseline:base,backup:()=>saved,
   recover:()=>restoreUnpublishedAppDataEditor({...args,previous:{version:376,editor:base,published:base},
     approval:key=>({...args.approval(key),scope:'ROLLBACK_DORMANT_APPDATA_RELEASE'})}),
   rollback:()=>rollbackProtectedAppData({...args,previous:{version:376,editor:base,published:base},stagedVersion:377,
     approval:key=>({...args.approval(key),scope:'ROLLBACK_DORMANT_APPDATA_RELEASE'})})};
}
test('installs only the dormant release, keeping source and version cleanly separate',async()=>{
 const x=setup();assert.deepEqual(await x.go(),{published:true,version:377,storageChanged:false,financialWrites:0,automaticSaveVerified:false});
 assert.equal(x.log.length,4);assert.equal(x.checkpoint().phase,'STAGED_LEGACY_CONFIRMED');
 assert.equal(x.backup().version,376);assert.deepEqual(x.backup().editor,x.baseline);
});
test('active writer blocks every publish step',async()=>{
 const x=setup({busy:true});await assert.rejects(x.go,/FENCE_UNVERIFIED/);assert.deepEqual(x.log,[]);
});
test('lost version capture response never retries or reopens the gate',async()=>{
 const x=setup({lose:true});await assert.rejects(x.go,/TRANSPORT_LOST/);
 assert.equal(x.checkpoint().phase,'VERSION_WAIT_ACK');await assert.rejects(x.go,/PRIOR_ATTEMPT_REQUIRES_READBACK/);assert.equal(x.log.length,2);
});
test('execution of old code never becomes a successful publication receipt',async()=>{
 const x=setup({inactive:true});await assert.rejects(x.go,/RUNTIME_UNVERIFIED/);assert.equal(x.checkpoint().phase,'DEPLOYMENT_WAIT_ACK');
});

test('verified rollback restores the old editor and deployment, never the data pointer or save gate',async()=>{
 const x=setup();await x.go();assert.deepEqual(await x.rollback(),{restored:true,version:376,storageChanged:false,resumed:false,financialWrites:0});
 assert.equal(x.checkpoint().phase,'ROLLED_BACK_LEGACY_CONFIRMED');
 assert.deepEqual(x.log.slice(4),[['PUT','deployments/fixture-deployment-id'],['PUT','content']]);
});
test('an active AppData pointer or unexpected editor blocks rollback without mutation',async()=>{
 for(const flag of ['drift','unsafe']){
   const x=setup();await x.go();x[flag]();
   await assert.rejects(x.rollback,/APPDATA_ROLLBACK_/);assert.equal(x.log.length,4);
 }
});
test('after loss of rollback acknowledgment, no replay or reopening is allowed',async()=>{
 const x=setup({loseRollback:true});await x.go();
 await assert.rejects(x.rollback,/ROLLBACK_ACK_LOST/);
 assert.equal(x.checkpoint().phase,'ROLLBACK_DEPLOYMENT_WAIT_ACK');
 await assert.rejects(x.rollback,/APPDATA_ROLLBACK_STAGE_UNSETTLED/);assert.equal(x.log.length,5);
});

test('uncertain publish is restored only after exact independent staged pair readback',async()=>{
 const wrote=setup({publishNoAck:true});
 await assert.rejects(wrote.go(),/PUBLISH_ACK_LOST/);
 assert.equal(wrote.checkpoint().phase,'DEPLOYMENT_WAIT_ACK');
 assert.equal((await wrote.rollback()).version,376);
 const didNot=setup({publishNotApplied:true});
 await assert.rejects(didNot.go(),/PUBLISH_NOT_APPLIED/);
 await assert.rejects(didNot.rollback(),/APPDATA_ROLLBACK_POINTER_DRIFT/);
 assert.equal(didNot.log.length,4);
});


test('restores and verifies untouched published v376 at all definitive prepublication rejection boundaries',async()=>{
 for(const [index,step] of ['WEB_CODE','VERSION','EDITOR_CODE','DEPLOYMENT'].entries()){
   const x=setup({rejectAt:step});
   await assert.rejects(x.go,/API_FAILED_403/);
   assert.equal(x.checkpoint().phase,step+'_REJECTED');
   assert.deepEqual(await x.recover(),{restored:true,version:376,storageChanged:false,resumed:false,financialWrites:0});
   assert.equal(x.checkpoint().phase,'PARTIAL_EDITOR_RESTORED');
   assert.deepEqual(x.head(),x.baseline);
   assert.equal(x.log.length,index+1+(index>0?1:0));
   if(index>0)assert.deepEqual(x.log.at(-1),['PUT','content']);
 }
});
test('provider timeout or 5xx does not become a terminal rejection even with an old published pointer',async()=>{
 for(const spec of [{lose:true},{rejectAt:'VERSION',rejectStatus:503},{rejectAt:'VERSION',rejectStatus:429}]){
   const x=setup(spec);await assert.rejects(x.go);
   assert.equal(x.checkpoint().phase,'VERSION_WAIT_ACK');
   await assert.rejects(x.recover(),/REJECTION_UNVERIFIED/);assert.equal(x.log.length,2);
 }
});
test('unexpected editor or a newly active AppData pointer prevents all partial restore writes',async()=>{
 for(const fn of ['drift','unsafe']){
  const x=setup({rejectAt:'VERSION'});await assert.rejects(x.go);x[fn]();
  await assert.rejects(x.recover(),/EDITOR_DRIFT|RESTORE_FENCE/);assert.equal(x.log.length,2);
 }
});
test('lost editor restoration acknowledgment is not replayed',async()=>{
 const x=setup({rejectAt:'VERSION',loseRecovery:true});await assert.rejects(x.go);
 await assert.rejects(x.recover(),/RESTORE_ACK_LOST/);
 assert.equal(x.checkpoint().phase,'PARTIAL_EDITOR_RESTORE_WAIT_ACK');
 await assert.rejects(x.recover(),/REJECTION_UNVERIFIED/);
 assert.equal(x.log.length,3);
});

test('a failed or mismatched code backup blocks every provider mutation and checkpoint',async()=>{
 for(const spec of [{backupFailure:true},{backupDrift:true}]){
  const x=setup(spec);await assert.rejects(x.go(),/BACKUP_FAILED|BACKUP_UNVERIFIED/);
  assert.deepEqual(x.log,[]);assert.equal(x.checkpoint(),undefined);
 }
});
