import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parse} from 'acorn';
import {fileWitness,sha256 as hash,compileC2Release,verifyCandidateDeclarations,buildRegistry,buildBridgeWrappers,descriptorBinding,buildBootstrap,buildOwnerBootstrapHelper,RELEASE_ENTRIES} from './confirmed-c2-release-bundle734.mjs';
const read=f=>fs.readFileSync(new URL('./'+f,import.meta.url),'utf8');
const bridge=read('confirmed-c2-release-bridge734.gs.txt');
const canon=JSON.stringify,rawConsumerSha=hash('raw consumer'),rawCodeSha=hash('raw code');
const declaration=(source,name)=>{
 const s=source.replace(/\r\n/g,'\n'),a=parse(s,{ecmaVersion:'latest'}).body.filter(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
 assert.equal(a.length,1,name);return s.slice(a[0].start,a[0].end);
};
function fixture(){
 const oldNames=['_rollingPublicationConsumerSha734_','runConfirmedC15Dispatcher734',...Array.from({length:8},(_,i)=>'_selected'+i+'_'),'_confirmedInputGasPort_','_runConfirmedScheduledBackup_'];
 const newNames=['_c2CodeSha734_','_c15ExactApprovedSourceOnly734_','_c2Transition734_','_c2CommitRoute734_',...Array.from({length:13},(_,i)=>'_new'+i+'_')];
 const old=oldNames.map(n=>'function '+n+'(){return "OLD";}');
 const after=[...oldNames,...newNames].map(n=>n==='_rollingPublicationConsumerSha734_'?'function '+n+'(hash){return hash("raw consumer");}':
  n==='_c2CodeSha734_'?'function '+n+'(hash){return hash("raw code");}':
  n==='runConfirmedC15Dispatcher734'?'function '+n+'(event){return _unchangedCaller_(event);}':
  n==='_c2Transition734_'?'function '+n+'(){return {preview:true,writes:0};}':
  n==='_c2CommitRoute734_'?'function '+n+'(env,cfg,props,port,ports,grant,rollback){return {grant:grant.sha,rollback,writes:0};}':
  'function '+n+'(){return "NEW";}');
 const deps=Array.from({length:52},(_,i)=>'function _dep'+i+'_(){return '+i+';}');
 const depsMap=Object.fromEntries(deps.map((s,i)=>['_dep'+i+'_',{sha:hash(s),file:'deps'}]));
 const globals=['function _unchangedCaller_(event){return _selected0_()+":"+event.triggerUid;}',
  'function runConfirmedPortableBackup2230(){return _selected1_();}',
  'function ownerRefreshSingleWriterClock734(){return _selected2_();}',
  'function _makeConfirmedInputAuthority_(){return {};}','function _confirmedInstalledPorts_(){return {};}', 'function _ownerLease734Renew_(){}','function _refreshConfirmedC15Projection734_(){}','function _makeConfirmedInstalledOwnerPorts_(){}','function _makeConfirmedPortfolioRuntime_(){}','function _unrelatedUiHtml_(){return "LARGE UI NOT NEEDED";}'];
 const files=[{name:'appsscript',type:'JSON',source:'{}'},{name:'Code',type:'SERVER_JS',source:[...old,...globals,...deps].join('\n')},{name:'Index',type:'HTML',source:'<b>unchanged</b>'}];
 const manifest={candidateOnly:true,integratedSelection:{requiresWholeMixedImage:true,declarations:[...oldNames,...newNames].map((name,i)=>({name,overlay:'overlay',before:i<12?hash(old[i]):null,after:hash(after[i])}))},dependencies:depsMap};
 return {files,originalWitness:fileWitness(files),manifest,overlays:{overlay:after.join('\n')},rawConsumerSha,rawCodeSha};
}
let f=fixture(),bundle=compileC2Release(f);
function runtime(b=bundle){
 const x=vm.createContext({}),pins=new Map(),records=new Map(),calls={read:0},clock={now:1000},cfg={epoch:'fixture',projectId:'fixture-project'};
 x._confirmedInputCanonical_=canon;x.PropertiesService={getScriptProperties:()=>({})};
 x._ownerControlRecordGasEnv1680_=()=>({hash,now:()=>clock.now,projectId:()=>cfg.projectId,get:k=>pins.get(k)??null});
 x._readJointCashRecord734_=(env,cfg,ref,kind)=>{calls.read++;const v=records.get(ref.sha);assert.equal(v.kind,kind);return v};
 vm.runInContext(b.inactiveGs+'\n'+bridge+'\n'+buildBridgeWrappers(b.descriptor)+'\n'+buildRegistry([b.descriptor]),x);
 const w=x._ownerC2ReleaseWrappers734_(),env=x._ownerControlRecordGasEnv1680_();
 const bridgeSha=x._ownerC2ReleaseBridgeSha734_(env,w),consumerSha=descriptorBinding(b.descriptor,bridgeSha);
 const set=(key,value)=>pins.set('confirmed_install_fixture_'+key,JSON.stringify(value));
 const approvalRef={sha:hash('approval')},controlRef={sha:hash('control')};
 pins.set('confirmed_install_config_v1',JSON.stringify(cfg));
 set('control_ref',controlRef);set('c15_owner_approval_ref',approvalRef);
 const approval={kind:'c15-approval-734',consumerSha,ownerApproved:true,approvalReceipt:'issue734-comment-1234',approvedAt:900,expiresAt:2000};
 records.set(approvalRef.sha,approval);records.set(controlRef.sha,{kind:'control',c15ApprovalSha:approvalRef.sha});
 return {x,pins,records,clock,calls,set,approval,approvalRef,controlRef,bridgeSha,consumerSha};
}
test('pinned repository 29 candidate declarations and 52 dependencies hash exactly',()=>{
 const m=JSON.parse(read('confirmed-c2-owner734.json')),names=new Set([...m.integratedSelection.declarations.map(r=>r.overlay),...Object.values(m.dependencies).map(d=>d.file)]);
 const sources=Object.fromEntries([...names].map(n=>[n,read(n)]));
 assert.equal(verifyCandidateDeclarations(m,sources).length,29);
 for(const [n,d] of Object.entries(m.dependencies))assert.equal(hash(declaration(sources[d.file],n)),d.sha,n);
 assert.equal(Object.keys(m.dependencies).length,52);
});
test('exact synthetic original and mixed image, old globals untouched by inactive load',()=>{
 const x=vm.createContext({});
 vm.runInContext(f.files[1].source,x);
 assert.equal(x._selected0_(),'OLD');
 vm.runInContext(bundle.inactiveGs,x);
 assert.equal(x._selected0_(),'OLD');
 assert.equal(x._c15ExactApprovedSourceOnly734_,undefined);
 assert.equal(bundle.descriptor.originalFiles.length,f.files.length);
 assert.equal(bundle.descriptor.mixedFiles.length,f.files.length+1);
 assert.equal(bundle.mixedImage.find(t=>t.name==='Index').source,f.files[2].source);
 assert.ok(bundle.descriptor.closureNames.includes('_unchangedCaller_'));
 assert.ok(bundle.descriptor.excludedNames.includes('_unrelatedUiHtml_'));
 assert.ok(!bundle.inactiveGs.includes('LARGE UI NOT NEEDED'));
});
test('real candidate bytes and dependency closure compile inside dormant factory without global name collision',()=>{
 const m=JSON.parse(read('confirmed-c2-owner734.json')),of=Object.fromEntries([...new Set([...m.integratedSelection.declarations.map(r=>r.overlay),...Object.values(m.dependencies).map(d=>d.file)])].map(n=>[n,read(n)]));
 // Historical actual source is private; synthetic original only, exact latest
 // selected/dependency function bodies. No external calls or live proof.
 const rows=m.integratedSelection.declarations.map(r=>({...r,before:r.before===null?null:hash('function '+r.name+'(){return "OLD";}')}));
 const changed=new Set(rows.map(r=>r.name));
 const originals=rows.filter(r=>r.before!==null).map(r=>'function '+r.name+'(){return "OLD";}');
 const deps=Object.entries(m.dependencies).filter(([n])=>!changed.has(n)).map(([n,d])=>declaration(of[d.file],n));
 for(const n of [...RELEASE_ENTRIES,'_confirmedInstalledPorts_'])if(!changed.has(n)&&!m.dependencies[n])originals.push('function '+n+'(){return "OLD";}');
 const files=[{name:'appsscript',type:'JSON',source:'{}'},{name:'SyntheticOriginal',type:'SERVER_JS',source:[...originals,...deps].join('\n\n')}];
 const result=compileC2Release({files,originalWitness:fileWitness(files),manifest:{...m,integratedSelection:{...m.integratedSelection,declarations:rows}},overlays:of,rawConsumerSha:hash('fixture-not-live'),rawCodeSha:hash('fixture-not-live')});
 const x=vm.createContext({});vm.runInContext(files[1].source,x);vm.runInContext(result.inactiveGs,x);
 assert.equal(x.runConfirmedC15Dispatcher734(),'OLD');assert.equal(x._c2Dispatcher734_,undefined);
 assert.equal(typeof x[result.descriptor.factoryName],'function');
});
test('exact file witness disallows an omitted original',()=>assert.throws(()=>compileC2Release({...f,files:f.files.slice(0,-1)}),/ORIGINAL_FILE_WITNESS/));
test('altered candidate declaration is rejected',()=>assert.throws(()=>compileC2Release({...f,overlays:{overlay:f.overlays.overlay.replace('return "NEW"','return "MUTATED"')}}),/AFTER_SHA/));
test('a freshly read but mismatched original function is rejected',()=>{
 const files=f.files.map(o=>({...o,source:o.source.replace('return "OLD"','return "DRIFT"')}));
 assert.throws(()=>compileC2Release({...f,files,originalWitness:fileWitness(files)}),/BEFORE_SHA/);
});
test('unselected dependency drift is rejected',()=>{
 const files=f.files.map(o=>({...o,source:o.source.replace('function _dep0_(){return 0;}','function _dep0_(){return 99;}')}));
 assert.throws(()=>compileC2Release({...f,files,originalWitness:fileWitness(files)}),/DEPENDENCY_SHA/);
});
test('optional global name collision is rejected before addition',()=>{
 const files=f.files.map(o=>o.name==='Code'?{...o,source:o.source+'\nfunction _c15ExactApprovedSourceOnly734_(){}'}:o);
 assert.throws(()=>compileC2Release({...f,files,originalWitness:fileWitness(files)}),/NEW_COLLISION/);
});
test('effectful top-level initialization rejected',()=>{
 const files=f.files.map(o=>o.name==='Code'?{...o,source:o.source+'\nconst bad=UrlFetchApp.fetch("x");'}:o);
 assert.throws(()=>compileC2Release({...f,files,originalWitness:fileWitness(files)}),/EFFECTFUL_INITIALIZER/);
});
test('new release traverses unchanged lexical caller into changed function, with exact consumer/code binding',()=>{
 const r=runtime();
 assert.equal(r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),'NEW:uid');
 assert.equal(r.x._rollingPublicationConsumerSha734_(hash),r.consumerSha);
 assert.equal(r.x._ownerC2ReleaseProbe734_(r.consumerSha).rawCodeSha,rawCodeSha);
});
test('closed control performs zero immutable reads and zero work',()=>{
 const r=runtime();r.set('control_ref',null);
 assert.equal(r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}).outcome,'C2_RELEASE_CONTROL_CLOSED');
 assert.equal(r.calls.read,0);
 assert.equal(r.x._ownerC2ReleaseProbe734_(r.consumerSha).consumerSha,r.consumerSha);
});
test('unapproved or expired active scope never runs a release',()=>{
 const r=runtime();r.approval.ownerApproved=false;
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/ACTIVE_AUTHORITY/);
 r.approval.ownerApproved=true;r.clock.now=2000;
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/ACTIVE_AUTHORITY/);
});
test('active approval digest mismatches control: blocked',()=>{
 const r=runtime();r.records.get(r.controlRef.sha).c15ApprovalSha=hash('other');
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/ACTIVE_AUTHORITY/);
});
test('unapproved release binding or code drift: blocked',()=>{
 const r=runtime();r.approval.consumerSha=hash('unknown');
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/UNAPPROVED_OR_AMBIGUOUS/);
 r.approval.consumerSha=r.consumerSha;
 r.x[bundle.descriptor.factoryName]=vm.runInContext('(function '+bundle.descriptor.factoryName+'(){throw Error("untrusted")})',r.x);
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/FACTORY_SHA/);
});
test('extra dormant static registry entry does not change old approved binding',()=>{
 const r=runtime(),other={...bundle.descriptor,releaseId:hash('another dormant release'),factoryName:'_ownerC2ReleaseBundle734_other_'};
 r.x[other.factoryName]=vm.runInContext('(function '+other.factoryName+'(){throw Error("should remain inactive")})',r.x);
 vm.runInContext(buildRegistry([bundle.descriptor,other]),r.x);
 assert.equal(r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),'NEW:uid');
 assert.equal(r.x._ownerC2ReleaseProbe734_(r.consumerSha).consumerSha,r.consumerSha);
});
test('actual mutable pin drift between selection and dispatch stops effect',()=>{
 const r=runtime(),original=r.x._ownerC2ReleaseRegistry734_;
 r.x._ownerC2ReleaseRegistry734_=()=>{r.set('control_ref',{sha:hash('changed')});return original()};
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/DRIFT/);
});
test('bridge function drift changes binding, old approval cannot authorize',()=>{
 const r=runtime();r.x._ownerC2ReleaseProbe734_=()=>({fake:true});
 assert.throws(()=>r.x.runConfirmedC15Dispatcher734({triggerUid:'uid'}),/UNAPPROVED_OR_AMBIGUOUS/);
});

test('one-time bootstrap emits exact staged, wrapper-only and rollback images plus dynamic full-file proof',()=>{
 const template=read('confirmed-c15-repeat-rebind734.gs.txt'),b=compileC2Release({...f,rebindTemplate:template}),p=buildBootstrap(b,bridge);
 const helper=buildOwnerBootstrapHelper(template,b,p);
 assert.equal(p.stagedFiles.length,f.files.length+2);
 assert.equal(p.bootstrapFiles.length,p.stagedFiles.length);
 assert.deepEqual(fileWitness(p.rollbackImage),p.stagedFiles);
 assert.equal(p.codeGuards.filter(r=>r[1]!==r[2]).length,b.descriptor.entries.length);
 assert.ok(p.codeGuards.some(r=>r[0]==='_c15ExactApprovedSourceOnly734_'&&r[1]===null&&r[2]===null));
 assert.ok(helper.includes(JSON.stringify(p.originalFiles.map(x=>x.sha))));
 assert.ok(helper.includes('chosen.release.ownerOpenCore'));
 assert.ok(helper.includes('function _ownerC2OperatorContract734_()'));
 assert.ok(helper.includes('function _ownerC2OperatorActual734_(req)'));
 assert.ok(helper.includes('retainExpiredObservationOnly:disposition'));
 assert.ok(helper.includes('chosen.release.entries._confirmedInputGasPort_'));
 assert.ok(!helper.includes('5a90727a4f0121aada821d0f22611a2f78ddb174d11a46ebcc811bed6c9ba99d'));
 const x=vm.createContext({});for(const file of p.stagedImage.filter(x=>x.type==='SERVER_JS'))vm.runInContext(file.source,x);
 assert.equal(x._selected0_(),'OLD');
 assert.equal(x._c15ExactApprovedSourceOnly734_,undefined);
 const y=vm.createContext({_confirmedInputCanonical_:canon});for(const file of p.bootstrapImage.filter(x=>x.type==='SERVER_JS'))vm.runInContext(file.source,y);
 const bridgeSha=y._ownerC2ReleaseBridgeSha734_({hash},y._ownerC2ReleaseWrappers734_());
 // canonical function supplied by the actual project; fixture should inject.
 assert.equal(bridgeSha,p.bridgeSha);
});
test('private route preview and exact grant commit reach existing C2 route API, not a Writer',()=>{
 const r=runtime();
 const prev=r.x._ownerC2ReleaseRoute734_('PREVIEW');assert.equal(prev.preview,true);assert.equal(prev.writes,0);
 assert.throws(()=>r.x._ownerC2ReleaseRoute734_('COMMIT'),/ROUTE_PHASE/);
 const grant={sha:hash('exact-route-grant')};
 assert.equal(r.x._ownerC2ReleaseRoute734_('COMMIT',grant).grant,grant.sha);
 assert.equal(r.x._ownerC2ReleaseRoute734_('ROLLBACK',grant).rollback,true);
 r.set('control_ref',null);assert.throws(()=>r.x._ownerC2ReleaseRoute734_('COMMIT',grant),/CONTROL_CLOSED/);
});
test('CRLF and LF bridge source produce identical staged and bootstrap guard vectors and helper',()=>{const template=read('confirmed-c15-repeat-rebind734.gs.txt'),b=compileC2Release({...f,rebindTemplate:template});const x=buildBootstrap(b,bridge),y=buildBootstrap(b,bridge.replace(/\r?\n/g,'\r\n'));assert.deepEqual(y.codeGuards,x.codeGuards);assert.deepEqual(y.clockGuards,x.clockGuards);assert.deepEqual(y.stagedFiles,x.stagedFiles);assert.deepEqual(y.bootstrapFiles,x.bootstrapFiles);assert.equal(buildOwnerBootstrapHelper(template,b,y),buildOwnerBootstrapHelper(template,b,x));assert.equal(y.consumerSha,x.consumerSha);});
