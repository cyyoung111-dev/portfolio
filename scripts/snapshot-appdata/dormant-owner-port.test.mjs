import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {openDormantOwnerPort} from './dormant-owner-port.mjs';
import {buildRuntimeWire} from './runtime-wire.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
test('owner port inspection consumes current isolated evidence without touching deployment or invoking approval', {skip:process.platform==='win32'},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'appdata-owner-fixture-'));
 try{
  const release={project:'fixture-project-readonly',deployment:'fixture-deployment-readonly'};
  const sourceSha=sha(buildRuntimeWire().source),time=1800000000000,workbook='fixture-legacy-workbook',window='fixture-release-window';
  const keys=generateKeyPairSync('rsa',{modulusLength:2048}),signerKey=keys.publicKey.export({type:'spki',format:'pem'}),
   signerSha=sha(keys.publicKey.export({type:'spki',format:'der'}));
  const w={...release,window,workbook,sourceSha,scope:'DORMANT_CODE_ONLY',lockedAt:time-600,barrierAt:time-500,
    issuedAt:time-400,validUntil:time+5000,workbookVersion:'76543',expiredAuditCount:90,expiredAuditSha:'a'.repeat(64),
    legacyDataSha:'b'.repeat(64),rollbackPairSha:'c'.repeat(64)};
  const body=Buffer.from(JSON.stringify(w));
  const fence={window,workbook,signerKey,signerSha,
   readSignedWindow:()=>({payload:body.toString('base64url'),signature:sign('sha256',body,keys.privateKey).toString('base64url')}),
   readDriveLock:()=>({source:'DRIVE_FILES_GET',fileId:workbook,readOnly:true,restrictionTime:w.lockedAt,version:w.workbookVersion,checkedAt:time}),
   readProcessState:()=>({source:'APPS_SCRIPT_PROCESS_LIST',project:release.project,allProjectExecutions:true,paginationComplete:true,unsettled:0,checkedAt:time}),
   readGate:()=>({...release,phase:'DRAINING',barrierAt:w.barrierAt,storage:'LEGACY',activeAppDataPointer:false,
    activeWriters:0,expiredAuditCount:90,expiredAuditSha:w.expiredAuditSha,currentRollbackPairSha:w.rollbackPairSha,
    recoveryPreimageSha:w.legacyDataSha,checkedAt:time})};
  const args={directory,release,fence,deployToken:'fixture-deploy-key-not-available',statusToken:'fixture-web-status-not-available',
   statusUrl:'https://script.google.com/macros/s/'+release.deployment+'/exec',approval(){throw Error('inspection must not request approval');},clock:()=>time};
  const port=await openDormantOwnerPort(args);
  assert.deepEqual(await port.inspect(),{phase:'DRAINING',storage:'LEGACY',archivesPreserved:90,readinessVerified:true,
   serverInstallStarted:false,storageChanged:false});
  await assert.rejects(openDormantOwnerPort({...args,statusToken:args.deployToken}),/OWNER_RELEASE_UNBOUND/);
 }finally{await rm(directory,{recursive:true,force:true});}
});
