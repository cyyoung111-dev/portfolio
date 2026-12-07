// Exact manual sequence model. This file has no CLI, network or live adapter.
// Keeping the reviewed DAG separate prevents the normal deploy workflow from
// learning an allowlist entry for the 9.319 receipt-only diagnostic.
import {createHash} from 'node:crypto';
import {RECEIPT_RELEASE_PIN as P,verifyPcReceiptRollbackReadback}
  from './prepare-pc-receipt-diagnostic-release.mjs';

export const MAINTENANCE_MODEL='pc-receipt-diagnostic-isolated-v1';
const approvedScope='RECEIPT_DIAGNOSTIC_ONLY';
const digest=/^[a-f0-9]{64}$/;
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const match=(a,b)=>a?.sourceBlob===b?.sourceBlob&&a?.manifest===b?.manifest;
const oldEditor={sourceBlob:P.rollbackBlob,manifest:P.editorManifest};
const oldPublished={sourceBlob:P.rollbackBlob,manifest:P.publishedManifest};
const stagedEditor={sourceBlob:P.candidateBlob,manifest:P.publishedManifest};
const bounded=(n)=>Number.isSafeInteger(n)&&n>0;
const fixed=Object.freeze({mode:'ISOLATED_ONLY',productionAuthorized:false,automaticResumeAuthorized:false,financialWrites:0,
  productionWrites:0,triggerEdits:0});
const initial=['preflight','stage-editor','create-version','verify-version','restore-editor',
  'verify-editor-before-publish','activate-diagnostic','verify-published'];
const fault='ATTESTATION_FAILED';
function expect(value){if(!value)throw Error(fault);}

export async function simulatePcReceiptManualCutover({port,approval,clock}={}) {
  if(port?.mode!==MAINTENANCE_MODEL||typeof clock!=='function')
    return {status:'BLOCKED',stage:'preflight',reason:'ISOLATED_PORT_REQUIRED',...fixed};
  let stage='preflight',mutation=false,newVersion=null,leaseId=null;
  const visited=[];
  const now=()=>clock();
  const switches=Object.freeze({publish:approvedScope,rollback:'SAME_PROJECT_VERSION_376_ONLY'});
  let origin;
  const output=(status,reason)=>({status,stage,reason,visited,requiresMaintenanceHold:
    status==='ROLLBACK_UNVERIFIED',...fixed});
  function scopeOK(s) {
    return s?.projectProof===approval?.projectProof && s?.deploymentProof===approval?.deploymentProof
      && digest.test(s.projectProof||'')&&digest.test(s.deploymentProof||'')
      && digest.test(s.inventoryProof||'')
      && (origin==null||origin.inventoryProof===s.inventoryProof);
  }
  async function state() {
    const s=await port.readState();
    const t=now(), l=s?.lease;
    expect(scopeOK(s)&&s.operationsSettled===true&&l?.holderProof===approval.holderProof
      && digest.test(l.holderProof||'')&&s.writerGate==='DRAINING'&&s.activeWriters===0
      && s.activeScheduledWork===0&&l.editorsExcluded===true&&l.webWritersExcluded===true
      && l.externalWritersExcluded===true&&l.triggerOwnersVerified===true
      && l.sameServicePaused===true&&bounded(l.expiresAt)&&l.expiresAt>=t+30000
      && bounded(s.observedAt)&&s.observedAt<=t&&t-s.observedAt<=10000
      && digest.test(l.id||'')&&(leaseId===null||l.id===leaseId)
      && (origin==null||origin.lease.expiresAt===l.expiresAt));
    return s;
  }
  function ready(s,editor,version,file) {
    return match(s.editor,editor)&&s.versionNumber===version&&match(s.published,file);
  }
  function mark(name) {stage=name;visited.push(name);}
  function rejectsWrite(reason) {
    return {status:'BLOCKED',stage,reason,visited,requiresMaintenanceHold:false,...fixed};
  }
  try {
    mark(initial[0]);
    if(approval?.scope!==switches.publish||approval?.rollback!==switches.rollback
      ||approval?.attempt!==1||approval?.candidateBlob!==P.candidateBlob
      ||approval?.baselineBlob!==P.rollbackBlob||approval?.versionNumber!==P.rollbackVersionNumber
      ||!bounded(approval.expiresAt)||approval.expiresAt<=now()
      ||!digest.test(approval.mainProof||'')||await port.readMainProof()!==approval.mainProof)
      return rejectsWrite('APPROVAL_OR_MAIN_UNVERIFIED');
    origin=await state();leaseId=origin.lease.id;
    const back=await port.readRecovery();
    expect(ready(origin,oldEditor,P.rollbackVersionNumber,oldPublished)
      && ready(await state(),oldEditor,P.rollbackVersionNumber,oldPublished)
      && back?.editorCopyVerified===true&&back?.publishedCopyVerified===true
      && back?.versionNumber===P.rollbackVersionNumber&&match(back.editor,oldEditor)&&match(back.published,oldPublished));
    mark(initial[1]);
    // Adapters must compare expected state under the same exclusive lease.
    // A plain GET followed by an unfenced PUT is not a valid implementation.
    expect(approval.expiresAt>now()&&await port.readMainProof()===approval.mainProof);
    mutation=true;
    await port.putEditor({expected:oldEditor,next:stagedEditor,leaseId});
    mark(initial[2]);
    expect(ready(await state(),stagedEditor,P.rollbackVersionNumber,oldPublished));
    newVersion=await port.createImmutableVersion({expected:stagedEditor,leaseId});
    expect(bounded(newVersion)&&newVersion>P.rollbackVersionNumber);
    mark(initial[3]);
    const file=await port.readVersion(newVersion);
    expect(file?.versionNumber===newVersion&&match(file,stagedEditor)
      && ready(await state(),stagedEditor,P.rollbackVersionNumber,oldPublished));
    mark(initial[4]);
    await port.putEditor({expected:stagedEditor,next:oldEditor,leaseId});
    mark(initial[5]);
    expect(ready(await state(),oldEditor,P.rollbackVersionNumber,oldPublished));
    expect(approval.expiresAt>now()&&await port.readMainProof()===approval.mainProof);
    mark(initial[6]);
    await port.setDeployment({expectedVersion:P.rollbackVersionNumber,nextVersion:newVersion,leaseId});
    mark(initial[7]);
    expect(ready(await state(),oldEditor,newVersion,stagedEditor));
    const health=await port.verifyPublishedWithoutReceipt({versionNumber:newVersion,scope:approvedScope});
    expect(health?.ok===true&&health?.readOnly===true
      && health?.versionNumber===newVersion&&health?.sourceBlob===P.candidateBlob
      && ready(await state(),oldEditor,newVersion,stagedEditor));
    return output('SIMULATED_PUBLISH_VERIFIED','REAL_RECEIPT_NOT_READ');
  } catch {
    if(!mutation) return rejectsWrite('LIVE_FENCE_OR_BASELINE_UNVERIFIED');
    const failedStage=stage;
    try {
      mark('rollback-read');
      let s=await state();
      // Never overwrite an unrecognized state or act on an unresolved PUT.
      expect((match(s.editor,oldEditor)||match(s.editor,stagedEditor))
        && ((s.versionNumber===P.rollbackVersionNumber&&match(s.published,oldPublished))
          || (bounded(newVersion)&&s.versionNumber===newVersion&&match(s.published,stagedEditor))));
      if(s.versionNumber!==P.rollbackVersionNumber) {
        mark('rollback-deployment');
        await port.setDeployment({expectedVersion:newVersion,nextVersion:P.rollbackVersionNumber,leaseId});
      }
      s=await state();
      expect(s.versionNumber===P.rollbackVersionNumber&&match(s.published,oldPublished)
        && (match(s.editor,oldEditor)||match(s.editor,stagedEditor)));
      if(!match(s.editor,oldEditor)) {
        mark('rollback-editor');
        await port.putEditor({expected:stagedEditor,next:oldEditor,leaseId});
      }
      mark('rollback-verify');
      const a=await state(),b=await state();
      const record={
        sameReviewedProject:a.projectProof===b.projectProof,
        sameReviewedDeployment:a.deploymentProof===b.deploymentProof,
        stableReadback:sha([a.versionNumber,a.editor,a.published])===sha([b.versionNumber,b.editor,b.published]),
        publishedVersionNumber:b.versionNumber,publishedSourceBlob:b.published?.sourceBlob,
        editorSourceBlob:b.editor?.sourceBlob,publishedManifest:b.published?.manifest,
        editorManifest:b.editor?.manifest,triggerInventoryUnchanged:origin.inventoryProof===b.inventoryProof
      };
      expect(verifyPcReceiptRollbackReadback(record).status==='EXACT_ROLLBACK_READBACK');
      return output('SIMULATED_ROLLBACK_VERIFIED',failedStage);
    } catch {
      // Retain the maintenance fence. No retries, lease reopen or version
      // deletion belong to this decision, including after transport timeout.
      return output('ROLLBACK_UNVERIFIED',failedStage);
    }
  }
}
