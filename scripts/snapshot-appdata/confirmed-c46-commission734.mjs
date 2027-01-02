// Offline deterministic private commissioning unit. No live reads or installer.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {parse} from 'acorn';
import {pathToFileURL} from 'node:url';
const digest=s=>createHash('sha256').update(s).digest('hex');
// Conservative GAS deployment grammar, not a substitute for actual editor save.
export function validateGasUnit(text){
 parse(text,{ecmaVersion:2020,sourceType:'script'});
 new vm.Script(text);
}
export function referenceUnit(){
 const names=[['c15-dependency734','_c15ReferenceParent734_'],['c15-source-frontier734','_makeConfirmedC15Adapter734_'],['c15-dependency734','_runConfirmedC15Owner734_']];
 const parts=[],declarations=[];
 for(const [file,name] of names){
  const source='confirmed-c46-reference734.gs.txt',ctx=vm.createContext({});
  vm.runInContext(readFileSync(new URL(source,import.meta.url),'utf8'),ctx);
  const code=ctx[name].toString();
  const base=vm.createContext({});
  vm.runInContext(readFileSync(new URL('confirmed-'+file+'.gs.txt',import.meta.url),'utf8'),base);
  declarations.push({source,name,before:base[name]?digest(base[name].toString()):null,sha256:digest(code)});parts.push(code);
 }
 const text=parts.join('\n')+'\n';
 validateGasUnit(text);
 return {text,manifest:{mode:'ADD_HELPER_REPLACE_TWO_EXACT_DECLARATIONS',sha256:digest(text),declarations}};
}
export function commissionUnit(active=false){
 const files={
  'c46-native734':'_c46Commission734_ _c46CommissionGrant734_ _c46GrantNamespace734_ _c46GrantRecordPort734_ _c46RetainedHandoff734_ _c46NativeRouteStore734_ _c46NativeProofPort734_ _c46LocalPinMetadata734_ _c46ReadRetained734_ _c46RetainedPreflight734_',
  'c46-common-lineage734':'_makeConfirmedInstalledOwnerPorts_ _confirmedInstalledOwnerGasEnv734_ _c46FinancialArchiveVersion734_',
  'c46-independent-lanes734':'_makeC46LineageAudit734_ _c46JointComponentAudit734_',
  'c4-storage734':'_makeC4Storage734_ _makeC4GasStorageTransport734_ _c41Wire734_ _c46IdStore734_ _c46IdSeed734_',
  'source-publication':'_issueJointCashRecord734_'+(active?' _jointCalendarDay734_':''),
  'portable-backup':'_confirmedVersionProof734_ _confirmedEvidenceHistoryPage734_ _confirmedEvidenceProofIndex734_ _confirmedPortableEvidenceKind734_ _confirmedPortableEvidenceBody734_ _confirmedEvidenceReceiptBinding734_ _confirmedEvidenceReceiptOnly734_ _confirmedEvidenceReceiptKind734_ _confirmedStandaloneEvidenceKind734_ _confirmedCanonicalEvidenceRefSet734_ _confirmedOwnerEvidenceTargets734_',
  'installed-owner-ports':'_confirmedBackupMarketReceiptResolver734_ _confirmedBackupCollectionPointers734_ _ownerReadAppDataMetadata734_ _ownerControlEnvelopeGasRead734_ _withConfirmedScheduledUserLock734_ _ownerAppDataEnvelopeCodec734_ _ownerControlEnvelopeName734_'
 };
 const declarations=[],parts=[];
 for(const [file,names] of Object.entries(files)){
  const source='confirmed-'+file+'.gs.txt',ctx=vm.createContext({});
  vm.runInContext(readFileSync(new URL(source,import.meta.url),'utf8'),ctx);
  for(const name of names.split(' ')){
   let code=Function.prototype.toString.call(ctx[name]);
   if(!active&&name==='_makeConfirmedInstalledOwnerPorts_'){
    // The audit-only projection has no scheduled business capability.
    const start=code.indexOf('c46:(rec,state,control,pin)=>{'),end=code.indexOf("evidenceRegistryVersion:'COMMON_REFERENCE_CALENDAR_V1'",start);
    if(start<0||end<start||!code.slice(start,end).includes('_c46NativeScheduled734_'))throw Error('OWNER_OVERLAY_DRIFT');
    code=code.slice(0,start)+code.slice(end);
   }
   if(parts.includes(code)||!code.startsWith('function '+name+'('))throw Error(name);
   declarations.push({source,name,sha256:digest(code)});parts.push(code);
  }
 }
 // Trace exact declarations from the same overlays as the mixed GAS tests.
 // Keep legacy globals untouched, even when a candidate declaration shadows one.
 const refs=t=>[...new Set(t.match(/\b_[A-Za-z0-9]+_\b/g))];
 const symbols=new Map();
 for(const file of [...(active?['c46-owner-transfer734','c46-terms-producer734','c46-cold734','portable-backup','c2-owner734','c46-dependency-plan734','c46-historical-effects734','c46-reference734']:[]),'c4-display734','c4-control734','c4-backup734','c4-packed-runtime734','c4-raw-pack734',
  'c4-checkpoint-calculator734','c42-public-nav734','c42-changed-input734','c42-release-connection734',
  'c45-autonomous-control734','c45-physical-connection734','c45-unified-process734',
  'c46-common-lineage734','c46-independent-lanes734','c46-native734','c46-business734']){
  const source='confirmed-'+file+'.gs.txt',ctx=vm.createContext({});
  vm.runInContext(readFileSync(new URL(source,import.meta.url),'utf8'),ctx);
  for(const [name,fn] of Object.entries(ctx))if(typeof fn==='function'&&(file!=='c46-reference734'||name==='_c15ReferenceParent734_'))symbols.set(name,{source,code:fn.toString()});
 }
 const roots=active?['_c46OwnerTransfer734_','_c46ColdRecover734_','_c46Cold734_','_c46ColdProjection734_','_c46ColdArchive734_','_c46ColdReview734_','_c46Callback734_','_makeC46GasCommonCandidate734_','_c46InspectPreservation734_']:[];
 const queue=new Set([...roots,...refs(parts.join('\n'))]);
 for(const name of queue){
  if(declarations.some(d=>d.name===name)||!symbols.has(name))continue;

  const {source,code}=symbols.get(name);
  declarations.push({source,name,sha256:digest(code)});parts.push(code);
  for(const dep of refs(code))queue.add(dep);
 }
 const body=parts.join('\n');
 const text=active?
  'function _ownerC46Runtime734_(){\n'+body+'\nreturn {transfer:_c46OwnerTransfer734_,projectCold:_c46ColdProjection734_,recoverCopy:_c46ColdRecover734_,cold:_c46Cold734_,callback:_c46Callback734_,connect:_makeC46GasCommonCandidate734_,inspectPreservation:_c46InspectPreservation734_,inspectOutstanding:_c46Outstanding734_,verifyHooks:_c46VerifiedTransitionHooks734_,hooksQuiescent:_c46HookQuiescence734_};\n}\n'+
  'function _c46Callback734_(role,event,legacy){return _ownerC46Runtime734_().callback(role,event,legacy);}\n':
  'function _ownerC46Inactive734_(action,page){\n'+body+'\nreturn _c46Commission734_(action,page);\n}\n';
 validateGasUnit(text);
 const external=refs(body).filter(n=>n!=='_c45_'&&n!=='_ownerC46Runtime734_'&&!declarations.some(d=>d.name===n)).sort();
 return {text,manifest:{unit:active?'OwnerC46Runtime734.gs':'OwnerC46Inactive734.gs',sha256:digest(text),declarations,external,...(active?{referenceAdapter:referenceUnit().manifest}:{})}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {text,manifest}=process.argv.includes("--reference")?referenceUnit():commissionUnit(process.argv.includes("--runtime"));
 if(!process.argv.includes('--reference')&&!process.argv.includes('--runtime')&&!process.argv.includes('--source'))manifest.runtime=commissionUnit(true).manifest;
 process.stdout.write(process.argv.includes('--source')?text:JSON.stringify(manifest,null,2)+'\n');
}
