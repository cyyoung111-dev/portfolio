import {createHash,createPublicKey,verify} from 'node:crypto';

const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(v);
const hex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const base64=v=>typeof v==='string'&&/^[A-Za-z0-9_-]+$/.test(v);
const scopedKeys=['schema','signer','project','deployment','window','binding','nonce','observedFor','receipt'];
const phases=new Set(['REOPEN','RECOVER_LEGACY']);
const exactKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const b64=v=>Buffer.from(v,'base64url');

// Verification uses only the configured public key. No bearer token, Drive
// permission or private signing key is added to the deployment runner.
export function createSnapshotOwnerProofVerifier({publicKey,publicKeySha,signer,project,deployment,original,dedicated,clock=Date.now}={}){
 const key=createPublicKey(publicKey);
 const der=key.export({type:'spki',format:'der'});
 if(key.asymmetricKeyType!=='rsa'||(key.asymmetricKeyDetails?.modulusLength??0)<2048||
    !hex(publicKeySha)||createHash('sha256').update(der).digest('hex')!==publicKeySha||
    ![signer,project,deployment,original,dedicated].every(id)||original===dedicated)
  throw Error('SNAPSHOT_OWNER_PROOF_KEY_OR_TARGET');
 return function verifyUnlockEnvelope(envelope,expected){
  if(!exactKeys(envelope,['payload','signature'])||!base64(envelope.payload)||!base64(envelope.signature)||
     envelope.payload.length>5000||envelope.signature.length>1024||
     !id(expected?.window)||!hex(expected?.binding)||!hex(expected?.nonce)||!phases.has(expected?.observedFor)||
     !Number.isSafeInteger(expected?.actionAt))throw Error('SNAPSHOT_OWNER_PROOF_UNBOUND');
  const payload=b64(envelope.payload);
  const signature=b64(envelope.signature);
  if(payload.toString('base64url')!==envelope.payload||signature.toString('base64url')!==envelope.signature||
     !verify('RSA-SHA256',Buffer.from('snapshot-drive-unlock-v1.'+envelope.payload),key,signature))
   throw Error('SNAPSHOT_OWNER_PROOF_SIGNATURE');
  let x;
  try{x=JSON.parse(payload.toString('utf8'));}catch{throw Error('SNAPSHOT_OWNER_PROOF_INVALID');}
  if(!exactKeys(x,scopedKeys)||x.schema!==1||x.signer!==signer||x.project!==project||x.deployment!==deployment||
    x.window!==expected.window||x.binding!==expected.binding||x.nonce!==expected.nonce||x.observedFor!==expected.observedFor)
   throw Error('SNAPSHOT_OWNER_PROOF_WINDOW');
  const r=x.receipt;
  if(!exactKeys(r,['source','window','actionAt','samples'])||r.source!=='DRIVE_FILES_GET'||
     r.window!==x.window||r.actionAt!==expected.actionAt||
     !Array.isArray(r.samples)||r.samples.length!==2)
   throw Error('SNAPSHOT_OWNER_PROOF_TIMING');
  const [a,b]=r.samples, now=clock();
  if(!r.samples.every(s=>exactKeys(s,['at','files'])&&Number.isSafeInteger(s.at))||
    a.at<=r.actionAt||b.at-a.at<1000||b.at>now||now-b.at>10000||b.at-r.actionAt>30000)
   throw Error('SNAPSHOT_OWNER_PROOF_TIMING');
  for(const s of r.samples){
   if(!Array.isArray(s.files)||s.files.length!==2||s.files[0]?.id!==original||s.files[1]?.id!==dedicated||
      !s.files.every(f=>exactKeys(f,['id','locked','lockedAt','canModifyContent'])&&
       f.locked===false&&f.lockedAt===null&&f.canModifyContent===true))
     throw Error('SNAPSHOT_OWNER_PROOF_FILES');
  }
  return structuredClone(r);
 };
}

// Forward unchanged observations for other steps. Reopen/recovery may use
// only a signed proof for a challenge loaded from the owner's durable log.
export function bindSnapshotOwnerProofRuntime({runtime,verifyUnlockEnvelope,readChallenge}={}){
 if(typeof runtime?.observe!=='function'||typeof runtime?.execute!=='function'||
    typeof verifyUnlockEnvelope!=='function'||typeof readChallenge!=='function')
   throw Error('SNAPSHOT_OWNER_PROOF_RUNTIME');
 return {
  async observe(input){
   const e=await runtime.observe(input);
   if(!e||!phases.has(input.step))return e;
   let unlockReceipt=null;
   try{
    const c=await readChallenge({step:input.step,window:input.window,binding:input.binding});
    if(c)unlockReceipt=verifyUnlockEnvelope(e.unlockEnvelope,{window:input.window,binding:input.binding,
     nonce:c.nonce,actionAt:c.actionAt,observedFor:input.step});
   }catch{
    // Fail closed without logging a certificate or permitting a retry write.
   }
   const {unlockEnvelope,...view}=e;
   return {...view,unlockReceipt};
  },
  execute(input){return runtime.execute(input);},
 };
}
