import {createHash,createPublicKey,verify} from 'node:crypto';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{15,180}$/.test(x);
const ms=Number.isSafeInteger;
const digest=x=>createHash('sha256').update(x).digest('hex');
const check=(condition,reason)=>{if(!condition)throw Error('APPDATA_CODE_FENCE_'+reason);};
// CODE-ONLY dormant publish. This never marks aged records resolved, approves
// the storage pointer, opens writers, or treats absence of processes as a lock.
// Live adapters must use separately authenticated provider and app observations.
// Owner witness is signed; no user-supplied booleans or synthetic adapter on live.
export function createDormantCodeFence({
  project,deployment,workbook,sourceSha,window,signerKey,signerSha,
  readSignedWindow,readDriveLock,readProcessState,readGate,clock=Date.now
}={}){
  check([project,deployment,workbook,window].every(id)&&hex(sourceSha)&&hex(signerSha),'TARGET');
  check([readSignedWindow,readDriveLock,readProcessState,readGate].every(f=>typeof f==='function'),'UNBOUND');
  const pk=createPublicKey(signerKey);
  check(pk.asymmetricKeyType==='rsa'&&pk.asymmetricKeyDetails?.modulusLength>=2048&&digest(pk.export({type:'spki',format:'der'}))===signerSha,'SIGNER');
  let pinned;
  return async function observe(){
    const started=clock();
    const [envelope,first,run,gate]=await Promise.all([readSignedWindow(),readDriveLock(),readProcessState(),readGate()]);
    const last=await readDriveLock(), now=clock();
    check(ms(now)&&ms(started)&&now>=started&&now-started<=12000,'OBSERVATION');
    check(typeof envelope?.payload==='string'&&envelope.payload.length<=15000&&typeof envelope?.signature==='string'&&envelope.signature.length<=2000,'ENVELOPE');
    const buf=Buffer.from(envelope.payload,'base64url');
    check(buf.toString('base64url')===envelope.payload&&/^[\w-]+$/.test(envelope.signature)&&
      verify('sha256',buf,pk,Buffer.from(envelope.signature,'base64url')),'SIGNATURE');
    let v; try{v=JSON.parse(buf.toString('utf8'));}catch{check(false,'JSON');}
    const witness=digest(buf);
    check(v?.scope==='DORMANT_CODE_ONLY'&&v.project===project&&v.deployment===deployment&&v.workbook===workbook&&v.sourceSha===sourceSha&&
      v.window===window&&hex(v.rollbackPairSha)&&hex(v.legacyDataSha)&&hex(v.expiredAuditSha)&&ms(v.expiredAuditCount)&&v.expiredAuditCount>=0&&
      ms(v.lockedAt)&&ms(v.barrierAt)&&ms(v.validUntil)&&ms(v.issuedAt)&&v.lockedAt<=v.barrierAt&&v.barrierAt<=v.issuedAt&&
      v.issuedAt<=now&&now<v.validUntil&&v.validUntil-v.issuedAt<=900000,'WITNESS');
    if(pinned)check(pinned===witness,'WINDOW_CHANGED');
    const fresh=t=>ms(t)&&t>=started&&t<=now&&now-t<=12000;
    const lock=x=>x?.source==='DRIVE_FILES_GET'&&x.fileId===workbook&&x.readOnly===true&&x.restrictionTime===v.lockedAt&&
      String(x.version)===v.workbookVersion&&/^\d+$/.test(v.workbookVersion)&&fresh(x.checkedAt);
    check(lock(first)&&lock(last)&&last.checkedAt>=first.checkedAt,'DRIVE_DRIFT');
    check(run?.source==='APPS_SCRIPT_PROCESS_LIST'&&run.project===project&&run.allProjectExecutions===true&&
      run.paginationComplete===true&&run.unsettled===0&&fresh(run.checkedAt)&&run.checkedAt>=v.barrierAt,'ACTIVE_PROCESS');
    // Legacy writer admission is still the authority for a DRAINING state.
    // Historic audit entries must be intact, and no current lease may remain.
    check(gate?.project===project&&gate.deployment===deployment&&gate.phase==='DRAINING'&&gate.barrierAt===v.barrierAt&&
      gate.storage==='LEGACY'&&gate.activeAppDataPointer===false&&gate.activeWriters===0&&
      gate.expiredAuditSha===v.expiredAuditSha&&gate.expiredAuditCount===v.expiredAuditCount&&
      gate.currentRollbackPairSha===v.rollbackPairSha&&gate.recoveryPreimageSha===v.legacyDataSha&&fresh(gate.checkedAt),'APP_GATE');
    pinned=witness;
    return {project,deployment,phase:'DRAINING',storage:'LEGACY',activeAppDataPointer:false,activeWriters:0,
     externalWriterExclusion:true,rollbackReady:true,sourceSha,witness,checkedAt:now,validUntil:v.validUntil,
     preservedAuditCount:v.expiredAuditCount,expiredAuditSha:v.expiredAuditSha,
     rollbackPairSha:v.rollbackPairSha,recoveryPreimageSha:v.legacyDataSha,storageActivationAuthorized:false};
  };
}
