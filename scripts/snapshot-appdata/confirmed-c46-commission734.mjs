// Offline deterministic private commissioning unit. No live reads or installer.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
const digest=s=>createHash('sha256').update(s).digest('hex');
export function commissionUnit(){
 const files={
  'c46-native734':'_c46Commission734_ _c46RetainedHandoff734_ _c46NativeRouteStore734_ _c46NativeProofPort734_ _c46LocalPinMetadata734_ _c46ReadRetained734_ _c46RetainedPreflight734_',
  'c46-common-lineage734':'_makeConfirmedInstalledOwnerPorts_ _confirmedInstalledOwnerGasEnv734_',
  'c46-independent-lanes734':'_makeC46LineageAudit734_ _c46JointComponentAudit734_',
  'c4-storage734':'_makeC4Storage734_ _makeC4GasStorageTransport734_ _c41Wire734_ _c46IdStore734_ _c46IdSeed734_',
  'portable-backup':'_confirmedEvidenceHistoryPage734_ _confirmedEvidenceProofIndex734_ _confirmedPortableEvidenceKind734_ _confirmedPortableEvidenceBody734_ _confirmedEvidenceReceiptBinding734_ _confirmedEvidenceReceiptOnly734_ _confirmedEvidenceReceiptKind734_ _confirmedStandaloneEvidenceKind734_ _confirmedCanonicalEvidenceRefSet734_ _confirmedOwnerEvidenceTargets734_',
  'installed-owner-ports':'_confirmedBackupMarketReceiptResolver734_ _confirmedBackupCollectionPointers734_ _ownerReadAppDataMetadata734_ _ownerControlEnvelopeGasRead734_ _withConfirmedScheduledUserLock734_ _ownerAppDataEnvelopeCodec734_ _ownerControlEnvelopeName734_'
 };
 const declarations=[],parts=[];
 for(const [file,names] of Object.entries(files)){
  const source='confirmed-'+file+'.gs.txt',ctx=vm.createContext({});
  vm.runInContext(readFileSync(new URL(source,import.meta.url),'utf8'),ctx);
  for(const name of names.split(' ')){
   const code=Function.prototype.toString.call(ctx[name]);
   if(parts.includes(code)||!code.startsWith('function '+name+'('))throw Error(name);
   declarations.push({source,name,sha256:digest(code)});parts.push(code);
  }
 }
 const text='function _ownerC46Inactive734_(action,page){\n'+parts.join('\n')+'\nreturn _c46Commission734_(action,page);\n}\n';
 new vm.Script(text);
 const external=[...new Set(text.match(/\b_[A-Za-z0-9]+_\b/g))].filter(n=>!declarations.some(d=>d.name===n)&&n!=='_ownerC46Inactive734_').sort();
 return {text,manifest:{unit:'OwnerC46Inactive734.gs',sha256:digest(text),declarations,external}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {text,manifest}=commissionUnit();
 process.stdout.write(process.argv[2]==='--source'?text:JSON.stringify(manifest,null,2)+'\n');
}
