import test from 'node:test';
import assert from 'node:assert/strict';
import {stageProtectedAppData} from './protected-stage.mjs';
const blank=()=>({name:'appsscript',type:'JSON',source:'{}'});
function setup({busy=false,lose=false,inactive=false}={}){
 const project='fixture-project-id',deployment='fixture-deployment-id',token='auth-fixture';
 const s=source=>({name:'Code',type:'SERVER_JS',source});
 const base=[blank(),s('v376')], staging=[blank(),s('v377')];
 const edt=[...staging,{name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:'untouched'}];
 const sourceSha='e'.repeat(64);
 let head=base, versions={376:base}, published=376, j;
 const log=[],source='fixture';
 const cfg={scriptId:project,versionNumber:published,manifestFileName:'appsscript'};
 const endpoint='deployments/'+deployment;
 const args={project,deployment,token,source,clock:()=>200,
  readFence:()=>({project,deployment,phase:'DRAINING',storage:'LEGACY',activeAppDataPointer:false,activeWriters:busy?1:0,
     externalWriterExclusion:true,rollbackReady:true,sourceSha,witness:'9'.repeat(64),checkedAt:199,validUntil:2000}),
  approval:key=>({key,project,deployment,sourceSha,id:'a'.repeat(64),scope:'PUBLISH_DORMANT_APPDATA_RELEASE',expiresAt:3000}),
  readDeploymentHealth:()=>({route:'LEGACY',appdataActivated:false,executedSource:inactive?'old':'canonical'}),
  journal:{read:()=>j,cas:(_key,prev,next)=>{if(j!==prev)return false;j=next;return true;}},
  plan:()=>({exactSourceSha:sourceSha,normalizedSourceSha:'canonical',forVersioned:staging,forEditor:edt}),
  fetchImpl:async(url,{method,body})=>{
   const path=url.split('/'+project+'/')[1];const json=obj=>({ok:true,json:()=>obj});
   if(method==='GET'){
    if(path===endpoint)return json({deploymentId:deployment,deploymentConfig:{...cfg,versionNumber:published},entryPoints:[{entryPointType:'WEB_APP'}]});
    return json({scriptId:project,files:path==='content'?head:versions[+path.split('=')[1]]});
   }
   log.push([method,path]);
   if(path==='content'){head=JSON.parse(body).files;return json({scriptId:project});}
   if(path==='versions'){versions[377]=head;if(lose)throw Error('TRANSPORT_LOST');return json({scriptId:project,versionNumber:377});}
   if(path===endpoint){published=JSON.parse(body).deploymentConfig.versionNumber;return json({deploymentId:deployment});}
   throw Error('unexpected');
  }};
 return {go:()=>stageProtectedAppData(args),log,checkpoint:()=>j};
}
test('installs only the dormant release, keeping source and version cleanly separate',async()=>{
 const x=setup();assert.deepEqual(await x.go(),{published:true,version:377,storageChanged:false,financialWrites:0,automaticSaveVerified:false});
 assert.equal(x.log.length,4);assert.equal(x.checkpoint().phase,'STAGED_LEGACY_CONFIRMED');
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
