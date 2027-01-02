import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext("function _confirmedInputCanonical_(x){return JSON.stringify(x);}\nfunction _ownerClassifyFenceRecovery734_(p,l,e,a,t){\n if(t>=p.expiresAt||l.version!==e.newVersion||a.expiresAt<=t)return {action:'BLOCK',reason:'FIXTURE_DENIED'};\n return {action:'REBIND_CANDIDATE',notAfter:Math.min(p.expiresAt,a.expiresAt)};\n}\nfunction _ownerFenceCandidateStillCurrent734_(c,p,l,e,a,t){return _ownerClassifyFenceRecovery734_(p,l,e,a,t).action==='REBIND_CANDIDATE'&&t<c.notAfter;}\nfunction _ownerBindLockObservation1680_(env,raw,expiry){return {sourceFileIdSha:env.hash(raw.metadata.id),sourceVersion:String(raw.metadata.version),observedAt:raw.observedAt};}\nfunction _classifyLegacyRebuildRetirement734_(s){return {action:s?.ready?'RETIRE_CANDIDATE':'KEEP'};}\nfunction _ownerRefreshFromManagement1680_(env,expected,p){\n const v={sha:'9'.repeat(64)};env.set('confirmed_install_fixture_control_ref',JSON.stringify(v));\n return {verified:true,mode:'CONFIRMED',writesOpen:true,routeActive:true,controlSha:v.sha,expiresAt:p.expiresAt};\n}",ctx);
vm.runInContext(readFileSync(new URL('./owner-fence-rebind-adapter-candidate.gs.txt',import.meta.url),'utf8'),ctx);
function suite(run,registry,eq,throws){
 const h=x=>x.repeat(64), now=1000000, lockSince=1000;
 function fixture(opt={}){
  const cfg={epoch:'fixture',projectId:'p',cloudAppId:'c',packageSha:h('b')},prior={fileSha:h('a'),packageSha:h('b'),controlSha:h('c'),expiresAt:now+10000,mode:'CONFIRMED',writesOpen:true,routeActive:true,observedAt:now-1000,lockSince,version:'12490',currentRevision:'55135',previousRevision:'55124',headSha:h('d'),sourceSha:h('e'),scheduleSha:h('f'),generation:4,exclusionSha:h('1')};
  const base={...prior,version:opt.normal?'12490':'12492',readOnly:true,pending:false,scheduleCount:8,triggerVerified:true,exclusionScope:'DESTINATION_AUTHORITY',exclusionVerified:true};
  let count=0,writes=0,auth=0,locked=false;const key='confirmed_install_fixture_control_ref',prefix='confirmed_install_fixture_',expected={sha:prior.controlSha};
  const store=new Map([['confirmed_install_config_v1',JSON.stringify(cfg)],[key,JSON.stringify(expected)]]),files=new Map(),digests=new Map([['file',prior.fileSha]]);
  function put(kind,body,s){
   const ref={id:kind,sha:s,name:'portfolio-owner-fixture-'+kind+'-'+s+'.json'},text=JSON.stringify({...cfg,kind,ownerReviewed:true,...body});
   files.set(ref.id,{name:ref.name,text});digests.set(text,s);return ref;
  }
  const proof=put('fence-rebind-evidence',{ownerPrincipalSha:h('2'),fileSha:prior.fileSha,controlSha:prior.controlSha,sourceSha:prior.sourceSha,headSha:prior.headSha,lockSince,generation:4,priorVersion:prior.version,newVersion:'12492',observedAt:now-70,currentRevision:prior.currentRevision,previousRevision:prior.previousRevision},h('3'));
  const policy=put('fence-rebind-policy',{approved:true,ownerPrincipalSha:h('2'),scope:'METADATA_ONLY_FENCE_REBIND',expiresAt:now+60000,fileSha:prior.fileSha,sourceSha:prior.sourceSha,generation:4,lockSince,currentRevision:prior.currentRevision,previousRevision:prior.previousRevision},h('4'));
  store.set(prefix+'recovery_approval',JSON.stringify(policy));store.set(prefix+'recovery_evidence',JSON.stringify(proof));
  if(opt.tamper)files.get(proof.id).text+=' ';
  if(opt.staleRef)store.delete(prefix+'recovery_approval');
  const env={now:()=>now,projectId:()=>cfg.projectId,get:k=>store.get(k)??null,readAppData:r=>files.get(r.id),hash:s=>digests.get(s),set(k,v){if(!locked)throw Error('UNLOCKED');writes++;store.set(k,v)},withUserLock(fn){if(locked)throw Error('NESTED');locked=true;try{return fn()}finally{locked=false}}};
  const ports={readSnapshot(){if(!locked)throw Error('UNLOCKED');count++;const t=now-100+count*20,live={...base,observedAt:t};if(count===(opt.driftAt??2))Object.assign(live,opt.drift??{});
   if(count===3&&opt.revoke)store.delete(prefix+'recovery_approval');
   return {prior,live,expected,lockObservation:{observedAt:t,metadata:{id:'file',version:live.version,ownedByMe:true,trashed:false,contentRestrictions:[{readOnly:true,restrictionTime:new Date(opt.rawDrift&&count===2?lockSince+1:lockSince).toISOString()}]}}};},
   readAuthorizationRefs(){auth++;return opt.noRefs?null:{proof,policy}},verifyOwnerAuthorization(){return !opt.denied},
   buildExistingRefreshInput(){return {expiresAt:opt.excess?now+60001:now+45000}},
   inspectCommit(){return {controlSha:h('9'),expiresAt:now+45000,sourceSha:base.sourceSha,headSha:opt.postDrift?h('0'):base.headSha,scheduleSha:base.scheduleSha,generation:4}}};
  return {env,ports,stats:()=>({count,writes,auth})};
 }
 let n=0;function check(a,b,label){eq(a,b,label);n++;}
 let f=fixture({normal:true});check(run(f.env,f.ports).outcome,'USE_EXISTING_NORMAL_CLOCK','normal');check(f.stats().auth,0,'normal no auth');
 f=fixture();check(run(f.env,f.ports).outcome,'RENEWED','valid');check(f.stats().count,3,'three real snapshots');check(f.stats().writes,1,'one locked CAS');
 for(const opt of [{noRefs:true},{denied:true},{drift:{version:'12493'}},{drift:{currentRevision:'55136'}},{drift:{scheduleSha:h('0')}},{rawDrift:true},{excess:true}]){
  f=fixture(opt);check(run(f.env,f.ports).outcome,'BLOCKED',JSON.stringify(opt));check(f.stats().writes,0,'no write');
 }
 for(const [opt,pattern] of [[{tamper:true},/DIGEST/],[{staleRef:true},/NOT_CURRENT/],[{revoke:true},/PRE_CAS_DRIFT/],[{driftAt:3,drift:{headSha:h('0')}},/PRE_CAS_DRIFT/],[{postDrift:true},/POSTCHECK/]]){
  f=fixture(opt);throws(()=>run(f.env,f.ports),pattern);n++;check(f.stats().writes,opt.postDrift?1:0,'write count');
 }
 const m={verified:true,scope:'LEGACY_WRITER_ONLY',handler:'runPendingTradeSnapshotRebuild'};
 check(registry(m,0,{ready:true}).status,'RETIRED_EXPECTED','retired absent');check(registry(m,1,{ready:true}).status,'RETIREMENT_STILL_REGISTERED','retired registered');
 check(registry(m,0,{ready:false}).mayInstall,true,'old path retained');check(registry(m,null,{ready:true}).mayInstall,false,'unknown inventory');check(registry({...m,handler:'other'},0,{ready:true}).expected,true,'other handler not retired');
 return n;
}
test('owner candidate orchestration with isolated stubs, pre-CAS observation and legacy registry',()=>assert.equal(suite(ctx._ownerRunFenceRebindCandidate734_,ctx._legacyRebuildRegistry734_,(a,b,label)=>assert.equal(a,b,label),(fn,p)=>assert.throws(fn,p)), 34));
