import {createHash} from 'node:crypto';

// Deployment-only exclusion proof. These are read-only evidence ports, not
// user-supplied yes/no switches and not authorization to edit a sheet.
const minted=new WeakSet();
const identities=new WeakMap();
export const isPortfolioPublisherFence=(x,{scriptId,deploymentId}={})=>minted.has(x) && identities.get(x).projectDigest===sha(scriptId??null) && identities.get(x).deploymentDigest===sha(deploymentId??null);
const digest=/^[a-f0-9]{64}$/;
const ref=/^[a-f0-9]{40}$/;
const proof=x=>typeof x==='string'&&digest.test(x);
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const reject=()=>{throw Error('PUBLISHER_FENCE_UNVERIFIED');};
function orderedIds(ids){
  if(!Array.isArray(ids)||ids.length===0||ids.length>64||ids.some(x=>!proof(x))||new Set(ids).size!==ids.length)reject();
  return [...ids].sort();
}
const allowed=new Set(['initial','verify-recovery-copy','stage-editor','capture-version',
  'restore-editor','activate','verify-live-read','rollback-pointer']);
const fresh=(at,now)=>Number.isSafeInteger(at)&&at<=now&&now-at<=10000;

export function createPortfolioPublisherFence({binding,clock=Date.now,readBarrier,readInventory,readExecutionLease}={}){
  if(!binding||!ref.test(binding.mainSha??'')||
     ![binding.projectDigest,binding.deploymentDigest,binding.runDigest,binding.ownerDigest,binding.inventoryDigest].every(proof)||
     ![readBarrier,readInventory,readExecutionLease,clock].every(x=>typeof x==='function'))reject();
  const fixed=Object.freeze({...binding});
  let leaseId=null,firstBarrier=null,firstEnd=null,busy=false,retired=false;
  async function assertLive(remaining){
    const [barrier,inventory,lease]=await Promise.all([readBarrier(fixed),readInventory(fixed),readExecutionLease(fixed)]);
    const now=clock();
    if(![barrier,inventory,lease].every(x=>x&&fresh(x.observedAt,now)&&x.projectDigest===fixed.projectDigest)||
       barrier.deploymentDigest!==fixed.deploymentDigest||lease.mainSha!==fixed.mainSha||
       lease.runDigest!==fixed.runDigest||lease.ownerDigest!==fixed.ownerDigest||
       barrier.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'||barrier.mode!=='DRAINING'||
       barrier.activeCount!==0||!Number.isSafeInteger(barrier.barrierAt)||now-barrier.barrierAt<420000||
       lease.state!=='HELD'||!proof(lease.id)||!Number.isSafeInteger(lease.expiresAt)||
       lease.expiresAt-now<remaining||!proof(lease.editorExclusionReceipt)||
       !proof(lease.releaseLockReceipt)||!proof(inventory.terminalExecutionReceipt)||!proof(inventory.editorAclReceipt))reject();
    const triggers=orderedIds(inventory.triggerDigests), covered=orderedIds(barrier.coveredTriggerDigests),
      editors=orderedIds(inventory.editorDigests);
    if(sha([triggers,editors])!==fixed.inventoryDigest||JSON.stringify(triggers)!==JSON.stringify(covered)||
       editors.length!==1||editors[0]!==fixed.ownerDigest||!Array.isArray(inventory.unsettledExecutionDigests)||
       inventory.unsettledExecutionDigests.length!==0||
       lease.inventoryDigest!==fixed.inventoryDigest||
       (leaseId!==null&&(lease.id!==leaseId||barrier.barrierAt!==firstBarrier||lease.expiresAt!==firstEnd)))reject();
    leaseId=lease.id;firstBarrier=barrier.barrierAt;firstEnd=lease.expiresAt;
  }
  const fence=Object.freeze({
    async guard(operation,{operation:name,minimumRemainingMs}={}){
      if(busy||retired||typeof operation!=='function'||!allowed.has(name)||
        !Number.isSafeInteger(minimumRemainingMs)||minimumRemainingMs<60000)reject();
      busy=true;
      try{
        await assertLive(minimumRemainingMs);
        const result=await operation();
        await assertLive(15000);
        return result;
      }catch(error){
        // Once the proof is lost, never accept a new owner, barrier or lease
        // to silently resume this release attempt.
        retired=true;throw error;
      }finally{busy=false;}
    }
  });
  minted.add(fence);
  identities.set(fence,fixed);
  return fence;
}
