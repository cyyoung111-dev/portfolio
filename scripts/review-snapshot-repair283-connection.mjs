import { createPublicKey, verify } from 'node:crypto';
import { digest, verifyPlan, sameState } from './snapshot-repair283-isolated.mjs';

// Review-only adapter for the existing GAS drain output and independent
// evidence. No HTTP, Apps Script exports, Sheets transport, timers or writer.
const V376='bb3034c4689379bb8c035fe8287e8de76fe6a829';
const ns='snapshot-scoped-283-review/v1';
const fail=c=>{throw Error(c);};
const need=(ok,c)=>{if(!ok)fail(c);};
const eq=(a,b)=>digest(a)===digest(b);
const time=x=>Number.isSafeInteger(x)&&x>0;
function readSigned(envelope,key,domain){
  need(envelope&&envelope.claim?.domain===ns+'/'+domain&&typeof envelope.signature==='string'&&
    /^[A-Za-z0-9_-]{86}$/.test(envelope.signature),'SIGNED_EVIDENCE_MISSING');
  const c=envelope.claim;
  need(verify(null,Buffer.from(digest(c),'hex'),key,Buffer.from(envelope.signature,'base64url')),'SIGNATURE_INVALID');
  return c;
}
function parseKey(pem){const k=createPublicKey(pem);need(k.asymmetricKeyType==='ed25519','ISSUER_KEY');return k;}
const keyId=k=>k.export({type:'spki',format:'der'}).toString('base64');

// trustedConfig is authority-owned configuration, NEVER a manifest field,
// browser parameter, env override from a caller, or a self-issued receipt.
// No complete live authority configuration is provided by this module.
export function reviewOperating283(input,trustedConfig,now){
  try{
    need(time(now)&&input&&trustedConfig?.installedPolicy==='REVIEW_ONLY'&&trustedConfig.sourceBlob===V376,'REVIEW_CONFIG_REQUIRED');
    const writer=parseKey(trustedConfig.writerKey), exclusion=parseKey(trustedConfig.exclusionKey), backup=parseKey(trustedConfig.backupKey);
    need(new Set([writer,exclusion,backup].map(keyId)).size===3,'ISSUERS_NOT_INDEPENDENT');
    const m=input.manifest,t=verifyPlan(m),intent=digest(m);
    need(m.workbook===trustedConfig.workbook&&m.sheet===trustedConfig.sheet&&
      m.releaseDigest===trustedConfig.releaseDigest,'WORKBOOK_OR_RELEASE');
    for(const s of [input.first,input.second]){
      need(time(s?.at)&&s.at<=now&&now-s.at<=30_000,'CAPTURE_STALE');
      need(sameState(s.capture,m,t)==='BEFORE','CAPTURE_NOT_BEFORE');
    }
    need(input.first.at<input.second.at&&eq(input.first.capture,input.second.capture),'CAPTURE_MOVED');
    const g=readSigned(input.writer,writer,'writer'),e=readSigned(input.exclusion,exclusion,'exclusion'),b=readSigned(input.backup,backup,'backup');
    for(const c of [g,e,b]){
      need(c.intent===intent&&c.workbook===m.workbook&&c.sheet===m.sheet&&c.ledgerRevision===m.ledgerRevision&&
        time(c.issuedAt)&&c.issuedAt<=input.first.at&&now-c.issuedAt<=120_000&&
        time(c.validUntil)&&c.validUntil-now>=70_000,'EVIDENCE_SCOPE_OR_WINDOW');
    }
    // Direct mapping from v376 _issue507AssertDrain_, not a generic idle flag.
    need(g.result?.releaseId===trustedConfig.gateReleaseId&&g.result.activeCount===0&&
      g.result.proof==='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'&&g.result.legacyEvidence==='OPERATOR_VERIFIED_EXECUTIONS_UI'&&
      g.result.writeAuthorized===false&&time(g.result.barrierAt)&&g.result.barrierAt<=g.issuedAt-420_000&&
      g.ledgerWriteFence===false&&g.outstanding===0&&g.headWritersAccountedFor===true,'WRITER_DRAIN_OR_LEDGER_UNVERIFIED');
    need(e.barrierAt===g.result.barrierAt&&e.aclInventoryComplete===true&&e.directEditorExcluded===true&&
      e.otherApiExcluded===true&&e.sharedCredentialExcluded===true&&e.serviceOwnerExcluded===true&&
      typeof e.inventoryRevision==='string'&&e.inventoryRevision.length>0,'INDEPENDENT_EXCLUSION_UNVERIFIED');
    const payload=t.map(x=>[x.row,x.before]);
    need(b.barrierAt===g.result.barrierAt&&b.independentRead===true&&b.retentionLocked===true&&
      b.writerCanReplace===false&&b.writerCanDelete===false&&time(b.retainUntil)&&
      b.retainUntil>=Math.max(g.validUntil,e.validUntil,b.validUntil)+86_400_000&&
      typeof b.storageGeneration==='string'&&b.storageGeneration.length>0&&b.targetDigest===digest(payload)&&
      eq(input.backupPayload,payload),'INDEPENDENT_BACKUP_UNVERIFIED');
    return {status:'REVIEW_EVIDENCE_MATCHED',rows:t.length,writes:0,liveAuthorized:false};
  }catch(err){
    const reason=/^[A-Z_]{3,48}$/.test(err?.message??'')?err.message:'REVIEW_EVIDENCE_UNVERIFIED';
    return {status:'HOLD',reason,writes:0,liveAuthorized:false};
  }
}
