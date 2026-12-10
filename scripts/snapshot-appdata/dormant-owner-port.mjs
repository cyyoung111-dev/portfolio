// The owner-side runner only. This is not an Actions job or a public route.
// Inputs are independent live provider adapters and a persistent owner journal;
// no diagnostic, test, or timer invokes the write side.
import {createHash} from 'node:crypto';
import {openSnapshotOwnerJournals} from '../snapshot-session-journal.mjs';
import {buildRuntimeWire} from './runtime-wire.mjs';
import {createDormantCodeFence} from './stage-fence.mjs';
import {createAppDataDeploymentHealth} from './operating-health.mjs';
import {stageProtectedAppData,rollbackProtectedAppData,restoreUnpublishedAppDataEditor} from './protected-stage.mjs';

// Same canonical code pair used for the operator's registered recovery receipt.
export function ownerCodePairReceipt(previous){
 const files=list=>list.map(({name,type,source})=>({name,type,source})).sort((a,b)=>a.name.localeCompare(b.name));
 return createHash('sha256').update(JSON.stringify({version:previous.version,editor:files(previous.editor),published:files(previous.published)})).digest('hex');
}
export function assertOwnerCodePairReceipt(previous,fence){
 if(!previous||ownerCodePairReceipt(previous)!==fence?.rollbackPairSha)throw Error('APPDATA_OWNER_CODE_PAIR_NOT_BOUND');
 return previous;
}
export async function openDormantOwnerPort({directory,release,fence,deployToken,statusToken,statusUrl,approval,clock=Date.now}={}){
 if(typeof approval!=='function'||typeof deployToken!=='string'||deployToken.length<12||
   typeof statusToken!=='string'||statusToken.length<12||deployToken===statusToken||!release?.project||!release?.deployment)
   throw Error('APPDATA_OWNER_RELEASE_UNBOUND');
 const {project,deployment}=release;
 const {source}=buildRuntimeWire();
 const {appDataStage:journal,appDataBackup:backup}=await openSnapshotOwnerJournals(directory);
 const backupKey=createHash('sha256').update(JSON.stringify([project,deployment,createHash('sha256').update(source).digest('hex')])).digest('hex');
 const savePrevious=async previous=>{
   assertOwnerCodePairReceipt(previous,await readFence());
   return backup.put(backupKey,previous);
 };
 const readPrevious=()=>backup.read(backupKey);
 async function resolvePrevious(previous){
  const saved=await readPrevious();
  // Previously started operations may have an independently captured pair.
  // The restoration runner still binds that pair to the original journal key.
  if(!saved&&!previous)throw Error('APPDATA_OWNER_BACKUP_MISSING');
  if(saved&&previous)await savePrevious(previous); // verifies equality; never overwrites
  return assertOwnerCodePairReceipt(saved??previous,await readFence());
 }
 const readFence=createDormantCodeFence({...fence,project,deployment,
   sourceSha:createHash('sha256').update(source).digest('hex'),clock});
 const readDeploymentHealth=createAppDataDeploymentHealth({
   url:statusUrl,deployment,token:statusToken,readFenceForAudit:readFence});
 const common={project,deployment,token:deployToken,source,approval,readFence,journal,clock};
 return Object.freeze({
   // Reports observation of the frozen legacy state, never a publish.
   async inspect(){const f=await readFence();return {phase:f.phase,storage:f.storage,archivesPreserved:f.preservedAuditCount,
     readinessVerified:true,serverInstallStarted:false,storageChanged:false};},
   stage:()=>stageProtectedAppData({...common,readDeploymentHealth,savePrevious}),
   restoreUnpublished:async({previous}={})=>restoreUnpublishedAppDataEditor({...common,previous:await resolvePrevious(previous)}),
   rollback:async({previous,stagedVersion}={})=>rollbackProtectedAppData({...common,previous:await resolvePrevious(previous),stagedVersion})
 });
}
