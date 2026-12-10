import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {isReviewedOwnerWindowSource,ownerWindowBaseSha} from './owner-window-patch.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const lf=s=>s.replace(/\r\n/g,'\n');
const norm=x=>Array.isArray(x)?x.map(norm):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
export const manifestDigest=s=>sha(JSON.stringify(norm(JSON.parse(s))));
export const observedBaseline=Object.freeze({
  version:376,serverName:'Code',
  server:'34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe',
  owner:'d28e449339d3618bd826a6be863d76528810de6eab4b938b62e8f6d91b937ed5',
  publishedManifest:'d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242',
  operatingManifest:'fbaf53100857a27028caee8886de160400992c0738fc6be77e3356e4bb18163d',
  package:'bf2109e18b01617ad98f6bf33494c80241c733d1de6053f46715b8bb3e4fef2d',
});
const require=(ok,code)=>{if(!ok)throw Error(code);};
const knownScopes=['drive.appdata','script.container.ui','script.external_request','script.scriptapp','spreadsheets']
  .map(s=>'https://www.googleapis.com/auth/'+s).sort();
function validateScope(manifest) {
 const s=JSON.parse(manifest);
 require(JSON.stringify([...s.oauthScopes].sort())===JSON.stringify(knownScopes),'UNAPPROVED_OAUTH_SCOPE');
 require(s.webapp?.executeAs==='USER_DEPLOYING'&&s.webapp?.access==='ANYONE_ANONYMOUS'&&!s.executionApi,'UNAPPROVED_WEB_ACCESS');
 require(JSON.stringify(norm(s.dependencies?.enabledAdvancedServices))===JSON.stringify(norm([
  {userSymbol:'Sheets',serviceId:'sheets',version:'v4'},{userSymbol:'Drive',serviceId:'drive',version:'v3'}
 ])),'UNAPPROVED_ADVANCED_SERVICE');
}
function readFiles(files,server,withOwner){
 const entries=new Map();
 for(const file of files??[]){
  require(file&&typeof file.source==='string'&&!entries.has(file.name),'UNREVIEWED_FILE_SET');
  entries.set(file.name,{name:file.name,type:file.type,source:file.source});
 }
 const m=entries.get('appsscript'),c=entries.get(server),o=entries.get('SnapshotMaintenanceOps');
 require(entries.size===(withOwner?3:2)&&m?.type==='JSON'&&c?.type==='SERVER_JS'&&
   (withOwner?o?.type==='SERVER_JS':!o),'UNREVIEWED_FILE_SET');
 return {manifest:m,code:c,owner:o};
}
// The old preflight accepted only the original helper and original HEAD
// manifest. Limit this distinct path to the independently inspected values.
export function inspectOperatingAppDataStage(input,baseline=observedBaseline){
 const {version,editor,published,source}=input;
 require(version===baseline.version,'DEPLOYED_VERSION_DRIFT');
 const e=readFiles(editor,baseline.serverName,true),p=readFiles(published,baseline.serverName,false);
 require(sha(lf(e.code.source))===baseline.server&&sha(lf(p.code.source))===baseline.server,'BASE_RUNTIME_DRIFT');
 require(sha(lf(e.owner.source).trim())===baseline.owner||
   (baseline.owner===ownerWindowBaseSha&&isReviewedOwnerWindowSource(e.owner.source)), 'UNREVIEWED_OWNER_SOURCE');
 require(manifestDigest(e.manifest.source)===baseline.operatingManifest&&manifestDigest(p.manifest.source)===baseline.publishedManifest,'MANIFEST_DRIFT');
 validateScope(e.manifest.source);
 const o=JSON.parse(e.manifest.source), old=JSON.parse(p.manifest.source);
 require(JSON.stringify(norm(o.webapp??null))===JSON.stringify(norm(old.webapp??null)),'WEB_AUDIENCE_DRIFT');
 const needle="const SNAPSHOT_BINDING_RELEASE_='"+baseline.package+"';";
 require(source.split(needle).length===2,'RUNTIME_FINGERPRINT_MISSING');
 require(sha(source.replace(needle,"const SNAPSHOT_BINDING_RELEASE_='@SNAPSHOT_WIRED_RELEASE@';"))===baseline.package,'RUNTIME_FINGERPRINT_MISMATCH');
 new vm.Script(source,{filename:'Code.gs'});
 const nextCode={...e.code,source};
 return {
  normalizedSourceSha:baseline.package,
  exactSourceSha:sha(source),
  baseVersion:baseline.version,
  forEditor:[e.manifest,nextCode,e.owner],
  // Neither real staged IDs nor owner functions used to run them belong in the published snapshot.
  forVersioned:[e.manifest,nextCode],
  requiresWriterFence:true, activatesStorage:false, productionWrites:0,
 };
}

export function planOperatingAppDataStage(input,baseline=observedBaseline){
 require(input.activeAppDataPointer===false&&input.activeLegacyMode==='LEGACY','LEGACY_ROUTE_NOT_VERIFIED');
 return inspectOperatingAppDataStage(input,baseline);
}
