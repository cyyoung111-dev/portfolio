import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {bindSnapshotOwnerProofRuntime,createSnapshotOwnerProofVerifier} from './snapshot-owner-drive-proof.mjs';

const source=readFileSync(new URL('./snapshot-owner-drive-proof.gs.txt',import.meta.url),'utf8');
const target={project:'fixture-operation-project',deployment:'fixture-operating-deployment',
 original:'fixture-original-file',dedicated:'fixture-dedicated-file'};
const signer='fixture-read-only-owner-editor',window='fixture-new-maintenance-window',ts=2e12;
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const pub=publicKey.export({type:'spki',format:'pem'});
const sha=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');
const expected={binding:'a'.repeat(64),nonce:'b'.repeat(64),window,actionAt:ts-1600,observedFor:'REOPEN'};
function fixture({lag=false,perm=false,drift=false,edit={}}={}){
 let now=ts,gets=0;
 const trace=[];
 class Clock extends Date{static now(){return now;}}
 const props={snapshot_owner_drive_proof_request_v1:JSON.stringify({...expected,...edit}),
  snapshot_owner_drive_proof_rsa_v1:privateKey.export({type:'pkcs8',format:'pem'}),
  snapshot_owner_drive_proof_targets_v1:JSON.stringify(target)};
 const c={Date:Clock,
  ScriptApp:{getScriptId:()=>signer},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},
  Utilities:{Charset:{UTF_8:'utf-8'},sleep:ms=>{now+=ms;if(drift)props.snapshot_owner_drive_proof_request_v1='{}';},
   base64EncodeWebSafe:v=>Buffer.from(v).toString('base64url'),
   computeRsaSha256Signature:(msg,pem)=>sign('RSA-SHA256',Buffer.from(msg),pem)},
  Drive:{Files:{get(id,opts){
   gets++;trace.push(id);
   assert.ok(opts.fields.includes('contentRestrictions'));
   return {id,trashed:false,capabilities:{canModifyContent:!perm},
    contentRestrictions:lag&&gets===4?[{readOnly:true}]:[]};
  }}},console:{log:x=>trace.push(JSON.parse(x))}};
 return {run:()=>vm.runInNewContext(source+'\nemitSnapshotUnlockProof()',c),trace,clock:()=>now};
}
const f=fixture(),cert=f.run();
const verifier=createSnapshotOwnerProofVerifier({publicKey:pub,publicKeySha:sha,signer,...target,clock:f.clock});
assert.deepEqual(verifier(cert,expected).samples.map(s=>s.at),[ts,ts+1250]);
assert.deepEqual(f.trace.slice(0,4),[target.original,target.dedicated,target.original,target.dedicated]);
assert.ok(!JSON.stringify(f.trace).includes('PRIVATE KEY'));
for(const [patch,err] of [[{nonce:'c'.repeat(64)},/WINDOW/],[{observedFor:'RECOVER_LEGACY'},/WINDOW/],
 [{actionAt:expected.actionAt-1},/TIMING/],[{window:'different-maintenance-window'},/WINDOW/]]){
 assert.throws(()=>verifier(cert,{...expected,...patch}),err);
}
assert.throws(()=>verifier({...cert,payload:cert.payload.replace(/^./,'x')},expected),/SIGNATURE/);
assert.throws(()=>fixture({lag:true}).run(),/NOT_UNLOCKED/);
assert.throws(()=>fixture({perm:true}).run(),/NOT_UNLOCKED/);
assert.throws(()=>fixture({drift:true}).run(),/STALE/);
assert.throws(()=>fixture({edit:{actionAt:ts}}).run(),/REQUEST/);
assert.throws(()=>createSnapshotOwnerProofVerifier({publicKey:pub,publicKeySha:'f'.repeat(64),signer,...target}),/KEY_OR_TARGET/);
const stale=createSnapshotOwnerProofVerifier({publicKey:pub,publicKeySha:sha,signer,...target,clock:()=>f.clock()+10001});
assert.throws(()=>stale(cert,expected),/TIMING/);
let authorized=false,observed=0;
const bound=bindSnapshotOwnerProofRuntime({
 runtime:{observe:()=>({unlockReceipt:{untrusted:true},unlockEnvelope:cert,at:f.clock()}),execute:()=>{observed++;}},
 verifyUnlockEnvelope:verifier,
 readChallenge:({step})=>step==='REOPEN'&&authorized?{nonce:expected.nonce,actionAt:expected.actionAt}:null,
});
assert.equal((await bound.observe({step:'REOPEN',window,binding:expected.binding})).unlockReceipt,null);
authorized=true;
assert.equal((await bound.observe({step:'REOPEN',window,binding:expected.binding})).unlockReceipt.source,'DRIVE_FILES_GET');
assert.equal((await bound.observe({step:'RECOVER_LEGACY',window,binding:expected.binding})).unlockReceipt,null);
assert.equal(observed,0);
console.log('Snapshot owner proof: authentic signature, two scopes, freshness and denial paths; provider writes 0.');
