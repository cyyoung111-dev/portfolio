import {stageSnapshotOperatingRelease} from './stage-snapshot-operating-release.mjs';
import {advanceSnapshotSession} from './snapshot-maintenance-session.mjs';
import {createHash} from 'node:crypto';
import {openSnapshotOwnerJournals} from './snapshot-session-journal.mjs';
import {bindSnapshotOwnerProofRuntime,createSnapshotOwnerProofVerifier} from './snapshot-owner-drive-proof.mjs';

const normalized=files=>files.map(({name,type,source})=>({name,type,source})).sort((a,b)=>a.name.localeCompare(b.name));
const digest=files=>createHash('sha256').update(JSON.stringify(normalized(files))).digest('hex');
const ident=/^[a-zA-Z0-9_-]{15,180}$/;

// Production bridge for the two code-lifecycle steps. All routing and file
// operations remain in the independently verified owner runtime.
export function createSnapshotReleasePort({window,release,runtime,
  statusMarker,runStage=stageSnapshotOperatingRelease}={}){
 const {projectId,deploymentId,plan,previous,token,readFence,journal,fetchImpl=fetch}=release??{};
 if(![window,projectId,deploymentId].every(v=>typeof v==='string'&&ident.test(v))||
    !/^[a-f0-9]{64}$/.test(plan?.serverSha??'')||!Number.isSafeInteger(previous?.version)||
    typeof token!=='string'||!token||
    ![runtime?.observe,runtime?.execute,statusMarker?.read,statusMarker?.put,readFence,journal?.read].every(v=>typeof v==='function'))
  throw Error('SNAPSHOT_RELEASE_PORT_BINDING');
 const lifecycle=step=>step==='STAGE'||step==='ROLLBACK_STAGE';
 const root='https://script.googleapis.com/v1/projects/'+projectId+'/';
 const baseline=[digest(previous.editor),digest(previous.published)];
 const candidate=[digest(plan.forEditor),digest(plan.forVersioned)];
 async function get(path){
  const r=await fetchImpl(root+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{authorization:'Bearer '+token,accept:'application/json'}});
  if(!r.ok)throw Error('SNAPSHOT_RELEASE_PORT_READ_DENIED');
  return r.json();
 }
 function verifiedRequest({binding,window:w}){
  if(w!==window||!/^[a-f0-9]{64}$/.test(binding??''))throw Error('SNAPSHOT_RELEASE_PORT_WINDOW_MISMATCH');
 }
 async function readPair(version){
  const dep='deployments/'+deploymentId;
  const verify=d=>{
    const c=d?.deploymentConfig;
    if(d?.deploymentId!==deploymentId||c?.scriptId!==projectId||c.versionNumber!==version||
       c.manifestFileName!=='appsscript'||d.entryPoints?.length!==1||d.entryPoints[0].entryPointType!=='WEB_APP')
      throw Error('SNAPSHOT_RELEASE_PORT_POINTER_DRIFT');
    return c;
  };
  const before=verify(await get(dep));
  const [head,published]=await Promise.all([get('content'),get('content?versionNumber='+version)]);
  if(head.scriptId!==projectId||published.scriptId!==projectId||
     JSON.stringify(before)!==JSON.stringify(verify(await get(dep))))
    throw Error('SNAPSHOT_RELEASE_PORT_PAIR_DRIFT');
  const expected=version===previous.version?baseline:candidate;
  return digest(head.files)===expected[0]&&digest(published.files)===expected[1];
 }
 const pairConfirmed=async version=>{try{return await readPair(version);}catch{return false;}};
 function stagedFor(binding,stage){return binding+':'+stage;}
 return {
  async observe(v){
   verifiedRequest(v);
   const e=await runtime.observe(v);
   if(!e||e.project!==projectId||e.deployment!==deploymentId||e.binding!==v.binding||e.window!==window)
      throw Error('SNAPSHOT_RELEASE_PORT_RUNTIME_MISMATCH');
   if(!lifecycle(v.step)&&v.step!=='RECOVER_LEGACY')return e;
   const s=await statusMarker.read(stagedFor(v.binding,'STAGE'));
   const r=await statusMarker.read(stagedFor(v.binding,'ROLLBACK_STAGE'));
   if(v.step==='RECOVER_LEGACY'){
    // An unacknowledged prior deployment never gives authority to reopen.
    return {...e,legacyDeploymentAndEditorVerified:await pairConfirmed(previous.version)};
   }
   const staged=s?.sourceSha===plan.serverSha&&Number.isSafeInteger(s.version)&&s.version>previous.version;
   if(v.expectedOp&&v.step==='STAGE'&&staged&&s.op===v.expectedOp&&!r&&await pairConfirmed(s.version))
    return {...e,op:s.op,receiptSettled:true,sourceSha:plan.serverSha,sameReleaseOnEditAndWeb:true};
   if(v.expectedOp&&v.step==='ROLLBACK_STAGE'&&r?.op===v.expectedOp&&r.sourceSha===plan.serverSha&&
      r.version===previous.version&&await pairConfirmed(previous.version))
    return {...e,op:r.op,receiptSettled:true,legacyReleaseRestored:true,legacyDeploymentAndEditorVerified:true};
   if(v.expectedOp)return {...e,receiptSettled:false};
   if(v.step==='ROLLBACK_STAGE'&&staged&&!r&&await pairConfirmed(s.version))
    return {...e,releaseRollbackReady:true,sourceSha:plan.serverSha,sameReleaseOnEditAndWeb:true};
   return {...e,releaseRollbackReady:false};
  },
  async execute(v){
   verifiedRequest(v);
   if(v.step==='RECOVER_LEGACY'&&!await readPair(previous.version))
      throw Error('SNAPSHOT_RELEASE_PORT_RECOVERY_PAIR_UNVERIFIED');
   if(!lifecycle(v.step))return runtime.execute(v);
   if(!/^[a-f0-9]{64}$/.test(v.op??''))throw Error('SNAPSHOT_RELEASE_PORT_OP');
   const k=stagedFor(v.binding,v.step);
   if(await statusMarker.read(k))throw Error('SNAPSHOT_RELEASE_PORT_ALREADY_RECORDED');
   const prior=v.step==='ROLLBACK_STAGE'?await statusMarker.read(stagedFor(v.binding,'STAGE')):null;
   if(v.step==='ROLLBACK_STAGE'&&(prior?.sourceSha!==plan.serverSha||!Number.isSafeInteger(prior?.version)||prior.version<=previous.version))
     throw Error('SNAPSHOT_RELEASE_PORT_STAGED_VERSION_MISSING');
   const out=await runStage({...release,rollbackVersion:prior?.version??null});
   if(out?.status!==(prior?'ROLLBACK_LEGACY_CONFIRMED':'STAGED_LEGACY_CONFIRMED')||
      out.financialWrites!==0||out.promoted!==false||out.resumed!==false||!Number.isSafeInteger(out.version)||
      (prior?out.version!==previous.version:out.version<=previous.version))
     throw Error('SNAPSHOT_RELEASE_PORT_UNSETTLED');
   const record={op:v.op,version:out.version,sourceSha:plan.serverSha};
   await statusMarker.put(k,record);
   if(JSON.stringify(await statusMarker.read(k))!==JSON.stringify(record))
     throw Error('SNAPSHOT_RELEASE_PORT_RECEIPT_UNVERIFIED');
   return out;
  }
 };
}

export function advanceSnapshotLiveSession({config,journal,release,runtime,statusMarker,clock=Date.now,abort=false}={}){
 if(config?.project!==release?.projectId||config?.deployment!==release?.deploymentId||
    config?.release!==release?.plan?.serverSha)
   throw Error('SNAPSHOT_RELEASE_PORT_SESSION_MISMATCH');
 return advanceSnapshotSession({config,journal,clock,abort,
   live:createSnapshotReleasePort({window:config.window,release,runtime,statusMarker})});
}


// No default runner or secret lookup. Call this only on a protected owner runner
// with a private, durable shared filesystem and real owner-runtime adapters.
export async function advanceSnapshotWithOwnerJournal({
 directory,config,release,runtime,ownerProof,clock=Date.now,abort=false
}={}){
 const {journal,statusMarker,deploymentJournal,unlockChallenge}=await openSnapshotOwnerJournals(directory);
 const verifiedRuntime=bindSnapshotOwnerProofRuntime({runtime,readChallenge:unlockChallenge.read,
  verifyUnlockEnvelope:createSnapshotOwnerProofVerifier({
   publicKey:ownerProof?.publicKey,publicKeySha:ownerProof?.publicKeySha,signer:ownerProof?.signer,
   project:config?.project,deployment:config?.deployment,original:config?.oldStore,dedicated:config?.newStore,clock,
  }),
 });
 return advanceSnapshotLiveSession({
  config,journal,statusMarker,runtime:verifiedRuntime,clock,abort,release:{...release,journal:deploymentJournal},
 });
}
