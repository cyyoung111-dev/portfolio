import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('./owner-fence-recovery-candidate.gs.txt',import.meta.url),'utf8'),ctx);
function cases(classify,still,retire,eq){
 const h=x=>x.repeat(64);
 const now=1000000,prior={mode:'CONFIRMED',writesOpen:true,routeActive:true,expiresAt:now+10000,fileSha:h('a'),packageSha:h('b'),controlSha:h('c'),lockSince:100,observedAt:now-1000,exclusionSha:h('d'),headSha:h('e'),sourceSha:h('f'),generation:4,scheduleSha:h('1'),version:'12490',currentRevision:'55135',previousRevision:'55124'};
 const live={...prior,version:'12492',observedAt:now-100,readOnly:true,exclusionScope:'DESTINATION_AUTHORITY',exclusionVerified:true,pending:false,scheduleCount:8,triggerVerified:true};
 const proof={verified:true,sha:h('2'),fileSha:prior.fileSha,priorVersion:prior.version,newVersion:live.version,controlSha:prior.controlSha,sourceSha:prior.sourceSha,headSha:prior.headSha,lockSince:prior.lockSince,generation:4,observedAt:now-50,currentRevision:prior.currentRevision,previousRevision:prior.previousRevision};
 const policy={verified:true,sha:h('3'),scope:'METADATA_ONLY_FENCE_REBIND',expiresAt:now+5000,fileSha:prior.fileSha,packageSha:prior.packageSha,sourceSha:prior.sourceSha,generation:4,lockSince:prior.lockSince,currentRevision:prior.currentRevision,previousRevision:prior.previousRevision};
 let count=0;
 function check(label,actual,want){eq(actual,want,label);count++;}
 const run=(p=prior,l=live,e=proof,a=policy,t=now)=>classify(p,l,e,a,t);
 check('unchanged version',run(prior,{...live,version:prior.version},null,null).action,'NORMAL_RENEWAL');
 const c=run();check('metadata-only candidate',c.action,'REBIND_CANDIDATE');check('bounded expiry',c.notAfter,policy.expiresAt);
 check('missing policy',run(prior,live,proof,null).action,'OWNER_REVIEW');
 check('missing proof',run(prior,live,null).reason,'CONTENT_REVISION_UNVERIFIED');
 for(const [key,value] of Object.entries({fileSha:h('0'),packageSha:h('0'),controlSha:h('0'),readOnly:false,lockSince:101,observedAt:now-400000,exclusionScope:'GLOBAL',exclusionVerified:false,exclusionSha:h('0'),pending:true,headSha:h('0'),sourceSha:h('0'),generation:5,scheduleSha:h('0'),scheduleCount:7,triggerVerified:false,version:'12489',currentRevision:'55136',previousRevision:'55123'}))check('live drift '+key,run(prior,{...live,[key]:value}).action,'BLOCK');
 check('noncanonical version',run(prior,{...live,version:'012492'}).action,'BLOCK');
 check('expired control',run({...prior,expiresAt:now}).action,'BLOCK');
 check('expired policy',run(prior,live,proof,{...policy,expiresAt:now}).action,'OWNER_REVIEW');
 check('policy lock drift',run(prior,live,proof,{...policy,lockSince:101}).action,'OWNER_REVIEW');
 check('policy revision drift',run(prior,live,proof,{...policy,currentRevision:'55136'}).action,'OWNER_REVIEW');
 check('proof control drift',run(prior,live,{...proof,controlSha:h('0')}).action,'BLOCK');
 check('proof generation drift',run(prior,live,{...proof,generation:5}).action,'BLOCK');
 check('proof lock drift',run(prior,live,{...proof,lockSince:101}).action,'BLOCK');
 check('proof older than observation',run(prior,live,{...proof,observedAt:now-200}).action,'BLOCK');
 check('proof unverified',run(prior,live,{...proof,verified:false}).action,'BLOCK');
 check('policy unverified',run(prior,live,proof,{...policy,verified:false}).action,'OWNER_REVIEW');
 check('exact final observation',still(c,prior,live,proof,policy,now+1),true);
 check('final head drift',still(c,prior,{...live,headSha:h('0')},proof,policy,now+1),false);
 check('final version drift',still(c,prior,{...live,version:'12493'},proof,policy,now+1),false);
 check('final revision drift',still(c,prior,{...live,currentRevision:'55136'},proof,policy,now+1),false);
 check('final pending drift',still(c,prior,{...live,pending:true},proof,policy,now+1),false);
 check('final policy expired',still(c,prior,live,proof,policy,policy.expiresAt),false);
 check('forged candidate',still({...c,expectedHeadSha:h('0')},prior,live,proof,policy,now+1),false);
 const ready={newWriterConfirmed:true,originalReadOnly:true,newRebuildVerified:true,exactRestoreV378:true,legacyInstallerQuarantined:true,statusConsumersMigrationVerified:true,briefingIndependentVerified:true,manualRecoveryPreserved:true};
 check('retire candidate only',retire(ready).action,'RETIRE_CANDIDATE');
 for(const k of Object.keys(ready))check('retirement guard '+k,retire({...ready,[k]:false}).action,'KEEP');
 return count;
}
test('metadata-only rebind and legacy retirement candidate fail closed without I/O',()=>{
 assert.equal(cases(ctx._ownerClassifyFenceRecovery734_,ctx._ownerFenceCandidateStillCurrent734_,ctx._classifyLegacyRebuildRetirement734_,(a,b,label)=>assert.equal(a,b,label)), 51);
});
