import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {manifestDigest,planOperatingAppDataStage} from './production-stage-plan.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const fixtures=({scope,extra}={})=>{
 const fn=(name,type,source)=>({name,type,source});
 const webapp={executeAs:'USER_DEPLOYING',access:'ANYONE_ANONYMOUS'};
 const pub=JSON.stringify({webapp});
 const next=JSON.stringify({webapp,oauthScopes:['drive.appdata','script.container.ui','script.external_request','script.scriptapp','spreadsheets',...(scope?[scope]:[])].map(x=>'https://www.googleapis.com/auth/'+x),
  dependencies:{enabledAdvancedServices:[{userSymbol:'Sheets',serviceId:'sheets',version:'v4'},{userSymbol:'Drive',serviceId:'drive',version:'v3'}]}});
 const old='function existing() {}', helper='function snapshotOpsReadiness() {}';
 const template="const SNAPSHOT_BINDING_RELEASE_='@SNAPSHOT_WIRED_RELEASE@';";
 const baseline={version:376,serverName:'Code',server:sha(old),owner:sha(helper),publishedManifest:manifestDigest(pub),operatingManifest:manifestDigest(next),package:sha(template)};
 const nextSource=template.replace('@SNAPSHOT_WIRED_RELEASE@',baseline.package);
 const input={version:376,editor:[fn('appsscript','JSON',next),fn('Code','SERVER_JS',old),fn('SnapshotMaintenanceOps','SERVER_JS',helper),...(extra?[fn('Unexpected','SERVER_JS','')]:[])],
  published:[fn('appsscript','JSON',pub),fn('Code','SERVER_JS',old)],source:nextSource,activeAppDataPointer:false,activeLegacyMode:'LEGACY'};
 return {input,baseline};
};
test('exact three-file operating HEAD and two-file published build can be staged without publishing helper',()=>{
 const {input,baseline}=fixtures();
 const stage=planOperatingAppDataStage(input,baseline);
 assert.equal(stage.forEditor.length,3);assert.equal(stage.forVersioned.length,2);
 assert.equal(stage.forVersioned[0].source,stage.forEditor[0].source);
 assert.equal(stage.forVersioned.some(f=>f.name==='SnapshotMaintenanceOps'),false);
 assert.equal(stage.forEditor[2].source,input.editor[2].source);
 assert.equal(stage.activatesStorage,false);assert.equal(stage.productionWrites,0);
});
test('unreviewed owner code / extra file / any manifest drift / active pointer are rejected',()=>{
 let {input,baseline}=fixtures();
 input.editor[2].source+='\nfunction notApproved() {}';
 assert.throws(()=>planOperatingAppDataStage(input,baseline),/UNREVIEWED_OWNER_SOURCE/);
 ({input,baseline}=fixtures({extra:true}));
 assert.throws(()=>planOperatingAppDataStage(input,baseline),/UNREVIEWED_FILE_SET/);
 ({input,baseline}=fixtures());
 input.editor[0].source='{}';
 assert.throws(()=>planOperatingAppDataStage(input,baseline),/MANIFEST_DRIFT/);
 ({input,baseline}=fixtures());
 input.activeAppDataPointer=true;
 assert.throws(()=>planOperatingAppDataStage(input,baseline),/LEGACY_ROUTE_NOT_VERIFIED/);
});
test('broader Drive access is rejected even after manifest is pinned by mistake',()=>{
 const {input,baseline}=fixtures({scope:'drive'});
 assert.throws(()=>planOperatingAppDataStage(input,baseline),/UNAPPROVED_OAUTH_SCOPE/);
});
test('different server byte after fingerprint is rejected',()=>{
 const {input,baseline}=fixtures();
 input.source+='\nfunction notApproved() {}';
 assert.throws(()=>planOperatingAppDataStage(input,baseline),/RUNTIME_FINGERPRINT_MISMATCH/);
});
