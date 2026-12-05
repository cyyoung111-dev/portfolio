import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import YAML from 'yaml';
import {assertGasReleaseReady,assertIssue507ManualReleasePermission} from './deploy-gas.mjs';
import {assertPublishedReleaseFundNavSupport,supportsPublishedFundNavGasVersion} from './issue860-fund-nav-release-compat.mjs';
import {APPROVED_DIVIDEND_GAS} from './run-dividend-source-refresh.mjs';
import {readGas9298ReleaseProof} from './gas9298-release-readonly.mjs';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {prepareCloseQueueRelease,BASE_BLOB,CANDIDATE_BLOB} from './prepare-gas9319-close-queue-release.mjs';
const r=prepareCloseQueueRelease();
assert.equal(r.manifest.baselineBlob,BASE_BLOB);
assert.equal(r.manifest.candidateBlob,CANDIDATE_BLOB);
assert.equal(r.manifest.manualDeploymentAuthorized,false);
assert.throws(()=>prepareCloseQueueRelease({baseline:'modified'}),/predecessor bytes changed/);
assert.doesNotMatch(readFileSync('.github/workflows/gas-deploy.yml','utf8'),/9\.319|prepare-gas9319/);
assert.equal(assertGasReleaseReady(r.candidate),'9.319');
assert.throws(()=>assertGasReleaseReady(r.candidate+'\\n// drift'),/NOT_APPROVED/);
assert.deepEqual(assertPublishedReleaseFundNavSupport('9.319'),{version:'9.319',kb:true,hanwha:true,financialWrites:0});
assert.equal(supportsPublishedFundNavGasVersion('KB','9.322'),false);
assert.equal(supportsPublishedFundNavGasVersion('HANWHA','9.322'),false);
assert.equal(APPROVED_DIVIDEND_GAS.has('9.319'),true);
assert.equal(APPROVED_DIVIDEND_GAS.has('9.321'),false);
const env={version:'9.319',eventName:'workflow_dispatch',runAttempt:'1',
 workflowRef:'cyyoung111-dev/portfolio/.github/workflows/gas-9319-close-release.yml@refs/heads/main'};
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({...env,approved9319:true}));
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({...env,dryRun:true}));
for(const fail of [{},{approved9319:true,eventName:'workflow_run'},{approved9319:true,workflowRef:'different'},{approved9319:true,runAttempt:'2'},{dryRun:true,runAttempt:'2'}])
 assert.throws(()=>assertIssue507ManualReleasePermission({...env,...fail}),/GAS_9319_EXPLICIT_MANUAL_RELEASE_REQUIRED/);
const w=YAML.parse(readFileSync('.github/workflows/gas-9319-close-release.yml','utf8'));
assert.deepEqual(Object.keys(w.on),['workflow_dispatch']);
assert.deepEqual(w.on.workflow_dispatch.inputs.operation.options,['preflight-only','approved-publish']);
assert.equal(w.on.workflow_dispatch.inputs.operation.default,'preflight-only');
const j=w.jobs.release;
assert.equal(j.environment,'portfolio-production-gas');
assert.equal(j.concurrency.group,'gas-production-deploy');
assert.equal(j.concurrency['cancel-in-progress'],false);
assert.equal(j.needs,'verify');
assert.match(j.if,/github\.ref == 'refs\/heads\/main'/);
assert.match(j.if,/github\.run_attempt == 1/);
assert(j.steps.some(step=>step.run==='node scripts/issue507-deployment-inventory-readonly.mjs'));
const pre=j.steps.findIndex(step=>step.run==='node scripts/gas9298-release-readonly.mjs pre 9.319');
const pub=j.steps.findIndex(step=>step.env?.GAS_9319_RELEASE_APPROVAL==='true');
assert.equal(j.steps[pub].if,"inputs.operation == 'approved-publish'");
assert.match(j.steps[pub].env.GAS_9319_LIVE_PREFLIGHT_VERIFIED,/steps\.close_gate\.outputs\.verified/);
assert(pre>=0&&pub>pre);
const old=composeGas9318EsClockFormat();
const expectedPost='9.319',expectedPre='9.318';
for(const [mode,expected] of [['pre',expectedPre],['post',expectedPost]]){
 let versionRead='';
 await assert.rejects(readGas9298ReleaseProof({mode,candidateVersion:'9.319',
  readState:async v=>{versionRead=v;throw Error('test stop');},readHash:async()=>{throw Error('unexpected hash call');}}),/test stop/);
 assert.equal(versionRead,expected);
}
function funcMap(src){
 const starts=[...src.matchAll(/^function (\w+)\(/gm)];
 return new Map(starts.map((m)=>{const end=src.indexOf('\n}',m.index);return [m[1],src.slice(m.index,end+2)];}));
}
const a=funcMap(old.replaceAll('9.318','9.319')),b=funcMap(r.candidate);
assert.equal(a.size,b.size);
assert.deepEqual([...a].filter(([name,body])=>b.get(name)!==body).map(([name])=>name).sort(),
 ['_buildSnapshotRowsFromTradeAndPriceHistory','_getFundEvaluationAtDate','saveDailyPriceHistory'].sort());
const tests=spawnSync(process.execPath,['--test','scripts/test-gas-close-queue-checkpoint-preview.mjs'],{encoding:'utf8'});
process.stdout.write(tests.stdout||'');
assert.equal(tests.status,0,tests.stderr||'candidate tests failed');
console.log(JSON.stringify(r.manifest));
