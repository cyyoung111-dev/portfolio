import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareNavEffectiveDate9321Review} from './prepare-gas9321-nav-effective-date-review.mjs';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {inspectManifestPair} from './gas-manifest-pair-readonly.mjs';
import {assertReadOnlyDispatch,inspect1551Project,prepare1551ReadOnlyEvidence} from './gas-1551-release-preflight-readonly.mjs';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';
const {report}=prepare1551ReadOnlyEvidence();
assert.equal(report.navContractsChecked,8);
assert.equal(report.navSourceContractsUnchanged,true);
assert.deepEqual(report.navPolicy,{kb:true,hanwha:true});
assert.equal(report.liveNavBehaviorVerified,false);
assert.equal(report.publishAuthorized,false);
assert.equal(report.releaseReady,false);
assert.throws(()=>prepare1551ReadOnlyEvidence({baseline:'unreviewed'}));
assert.throws(()=>prepare1551ReadOnlyEvidence({observer:'unreviewed'}));
const env={GITHUB_REPOSITORY:'cyyoung111-dev/portfolio',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',
 GITHUB_RUN_ATTEMPT:'1',GITHUB_WORKFLOW_REF:'cyyoung111-dev/portfolio/.github/workflows/gas-1551-release-preflight-readonly.yml@refs/heads/main'};
assert.doesNotThrow(()=>assertReadOnlyDispatch(env));
for(const k of Object.keys(env))assert.throws(()=>assertReadOnlyDispatch({...env,[k]:'BAD'}),/READ_ONLY_DISPATCH_REQUIRED/);
const scriptId='syntheticProjectId123',deploymentId='syntheticDeploymentId123';
const a=JSON.stringify({timeZone:'Asia/Seoul',runtimeVersion:'V8'});
const b=JSON.stringify({timeZone:'Asia/Seoul',runtimeVersion:'V8',dependencies:{enabledAdvancedServices:[{userSymbol:'Sheets',serviceId:'sheets',version:'v4'}]}});
const syntheticSource='function harmless(){}';
const pin={publishedVersion:376,serverName:'Code',serverSha256:createHash('sha256').update(syntheticSource).digest('hex'),
 publishedManifestSha256:fingerprintCanonicalManifest(a),headManifestSha256:fingerprintCanonicalManifest(b)};
function fixture(mode){
 const calls=[];let deploymentReads=0, headReads=0;
 const fetchImpl=async(raw,opts)=>{
   const u=new URL(raw);assert.equal(u.origin,'https://script.googleapis.com');
   assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');calls.push(u.pathname);
   const deployment=u.pathname.endsWith('/deployments/'+deploymentId);
   if(deployment){
    deploymentReads++;
    return {ok:true,json:async()=>({deploymentId,entryPoints:[{entryPointType:'WEB_APP',webApp:{url:
     'https://script.google.com/macros/s/'+(mode==='wrongWebApp'?'wrong':deploymentId)+'/exec'}}],
     deploymentConfig:{scriptId,manifestFileName:'appsscript',versionNumber: mode==='versionChanged'&&deploymentReads===2?377:376}})};
   }
   assert.ok(u.pathname.endsWith('/content'));
   const published=u.searchParams.has('versionNumber');
   if(!published)headReads++;
   return {ok:true,json:async()=>({scriptId,files:[
    {name:'appsscript',type:'JSON',source:published||mode==='manifestDrift'?a:mode==='headMoved'&&headReads===2?b+' ':b},
    {name:mode==='wrongServer'?'Other':'Code',type:'SERVER_JS',source:mode==='sourceDrift'?syntheticSource+' ':syntheticSource},
    ...(mode==='extraFile'?[{name:'extra',type:'SERVER_JS',source:''}]:[]),
   ]})};
 };
 return {calls,fetchImpl};
}
const good=fixture();
const out=await inspectManifestPair({scriptId,deploymentId,accessToken:'fixture-secret',fetchImpl:good.fetchImpl,expectedPair:pin});
assert.equal(out.status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY');
assert.equal(out.verifiedStablePair,true);
assert.equal(out.deployAuthorized,false);
assert.equal(good.calls.length,5);
let tests=16;
for(const [mode,reason] of Object.entries({wrongWebApp:'PUBLISHED_WEBAPP_UNVERIFIED',versionChanged:'PUBLISHED_VERSION_PIN_MISMATCH',
 manifestDrift:'MANIFEST_PAIR_PIN_MISMATCH',headMoved:'SOURCE_MOVED_DURING_READ',wrongServer:'SERVER_SOURCE_PIN_MISMATCH',
 sourceDrift:'SERVER_SOURCE_PIN_MISMATCH',extraFile:'PROJECT_FILE_SCOPE_UNVERIFIED'})){
 const f=fixture(mode);
 const r=await inspectManifestPair({scriptId,deploymentId,accessToken:'fixture-secret',fetchImpl:f.fetchImpl,expectedPair:pin});
 assert.equal(r.status,'BLOCKED');assert.equal(r.reason,reason);assert.equal(r.deployAuthorized,false);
 assert(!JSON.stringify(r).includes('fixture-secret'));tests++;
}
const wrong=await inspect1551Project({scriptId,deploymentId,fetchImpl:()=>assert.fail('no project GET for the wrong identity')});
assert.equal(wrong.reason,'PROJECT_IDENTITY_UNVERIFIED');assert.equal(wrong.publishAuthorized,false);tests++;
assert.equal(existsSync('.github/workflows/gas-1551-release-preflight-readonly.yml'),false);
const retired=spawnSync(process.execPath,['scripts/gas-1551-release-preflight-readonly.mjs','--read-project'],{encoding:'utf8'});
assert.equal(retired.status,2);
assert.equal(retired.stderr.trim(),'RETIRED_LEGACY_RELEASE_PREFLIGHT');tests++;
console.log(JSON.stringify({offlineCases:tests,navContracts:report.navContractsChecked,liveCalls:0,publishAuthorized:false}));

// Verify the offline-only NAV provenance delta on the same pinned observer.
const navReview=prepareNavEffectiveDate9321Review();
assert.equal(navReview.manifest.baseBlob,report.exactCandidate);
assert.equal(navReview.manifest.publishAuthorized,false);
assert.equal(navReview.manifest.activationAuthorized,false);
assert.equal(navReview.manifest.liveCalls,0);
assert.throws(()=>prepareNavEffectiveDate9321Review({base:navReview.candidate}),/exact preflight-reviewed observer/);
const extractNav=(src,name)=>{
 const start=src.indexOf('function '+name+'(');
 assert.ok(start>=0,name);
 const end=src.indexOf('\n}',start);
 assert.ok(end>start,name);
 return src.slice(start,end+2);
};
const navContext=vm.createContext({_fundUnitsAtDate:()=>({units:1000,provider:'fixture'})});
vm.runInContext(extractNav(navReview.candidate,'_indexedFundEvaluation'),navContext);
const navIndex={metrics:{fundNavLookupCount:0},fundNavConflictsByCode:{},fundNavSeriesByCode:{F00001:[
 {nav:12000,sourceDate:'2026-01-06',valueDate:'2026-01-07',provider:'fixture'},
 {nav:12500,sourceDate:'2026-01-08',valueDate:'2026-01-09',provider:'fixture'}
]}};
const selected=navContext._indexedFundEvaluation(navIndex,'F00001','2026-01-08');
assert.equal(selected.sourceDate,'2026-01-06');
assert.equal(selected.valueDate,'2026-01-07');
assert.equal(selected.evalAmt,12000);
assert.equal(selected.carried,true);
const effective=navContext._indexedFundEvaluation(navIndex,'F00001','2026-01-09');
assert.equal(effective.valueDate,'2026-01-09');
assert.equal(effective.evalAmt,12500);
assert.equal(navContext._indexedFundEvaluation(navIndex,'F00001','2026-01-05'),null);
assert.match(extractNav(navReview.candidate,'diagnoseSnapshotIntegrity'),
 /valueDate: fundEvaluation \? fundEvaluation\.valueDate : ''/);
console.log(JSON.stringify({navEffectiveDateReview:'PASS',liveCalls:0,publishAuthorized:false}));
