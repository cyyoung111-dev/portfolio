import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {exactSnapshotOwnerOps,snapshotOwnerOpsSha} from './snapshot-storage-cutover-review.mjs';

const makeHash=data=>createHash('sha256').update(data).digest('hex');
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{15,180}$/.test(x);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const normalizeFiles=arr=>arr.map(({name,type,source})=>({name,type,source}))
 .sort((a,b)=>a.name.localeCompare(b.name));
const sameFiles=(a,b)=>same(normalizeFiles(a),normalizeFiles(b));

/** Runs only from the protected release invocation with independent live
 * writer-gate reads. This stages both code surfaces in LEGACY mode. It does
 * not promote storage and cannot resume writes. No default secret lookup. */
export async function stageSnapshotOperatingRelease({
 projectId,deploymentId,token,plan,previous,readFence,journal,rollbackVersion=null,fetchImpl=fetch,clock=Date.now
}={}){
 assert.ok(id(projectId)&&id(deploymentId)&&typeof token==='string'&&token.length>0);
 assert.ok(plan?.requiresMaintenance===true&&sha(plan.serverSha)&&previous?.version===plan.baseVersion);
 assert.ok(typeof readFence==='function'&&typeof journal?.read==='function'&&typeof journal?.put==='function');
 const installedOwner=exactSnapshotOwnerOps(previous.editor);
 assert.equal(exactSnapshotOwnerOps(previous.published),null);
 assert.equal(plan.ownerOpsSha??null,installedOwner?snapshotOwnerOpsSha:null);
 const keyParts=[projectId,deploymentId,plan.serverSha,previous.version];
 if(installedOwner)keyParts.push(snapshotOwnerOpsSha);
 const snapshotKey=makeHash(JSON.stringify(keyParts));
 const baseDigest=makeHash(JSON.stringify([normalizeFiles(previous.editor),normalizeFiles(previous.published)]));
 const serverHash=files=>{
   const f=normalizeFiles(files);
   const owner=exactSnapshotOwnerOps(f);
   assert.equal(owner?.source??null,installedOwner?.source??null);
   assert.equal(f.length,installedOwner?3:2);
   const s=f.find(x=>x.type==='SERVER_JS'&&x!==owner);
   assert.ok(s&&typeof s.source==='string');
   return makeHash(s.source);
 };
 assert.equal(serverHash(plan.forEditor),plan.serverSha);
 assert.equal(serverHash(plan.forVersioned),plan.serverSha);
 function manifest(f){return normalizeFiles(f).find(x=>x.name==='appsscript'&&x.type==='JSON')?.source;}
 assert.equal(manifest(plan.forEditor),manifest(previous.editor));
 assert.equal(manifest(plan.forVersioned),manifest(previous.published));
 const initial=await readFence();
 async function fence() {
   const f=await readFence(), now=clock();
   assert.ok(initial&&id(initial.window)&&f&&f.window===initial.window&&f.projectId===projectId&&f.deploymentId===deploymentId&&
     f.candidateSha===plan.serverSha&&f.mode==='DRAINING'&&f.activeWriters===0&&
     f.filesLocked===true&&f.dataVerified===true&&f.legacyPointer===true&&
     Number.isSafeInteger(f.checkedAt)&&now-f.checkedAt>=0&&now-f.checkedAt<=15000&&
     Number.isSafeInteger(f.validUntil)&&f.validUntil>now);
 }
 await fence();
 const recorded=await journal.read(snapshotKey);
 if(rollbackVersion===null&&recorded)throw Error('SNAPSHOT_STAGE_ATTEMPT_ALREADY_RECORDED');
 if(rollbackVersion!==null&&(!Number.isSafeInteger(rollbackVersion)||rollbackVersion<=previous.version||
    typeof journal.compareAndSet!=='function'||!same(recorded,{phase:'STAGED_LEGACY_CONFIRMED',
      sourceSha:plan.serverSha,window:initial.window,baseDigest,stageVersion:rollbackVersion})))
   throw Error('SNAPSHOT_ROLLBACK_STAGE_UNVERIFIED');
 const root='https://script.googleapis.com/v1/projects/'+projectId+'/';
 async function api(path,method='GET',body){
   const res=await fetchImpl(root+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),
     headers:{authorization:'Bearer '+token,accept:'application/json',...(body?{'content-type':'application/json'}:{})},
     ...(body?{body:JSON.stringify(body)}:{})});
   if(!res.ok)throw Error('SNAPSHOT_STAGE_API_'+res.status);
   return await res.json();
 }
 const depPath='deployments/'+deploymentId;
 const content=async version=>{
   const out=await api('content'+(version===undefined?'':'?versionNumber='+version));
   assert.equal(out.scriptId,projectId);return out.files;
 };
 const pointer=async version=>{
   const v=await api(depPath),c=v.deploymentConfig;
   assert.equal(v.deploymentId,deploymentId);assert.equal(c.scriptId,projectId);
   assert.equal(c.versionNumber,version);assert.equal(c.manifestFileName,'appsscript');
   if(installedOwner)assert.ok(v.entryPoints?.length===1&&v.entryPoints[0].entryPointType==='WEB_APP',
     'SNAPSHOT_STAGE_EDITOR_CONTROLS_REQUIRE_WEB_ONLY_DEPLOYMENT');
   return c;
 };
 let last=recorded;
 async function checkpoint(phase,stageVersion=null){
   const r={phase,sourceSha:plan.serverSha,window:initial.window,
     ...(stageVersion===null?{}:{baseDigest,stageVersion})};
   if(rollbackVersion!==null){
     if(await journal.compareAndSet(snapshotKey,last,r)!==true)throw Error('SNAPSHOT_ROLLBACK_JOURNAL_RACE');
   }else await journal.put(snapshotKey,r);
   if(!same(await journal.read(snapshotKey),r))throw Error('SNAPSHOT_STAGE_JOURNAL_NOT_DURABLE');
   last=r;
 }
 async function mutate(phase,path,method,payload){
   await fence();
   await checkpoint(phase+'_WAIT_ACK',rollbackVersion);
   await fence();
   return api(path,method,payload);
 }
 if(rollbackVersion!==null){
   // Only a fully staged release on the still-frozen legacy route can enter
   // this path. This never reopens writes or rolls back a possibly moved file.
   const current=await pointer(rollbackVersion);
   assert.ok(sameFiles(await content(),plan.forEditor));
   assert.ok(sameFiles(await content(rollbackVersion),plan.forVersioned));
   assert.ok(sameFiles(await content(previous.version),previous.published));
   const restored=await mutate('ROLLBACK_WEB',depPath,'PUT',{deploymentConfig:{scriptId:current.scriptId,
     versionNumber:previous.version,manifestFileName:current.manifestFileName,description:current.description??''}});
   assert.equal(restored.deploymentId,deploymentId);
   await pointer(previous.version);
   assert.ok(sameFiles(await content(),plan.forEditor));
   await mutate('ROLLBACK_EDITOR','content','PUT',{files:previous.editor});
   await pointer(previous.version);
   assert.ok(sameFiles(await content(),previous.editor));
   assert.ok(sameFiles(await content(previous.version),previous.published));
   await fence();
   await checkpoint('ROLLBACK_LEGACY_CONFIRMED',rollbackVersion);
   return {status:'ROLLBACK_LEGACY_CONFIRMED',version:previous.version,financialWrites:0,promoted:false,resumed:false};
 }
 const before=await pointer(previous.version);
 assert.ok(sameFiles(await content(),previous.editor));
 assert.ok(sameFiles(await content(previous.version),previous.published));
 // Unknown transport outcomes are never retried or compensated here. The
 // fence stays held; the recorded phase identifies the first state to read.
 await mutate('STAGE_PUBLISHED','content','PUT',{files:plan.forVersioned});
 assert.ok(sameFiles(await content(),plan.forVersioned));
 await pointer(previous.version);
 const captured=await mutate('CAPTURE','versions','POST',{description:'Snapshot storage stage '+snapshotKey.slice(0,16)});
 assert.equal(captured.scriptId,projectId);
 assert.ok(Number.isSafeInteger(captured.versionNumber)&&captured.versionNumber>previous.version);
 const version=captured.versionNumber;
 assert.ok(sameFiles(await content(version),plan.forVersioned));
 await mutate('STAGE_EDITOR','content','PUT',{files:plan.forEditor});
 assert.ok(sameFiles(await content(),plan.forEditor));
 await pointer(previous.version);
 const response=await mutate('POINT_WEB',depPath,'PUT',{deploymentConfig:{scriptId:before.scriptId,
    versionNumber:version,manifestFileName:before.manifestFileName,description:before.description??''}});
 assert.equal(response.deploymentId,deploymentId);
 await pointer(version);
 assert.ok(sameFiles(await content(),plan.forEditor));
 assert.ok(sameFiles(await content(version),plan.forVersioned));
 await fence();
 await checkpoint('STAGED_LEGACY_CONFIRMED',version);
 return {status:'STAGED_LEGACY_CONFIRMED',version,financialWrites:0,promoted:false,resumed:false};
}

export async function checkStageSnapshotOperatingRelease(ownerSource=null){
 const projectId='fixture-apps-script-project',deploymentId='fixture-existing-deployment';
 const makeFiles=(s,manifest)=>[{name:'appsscript',type:'JSON',source:manifest},{name:'Code',type:'SERVER_JS',source:s}];
 const before={version:376,editor:makeFiles('legacy','{"sheets":"v4"}'),published:makeFiles('legacy','{}')};
 const plan={baseVersion:376,requiresMaintenance:true,serverSha:makeHash('new code'),
   forEditor:makeFiles('new code','{"sheets":"v4"}'),forVersioned:makeFiles('new code','{}')};
 if(ownerSource!==null){
   const helper={name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:ownerSource};
   before.editor.push(helper);
   plan.forEditor.push(helper);plan.forVersioned.push(helper);plan.ownerOpsSha=snapshotOwnerOpsSha;
 }
 const time=2e12;
 function fixture({closed=false,drift=false,lost=false,remoteExecution=false}={}){
  let source=before.editor,head=376,immutable={[376]:before.published};
  let legacyPointer=true,loseRollbackPointer=false,conflict=false;
  const receipts=new Map(),mutations=[];
  const configuration=()=>({scriptId:projectId,versionNumber:head,manifestFileName:'appsscript'});
  const args={projectId,deploymentId,token:'fixture-token',plan,previous:before,clock:()=>time,
    readFence:()=>({window:'fixture-maintenance-window',projectId,deploymentId,mode:'DRAINING',activeWriters:closed?1:0,
      candidateSha:plan.serverSha,filesLocked:true,dataVerified:true,legacyPointer,checkedAt:time,validUntil:time+60000}),
    journal:{read:k=>receipts.get(k),put:(k,v)=>receipts.set(k,v),compareAndSet:(k,expected,next)=>{
      if(conflict||!same(receipts.get(k),expected))return false;
      receipts.set(k,next);return true;
    }},
    fetchImpl:async(url,{method,body})=>{
      assert.ok(url.startsWith('https://script.googleapis.com/v1/projects/'+projectId+'/'));
      const path=url.slice(url.lastIndexOf(projectId)+projectId.length+1), data=body?JSON.parse(body):null;
      const ok=x=>({ok:true,json:()=>x});
      if(method==='GET'){
        if(path.startsWith('deployments/'))return ok({deploymentId,deploymentConfig:configuration(),entryPoints:[{entryPointType:'WEB_APP'},...(remoteExecution?[{entryPointType:'EXECUTION_API'}]:[])]});
        if(path==='content')return ok({scriptId:projectId,files:drift?[]:source});
        return ok({scriptId:projectId,files:immutable[Number(path.split('=')[1])]});
      }
      mutations.push([path,method]);
      if(path==='content'){source=data.files;return ok({scriptId:projectId});}
      if(path==='versions'){immutable[377]=source;if(lost)throw Error('VERSION_CAPTURE_ACK_LOST');
        return ok({scriptId:projectId,versionNumber:377});}
      assert.equal(path,'deployments/'+deploymentId);
      assert.equal(data.deploymentConfig.manifestFileName,'appsscript');
      head=data.deploymentConfig.versionNumber;
      if(head===376&&loseRollbackPointer)throw Error('ROLLBACK_WEB_ACK_LOST');
      return ok({deploymentId});
    }};
  return {args,mutations,receipts,advance:()=>legacyPointer=false,denyClaim:()=>conflict=true,
    loseRollback:()=>loseRollbackPointer=true,getHead:()=>head,getSource:()=>source};
 }
 const good=fixture();
 assert.deepEqual(await stageSnapshotOperatingRelease(good.args),{status:'STAGED_LEGACY_CONFIRMED',version:377,financialWrites:0,promoted:false,resumed:false});
 assert.deepEqual(good.mutations,[['content','PUT'],['versions','POST'],['content','PUT'],['deployments/'+deploymentId,'PUT']]);
 assert.deepEqual(await stageSnapshotOperatingRelease({...good.args,rollbackVersion:377}),
   {status:'ROLLBACK_LEGACY_CONFIRMED',version:376,financialWrites:0,promoted:false,resumed:false});
 assert.deepEqual(good.mutations.slice(4),[['deployments/'+deploymentId,'PUT'],['content','PUT']]);
 assert.equal(good.getHead(),376);assert.ok(sameFiles(good.getSource(),before.editor));
 await assert.rejects(()=>stageSnapshotOperatingRelease({...good.args,rollbackVersion:377}),/ROLLBACK_STAGE_UNVERIFIED/);
 const wrongRollback=fixture();
 await stageSnapshotOperatingRelease(wrongRollback.args);
 await assert.rejects(()=>stageSnapshotOperatingRelease({...wrongRollback.args,rollbackVersion:378}),/ROLLBACK_STAGE_UNVERIFIED/);
 const changedBase={...before,editor:makeFiles('unrelated editor','{"sheets":"v4"}')};
 if(ownerSource!==null)changedBase.editor.push(before.editor[2]);
 await assert.rejects(()=>stageSnapshotOperatingRelease({...wrongRollback.args,previous:changedBase,rollbackVersion:377}),/ROLLBACK_STAGE_UNVERIFIED/);
 wrongRollback.denyClaim();
 await assert.rejects(()=>stageSnapshotOperatingRelease({...wrongRollback.args,rollbackVersion:377}),/ROLLBACK_JOURNAL_RACE/);
 wrongRollback.advance();
 await assert.rejects(()=>stageSnapshotOperatingRelease({...wrongRollback.args,rollbackVersion:377}));
 assert.equal(wrongRollback.mutations.length,4);
 const lostRollback=fixture();
 await stageSnapshotOperatingRelease(lostRollback.args);lostRollback.loseRollback();
 await assert.rejects(()=>stageSnapshotOperatingRelease({...lostRollback.args,rollbackVersion:377}),/ROLLBACK_WEB_ACK_LOST/);
 assert.equal(lostRollback.getHead(),376);
 assert.equal([...lostRollback.receipts.values()][0].phase,'ROLLBACK_WEB_WAIT_ACK');
 await assert.rejects(()=>stageSnapshotOperatingRelease({...lostRollback.args,rollbackVersion:377}),/ROLLBACK_STAGE_UNVERIFIED/);
 assert.equal(lostRollback.mutations.length,5);
 for(const opts of [{closed:true},{drift:true}]){
   const x=fixture(opts);await assert.rejects(()=>stageSnapshotOperatingRelease(x.args));
   assert.equal(x.mutations.length,0);
 }
 if(ownerSource!==null){
   const exposed=fixture({remoteExecution:true});
   await assert.rejects(()=>stageSnapshotOperatingRelease(exposed.args),/WEB_ONLY_DEPLOYMENT/);
   assert.equal(exposed.mutations.length,0);
 }
 const blocked=fixture({lost:true});
 await assert.rejects(()=>stageSnapshotOperatingRelease(blocked.args),/VERSION_CAPTURE_ACK_LOST/);
 assert.equal([...blocked.receipts.values()][0].phase,'CAPTURE_WAIT_ACK');
 await assert.rejects(()=>stageSnapshotOperatingRelease(blocked.args),/ATTEMPT_ALREADY_RECORDED/);
 assert.equal(blocked.mutations.length,2);
 return {fixtureApiWrites:4,productionWrites:0};
}
