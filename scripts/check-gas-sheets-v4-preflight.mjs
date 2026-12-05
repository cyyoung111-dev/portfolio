import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {matchesSheetsV4Preflight} from './gas-sheets-v4-preflight.mjs';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';

const hash = s => createHash('sha256').update(s).digest('hex');
const json = JSON.stringify;
const scriptId = 'fictional-test-project', deploymentId = 'fictional-test-deployment';
const old = {timeZone:'Asia/Seoul', runtimeVersion:'V8', dependencies:{}, webapp:{access:'MYSELF'}};
const added = {...old, dependencies:{enabledAdvancedServices:[{userSymbol:'Sheets', serviceId:'sheets', version:'v4'}]}};
const pin = {project:hash(scriptId), version:376,
  published:fingerprintCanonicalManifest(json(old)), head:fingerprintCanonicalManifest(json(added))};
const input = {
  dryRun:true, releaseVersion:'9.320', event:'workflow_dispatch', runAttempt:'1', releaseApproval:'false',
  workflowRef:'cyyoung111-dev/portfolio/.github/workflows/gas-9320-trade-snapshot-release.yml@refs/heads/main',
  scriptId, deploymentId, publishedSource:json(old), headSource:json(added),
  deployment:{deploymentId,deploymentConfig:{scriptId,versionNumber:376,manifestFileName:'appsscript'}},
};
let checks=0;
function expect(value, expected, usePin=pin) { assert.equal(matchesSheetsV4Preflight(value,usePin),expected); checks++; }
expect(input,true);
expect({...input,headSource:JSON.stringify(added,null,2)},true);
expect(input,false,{...pin,head:'0'.repeat(64)});
assert.equal(matchesSheetsV4Preflight(input),false); checks++;
for (const override of [
  {dryRun:false},{dryRun:'true'},{releaseVersion:'9.321'},{event:'push'},{runAttempt:'2'},
  {releaseApproval:'true'},{releaseApproval:undefined},{workflowRef:input.workflowRef.replace('/main','/draft')},
  {workflowRef:undefined},{scriptId:'other-project'},{deploymentId:'other-deployment'},
  {deployment:{...input.deployment,deploymentConfig:{...input.deployment.deploymentConfig,versionNumber:377}}},
  {deployment:{...input.deployment,deploymentConfig:{...input.deployment.deploymentConfig,scriptId:'other-project'}}},
  {deployment:{...input.deployment,deploymentConfig:{...input.deployment.deploymentConfig,manifestFileName:'other'}}},
  {headSource:json({...added,runtimeVersion:'ES5'})},
  {headSource:json({...added,oauthScopes:['changed']})},
  {headSource:json({...added,webapp:{access:'ANYONE'}})},
  {headSource:json({...added,dependencies:{enabledAdvancedServices:[{userSymbol:'Sheets',serviceId:'sheets',version:'v3'}]}})},
  {publishedSource:json({...old,timeZone:'UTC'})},
  {headSource:json(old)},
  {headSource:json(added).replace('{','{"timeZone":"Asia/Seoul",')},
]) expect({...input,...override},false);
// Even a matched hash pair cannot admit a different operation.
const unrelated = json({...added,timeZone:'UTC'});
expect({...input,headSource:unrelated},false,{...pin,head:fingerprintCanonicalManifest(unrelated)});

const deploy = readFileSync(new URL('./deploy-gas.mjs',import.meta.url),'utf8');
const workflow = readFileSync(new URL('../.github/workflows/gas-9320-trade-snapshot-release.yml',import.meta.url),'utf8');
assert.equal(deploy.split('!matchesSheetsV4Preflight({').length,2);
assert.match(deploy,/catch \(error\) \{\n      \/\/ This read-only result[^\n]+\n      if \(!dryRun \|\| !String\(error\?\.message\)\.startsWith\('GAS_PROJECT_MANIFEST_DRIFT:'\)/);
assert.ok(deploy.indexOf('GAS_SHEETS_V4_PINNED_MANIFEST_VERIFIED_READ_ONLY')<deploy.indexOf('const candidateFiles=buildUpdatedFiles(currentContent.files'));
assert.ok(deploy.indexOf('if (dryRun) {\n    console.log(\'dry-run 완료')<deploy.indexOf('const candidateFiles=buildUpdatedFiles(currentContent.files'));
assert.match(deploy,/assertGasCreatedVersionReady\(createdVersionContent\.files, target\.name, source, deployedContent\.files\)/);
assert.match(workflow,/if: inputs\.operation == 'preflight-only'\s+env:\s+GAS_DEPLOY_DRY_RUN: 'true'\s+GAS_9320_TRADE_SNAPSHOT: 'true'\s+GAS_9320_RELEASE_APPROVAL: 'false'/);
assert.match(workflow,/if: inputs\.operation == 'approved-publish'\s+env:\s+GAS_DEPLOY_DRY_RUN: 'false'\s+GAS_9320_TRADE_SNAPSHOT: 'true'\s+GAS_9320_RELEASE_APPROVAL: 'true'/);
console.log(JSON.stringify({sheetsV4PreflightChecks:checks,guardAndWorkflowWiringChecks:7,liveCalls:0,publishGuardUnchanged:true}));
