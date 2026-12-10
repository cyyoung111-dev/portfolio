import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
function fixture(){
 const release='a'.repeat(64), legacyDigest='b'.repeat(64), archiveDigest='c'.repeat(64), evidenceDigest='d'.repeat(64);
 const rows=[['2026-12-09','000123','A',1,1,1,2,2,1,100,'KRX','']];
 const raw=JSON.stringify({schema:1,rows}), candidateDigest=hash(raw);
 let actual=null,writes=0;
 const intent={release,legacyDigest,candidateDigest,archiveDigest,evidenceDigest,expiresAt:999,operation:'owner-cutover',expectedGeneration:0};
 const current={release,digest:evidenceDigest,liveWebRelease:release,headRelease:release,webAuthConfigured:true,hasOpenRepair:false,readParity:true,
  executionReleaseByHandler:{existingClose:release},backendConfig:{release,identity:'owner',writerTrigger:'uid'}};
 const fence={paused:true,inFlight:0,digest:legacyDigest,editorExcluded:true,reopenReady:true};
 const io={now:()=>2,verifyOperationApproval:()=>true,readReleaseEvidence:()=>current,readVerifiedCandidate:()=>({ref:{id:'candidate',digest:candidateDigest,rows:1},archiveVerified:true}),
  readFencedLegacy:()=>fence,backendIo:frozenLegacyDigest=>({frozenLegacyDigest,now:()=>2,read:()=>raw,hash,lock:fn=>fn(),readManifest:()=>actual,
    saveManifest:m=>{writes++;actual=m;}})};
 const ctx=vm.createContext({SNAPSHOT_BINDING_RELEASE_:release,SNAPSHOT_BOUND_HANDLERS_:{existingClose:'CLOCK'},io,intent});
 vm.runInContext(['adapter','cutover-driver'].map(n=>readFileSync(new URL(n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
 return {current,fence,go:()=>vm.runInContext('_commitBoundSnapshotRoute_(intent,io)',ctx),writes:()=>writes,read:()=>actual};
}
test('cannot activate from old or unattested trigger code before deployed binding',()=>{
 const f=fixture();f.current.executionReleaseByHandler.existingClose='b'.repeat(64);
 assert.throws(f.go,/RELEASE_UNVERIFIED/);assert.equal(f.writes(),0);
});
test('preflight passes but activation refuses changed or editable original',()=>{
 const f=fixture();f.fence.editorExcluded=false;
 assert.throws(f.go,/LEGACY_CHANGED_OR_NOT_FROZEN/);assert.equal(f.writes(),0);
 f.fence.editorExcluded=true;f.fence.digest='f'.repeat(64);
 assert.throws(f.go,/LEGACY_CHANGED_OR_NOT_FROZEN/);assert.equal(f.writes(),0);
});
test('locked exact candidate switches once without fabricating an automatic save',()=>{
 const f=fixture();
 assert.equal(f.go().state,'ACTIVATED_AWAITING_FIRST_SCHEDULED_SAVE');
 assert.equal(f.go().generation,1);assert.equal(f.writes(),1);assert.equal(f.read().firstScheduledSave,null);
});
