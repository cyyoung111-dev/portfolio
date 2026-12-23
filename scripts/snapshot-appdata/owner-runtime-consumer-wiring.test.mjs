import {test as nodeTest} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {patchLegacyRebuildOwners,patchWriterRenewalOwner,patchWriterRenewalArchiveContinuity734} from './owner-runtime-consumer-wiring.mjs';
const [POLICY,ADAPTER]=['owner-fence-recovery-candidate','owner-fence-rebind-adapter-candidate'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'));

const sampleCode='function _ensurePendingTradeSnapshotRebuildTrigger(autoFix) {\n  var found = ScriptApp.getProjectTriggers().filter(function(t) {\n    return t.getHandlerFunction() === "runPendingTradeSnapshotRebuild";\n  });\n  if (!autoFix) return found.length === 1;\n  if (!found.length) { installed++; return true; }\n  return true;\n}\nfunction daily(fix){return _ensurePendingTradeSnapshotRebuildTrigger(fix);}\nfunction status(){return daily(false);}\n';
const sampleMaintenance='function audit(){\n  var expected=["runPendingTradeSnapshotRebuild"],rows=triggerRows;\n  var missing=expected.filter(function(n){return rows.filter(function(r){return r.name===n;}).length!==1;});\n  var mismatched=rows.filter(function(r){return r.kind!=="CLOCK";}).map(function(r){return r.name;});\n  console.log(JSON.stringify({status:missing.length||mismatched.length?"NOT_OK":"OK"}));\n}';
const clock='function renew(){\n const fail=x=>{throw Error(x)};const ref={sha:"r"},c={expiresAt:40},fence={sourceVersion:"12490"},x={},live={metadata:{version:version}},state={uid:"clock"},inventory=[],a={inspect:()=>null},before=null,at=0,manual=true,target=60,records={},later=x=>x;\n if(false||live.metadata.version!==fence.sourceVersion||badLock)fail("LOCK_OR_FENCE");\n const schedule=read(c.scheduleApprovalRef);\n if(!manual&&c.expiresAt-at>26*60000)return {outcome:"UNCHANGED"};\n const next=_ownerRefreshFromManagementGas1680_(ref,{lockObservation:live,expiresAt:target,exclusion:later(x),records});\n return next;\n}';
const policy = POLICY + '\n' + ADAPTER;
const L=patchLegacyRebuildOwners(sampleCode,sampleMaintenance);
const handler="runPendingTradeSnapshotRebuild",safety=Object.fromEntries(['newWriterConfirmed','originalReadOnly','newRebuildVerified','exactRestoreV378','legacyInstallerQuarantined','statusConsumersMigrationVerified','briefingIndependentVerified','manualRecoveryPreserved'].map(k=>[k,true]));
const manifest={verified:true,scope:"LEGACY_WRITER_ONLY",handler};
const results=[];
function test(name,fn){try{fn();results.push([name,true])}catch(e){results.push([name,false,e.message]);}}
function eq(x,y){if(x!==y)throw Error(JSON.stringify({actual:x,expected:y}));}
function leg(count,readEvidence){
 const triggerRows=Array.from({length:count},()=>({name:handler,kind:'CLOCK'}));
 return new Function('triggerRows','_legacyRebuildReadVerifiedOwnerEvidence734_', 'let installed=0, last;const ScriptApp={getProjectTriggers:()=>triggerRows.map(r=>({getHandlerFunction:()=>r.name}))};const console={log:s=>last=JSON.parse(s).status};\n'+policy+'\n'+L.code+'\n'+L.maintenance+'\nconst noRepair=status(),fixed=daily(true);audit();return {noRepair,fixed,last,installed};')(triggerRows,readEvidence);
}
test('approved retired absence: installer and both state paths agree',()=>{const v=leg(0,()=>({manifest,safety}));eq(v.fixed,true);eq(v.noRepair,true);eq(v.last,'OK');eq(v.installed,0)});
test('retirement evidence unavailable: no accidental reinstall',()=>{const v=leg(0,()=>{throw Error('EVIDENCE_UNAVAILABLE')});eq(v.fixed,false);eq(v.noRepair,false);eq(v.last,'NOT_OK');eq(v.installed,0)});
test('approved retirement still registered: reported with no mutation',()=>{const v=leg(1,()=>({manifest,safety}));eq(v.fixed,false);eq(v.last,'NOT_OK');eq(v.installed,0)});
test('no bridge: preserve old behavior',()=>{const v=leg(0);eq(v.fixed,true);eq(v.noRepair,false);eq(v.installed,1)});
test('installed bridge explicitly confirms active state: preserve old behavior',()=>eq(leg(0,()=>({mode:'ACTIVE'})).installed,1));
test('unverified briefing dependency blocks repair and healthy status',()=>{const v=leg(0,()=>({manifest,safety:{...safety,briefingIndependentVerified:false}}));eq(v.installed,0);eq(v.last,'NOT_OK')});
test('source drift and double application refuse to patch',()=>{let failed=0;for(const [c,m] of [[L.code,L.maintenance],[sampleCode,sampleMaintenance.replace('var missing','var noAnchor')]])try{patchLegacyRebuildOwners(c,m)}catch(_){failed++}eq(failed,2)});
const C=patchWriterRenewalOwner(clock);
function run(version,badLock,bind,rebind){
 let reads=0,normal=0,recover=0;
 const run=new Function('version','badLock','read','_ownerRefreshFromManagementGas1680_','_ownerFenceRebindRenewalPorts734_','_ownerRunFenceRebindCandidate734_', 'const env={},cfg={};'+C+'\nreturn renew();');
 const result=run(version,badLock,()=>++reads,()=>{normal++;return {outcome:'NORMAL'}},bind,rebind===undefined?()=>{recover++;return {outcome:'RENEWED',controlSha:'s'}}:rebind);
 return {result,reads,normal,recover};
}
test('unchanged Drive version does not read recovery provider',()=>{const v=run('12490',false,()=>{throw Error('UNEXPECTED')});eq(v.normal,1);eq(v.recover,0)});
test('version-only drift uses guarded rebind without a second normal CAS',()=>{const v=run('12492',false,x=>{eq(x.ref.sha,'r');return {fixture:true}});eq(v.normal,0);eq(v.recover,1);eq(v.result.outcome,'RENEWED')});
for(const [label,v,locked,port,rebind,want] of [
 ['missing installed recovery port','12492',false,undefined,undefined,'OLD_FENCE'],
 ['missing trusted owner approval','12492',false,()=>({}),()=>({outcome:'BLOCKED',reason:'OWNER_REVIEW_REQUIRED'}),'OLD_FENCE_OWNER_REVIEW_REQUIRED'],
 ['unlocked source even with recovery adapter','12492',true,()=>{throw Error('UNEXPECTED')},undefined,'LOCK_OR_FENCE']])
 test(label,()=>{let got;try{run(v,locked,port,rebind)}catch(e){got=e.message}eq(got,want)});
for(const [name,ok,detail] of results) nodeTest(name,()=>assert.equal(ok,true,detail));
assert.equal(results.length,12);

nodeTest('archive renewal patch uses the verified source-only transition without weakening expiry or CAS',()=>{
 const source="function renew(){if(c.expiresAt<=at)fail('NOT_CURRENT_CONFIRMED');_ownerCheckCurrentReadiness734_(ready,before.source,cfg,at);if(!eq(a.inspect(),before)||!eq(j(cp),ref))fail('PRECOMMIT_DRIFT');}";
 const installed=patchWriterRenewalArchiveContinuity734(source);
 assert.ok(installed.includes('_ownerCheckArchiveRenewalReadiness734_(env,cfg,a,ref,ready,before.source,at);'));
 assert.equal(installed.replace('_ownerCheckArchiveRenewalReadiness734_(env,cfg,a,ref,ready,before.source,at);','_ownerCheckCurrentReadiness734_(ready,before.source,cfg,at);'),source);
 assert.throws(()=>patchWriterRenewalArchiveContinuity734(installed),/ANCHOR/);
 assert.throws(()=>patchWriterRenewalArchiveContinuity734(source.replace("c.expiresAt<=at","false")),/ANCHOR/);
});
