// Pure local packaging, no I/O beyond reading reviewed sources.
// This is not an installer or an OAuth/Cloud identity attestation.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
export const confirmedModules=Object.freeze([
 'independent-writer-gate','trigger-binding','confirmed-input-manifest',
 'confirmed-input-authority','confirmed-financial-calculator','confirmed-calculation-coordinator',
 'confirmed-portfolio-runtime','confirmed-operating-entry','confirmed-source-publication',
 'confirmed-owner-bootstrap','confirmed-device-mutation','confirmed-portable-backup','confirmed-regular-operations',
 'confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-archive-day','confirmed-owner-seibro-dividend734','confirmed-installation-entry'
]);
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
export function buildConfirmedInstallation({ownerAdapterSource,approvedPrivateDriveFileBackup=false,approvedOwnerSessionHealth=false}={}){
 if(typeof ownerAdapterSource!=='string'||!ownerAdapterSource.trim())throw Error('CONFIRMED_INSTALLATION_OWNER_ADAPTER_REQUIRED');
 // An explicit private owner factory is mandatory; no synthetic defaults.
 // Parsing and checking declarations is not an independent security review.
 const modules=confirmedModules.map(n=>[n+'.gs.txt',load(n)]);
 const source=modules.map(([,s])=>s).join('\n')+'\n'+ownerAdapterSource;
 const script=new vm.Script(source,{filename:'confirmed-Code.gs'});
 const ctx=vm.createContext({});
 // Do not execute installer-provided source at package-build time.
 // Instead parse the combined source and report the exact byte fingerprints.
 void script;void ctx;
 if(!/\bfunction\s+_confirmedInstalledOwnerPorts_\s*\(/.test(ownerAdapterSource))
  throw Error('CONFIRMED_INSTALLATION_OWNER_FACTORY_REQUIRED');
 const manifest={timeZone:'Asia/Seoul',runtimeVersion:'V8',exceptionLogging:'STACKDRIVER',
  // Default Apps Script Cloud projects enable Drive API via the advanced service.
  // Standalone runtime uses the REST port; the dependency does not widen OAuth scopes.
  dependencies:{enabledAdvancedServices:[{userSymbol:'Drive',serviceId:'drive',version:'v3'}]},
  oauthScopes:['https://www.googleapis.com/auth/drive.appdata','https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.scriptapp'],
  webapp:{executeAs:'USER_DEPLOYING',access:'MYSELF'}};
 if(approvedPrivateDriveFileBackup===true)manifest.oauthScopes.push('https://www.googleapis.com/auth/drive.file');
 if(approvedOwnerSessionHealth===true)manifest.oauthScopes.push('https://www.googleapis.com/auth/userinfo.email');
 const manifestText=JSON.stringify(manifest);
 const inventory=modules.map(([name,s])=>[name,hash(s)]).concat([['owner-adapter',hash(ownerAdapterSource)]]);
 const packageSha=hash(JSON.stringify([hash(source),hash(manifestText)]));
 return {files:[{name:'Code',type:'SERVER_JS',source},{name:'appsscript',type:'JSON',source:manifestText}],
  inventory,inventorySha:hash(JSON.stringify(inventory)),packageSha,
  installed:false,authorized:false,productionWrites:0};
}
