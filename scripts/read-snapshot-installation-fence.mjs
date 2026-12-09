import assert from 'node:assert/strict';
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
// The only installation precondition not established by CI. Read exact Drive
// files from the provider, and correlate their same lock interval with an
// authenticated gate reading and the current activation setting. No writes.
export function createSnapshotInstallationFence({
 projectId,deploymentId,window,activeFile,candidateFile,candidateSha,validUntil,
 driveToken,readLiveGate,readWindowRecord,clock=Date.now,fetchImpl=fetch
}={}){
 assert.ok([projectId,deploymentId,window,activeFile,candidateFile].every(id));
 assert.notEqual(activeFile,candidateFile);
 assert.ok(sha(candidateSha)&&Number.isSafeInteger(validUntil));
 assert.ok(typeof driveToken==='string'&&driveToken.length>0&&
  typeof readLiveGate==='function'&&typeof readWindowRecord==='function');
 async function lockOf(file){
  const request=new URL('https://www.googleapis.com/drive/v3/files/'+file);
  request.searchParams.set('fields','id,trashed,contentRestrictions(readOnly,restrictionTime)');
  const res=await fetchImpl(request.href,{method:'GET',redirect:'error',signal:AbortSignal.timeout(5000),
    headers:{authorization:'Bearer '+driveToken,accept:'application/json'}});
  if(!res.ok)throw Error('SNAPSHOT_DRIVE_LOCK_READ_DENIED');
  const out=await res.json();
  const locks=out.contentRestrictions;
  if(out.id!==file||out.trashed||!Array.isArray(locks)||locks.length!==1||locks[0].readOnly!==true)
    throw Error('SNAPSHOT_DRIVE_FILE_NOT_LOCKED');
  const time=Date.parse(locks[0].restrictionTime);
  if(!Number.isSafeInteger(time))throw Error('SNAPSHOT_DRIVE_LOCK_TIME_UNKNOWN');
  return time;
 }
 return async function readFence(){
  const start=clock();
  const [gate,work,activeAt,candidateAt]=await Promise.all([
   readLiveGate(),readWindowRecord(window),lockOf(activeFile),lockOf(candidateFile)]);
  const now=clock();
  if(now>=validUntil||now-start>12000||!gate||!work||gate.projectId!==projectId||
     gate.deploymentId!==deploymentId||gate.mode!=='DRAINING'||gate.activeWriters!==0||
     !Number.isSafeInteger(gate.barrierAt)||gate.barrierAt>now||
     !Number.isSafeInteger(gate.checkedAt)||now-gate.checkedAt>10000||gate.checkedAt>now||
     work.window!==window||work.projectId!==projectId||work.deploymentId!==deploymentId||
     work.candidateSha!==candidateSha||work.legacyPointer!==true||
     work.activeFile!==activeFile||work.candidateFile!==candidateFile||
     work.activeLockAt!==activeAt||work.candidateLockAt!==candidateAt||
     !Number.isSafeInteger(work.windowOpenedAt)||work.windowOpenedAt>gate.barrierAt||
     // External writers may have to be blocked BEFORE the application gate
     // can begin. The same provider lock must still be present, and neither
     // lock may have been inherited from an earlier maintenance window.
     Math.min(activeAt,candidateAt)<work.windowOpenedAt||Math.max(activeAt,candidateAt)>now||
     work.dataVerified!==true||!Number.isSafeInteger(work.checkedAt)||
     work.checkedAt<Math.max(activeAt,candidateAt,gate.barrierAt)||work.checkedAt>now)
   throw Error('SNAPSHOT_LIVE_FENCE_UNVERIFIED');
  return {window,projectId,deploymentId,candidateSha,mode:'DRAINING',activeWriters:0,
   filesLocked:true,dataVerified:true,legacyPointer:true,checkedAt:now,validUntil};
 };
}
export async function checkSnapshotInstallationFence(){
 const ids={projectId:'fixture-project-snapshot',deploymentId:'fixture-deploy-snapshot',window:'fixture-maintenance-window',
  activeFile:'fixture-old-snapshot',candidateFile:'fixture-new-snapshot',candidateSha:'a'.repeat(64)};
 const now=2e12,old=now-30000,locked=now-25000;
 function scenario({gate={},work={},lockedAt=locked,unlocked=false,changedTime=false,permission=false}={}){
  return createSnapshotInstallationFence({...ids,validUntil:now+50000,clock:()=>now,driveToken:'fixture-secret',
   readLiveGate:()=>({...ids,mode:'DRAINING',activeWriters:0,checkedAt:now,barrierAt:old,...gate}),
   readWindowRecord:()=>({...ids,legacyPointer:true,dataVerified:true,checkedAt:now-200,
    activeLockAt:lockedAt,candidateLockAt:lockedAt,windowOpenedAt:now-40000,...work}),
   fetchImpl:async(url,opts)=>{
    assert.equal(opts.method,'GET');
    const u=new URL(url), file=u.pathname.split('/').at(-1);
    assert.equal(u.hostname,'www.googleapis.com');
    assert.ok([ids.activeFile,ids.candidateFile].includes(file));
    return {ok:!permission,json:()=>({id:file,trashed:false,contentRestrictions:[{
       readOnly:!unlocked,restrictionTime:new Date(lockedAt+(changedTime?100:0)).toISOString()}]})};
   }});
 }
 assert.equal((await scenario()()).filesLocked,true);
 assert.equal((await scenario({lockedAt:now-35000})()).filesLocked,true,
   'locks applied before admission closes are permitted within the same window');
 for(const p of [{unlocked:true},{permission:true},{changedTime:true},
  {lockedAt:now-41000},{work:{windowOpenedAt:old+1}},{work:{windowOpenedAt:undefined}},
  {work:{dataVerified:true,checkedAt:old-1},lockedAt:old-100},
  {gate:{activeWriters:1}},{gate:{checkedAt:now-30000}},{work:{dataVerified:false}},{work:{legacyPointer:false}}])
   await assert.rejects(scenario(p),/SNAPSHOT_/);
 return {staleDenied:true,unlockedDenied:true,providerWrites:0};
}


// Read both expected files twice, strictly after the actual unlock action.
// Never turn a UI acknowledgement, a partial result, or a prior window into
// authority to reopen. Caller persists the unlock action timestamp beforehand.
export function createSnapshotUnlockReader({
 activeFile,candidateFile,window,driveToken,clock=Date.now,fetchImpl=fetch,
 wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
}={}){
 if(![activeFile,candidateFile,window].every(id)||activeFile===candidateFile||
    typeof driveToken!=='string'||!driveToken)throw Error('SNAPSHOT_UNLOCK_READER_BINDING');
 async function sample(){
  const began=clock();
  const files=await Promise.all([activeFile,candidateFile].map(async file=>{
   const uri=new URL('https://www.googleapis.com/drive/v3/files/'+file);
   uri.searchParams.set('fields','id,trashed,contentRestrictions(readOnly,restrictionTime),capabilities(canModifyContent)');
   const result=await fetchImpl(uri,{method:'GET',redirect:'error',cache:'no-store',
    headers:{authorization:'Bearer '+driveToken,accept:'application/json'},signal:AbortSignal.timeout(4500)});
   if(!result.ok)throw Error('SNAPSHOT_UNLOCK_PROVIDER_DENIED');
   const o=await result.json(), rs=o?.contentRestrictions??[];
   if(o?.id!==file||o.trashed===true||o.capabilities?.canModifyContent!==true||
      !Array.isArray(rs)||rs.some(x=>x?.readOnly!==false))
    throw Error('SNAPSHOT_UNLOCK_NOT_SETTLED');
   return {id:file,locked:false,lockedAt:null,canModifyContent:true};
  }));
  const at=clock();
  if(at<began||at-began>5000)throw Error('SNAPSHOT_UNLOCK_STALE');
  return {at,files};
 }
 return async function readUnlock({actionAt,expectedWindow}={}){
  if(expectedWindow!==window||!Number.isSafeInteger(actionAt)||actionAt>=clock()||clock()-actionAt>30000)
   throw Error('SNAPSHOT_UNLOCK_WINDOW');
  const first=await sample();
  await wait(1250);
  const last=await sample();
  if(last.at-first.at<1000||last.at-actionAt>30000)throw Error('SNAPSHOT_UNLOCK_STALE');
  return {source:'DRIVE_FILES_GET',window,actionAt,samples:[first,last]};
 };
}
