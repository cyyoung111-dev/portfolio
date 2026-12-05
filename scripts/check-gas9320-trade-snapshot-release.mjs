import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';
import {resumeClose} from './run-incomplete-close-resume.mjs';
import {readGas9298ReleaseProof} from './gas9298-release-readonly.mjs';
import YAML from 'yaml';
import {assertGasReleaseReady,assertIssue507ManualReleasePermission,assertTradeSnapshot9320LivePrerequisites} from './deploy-gas.mjs';
import {assessGas9295ReleaseState} from './issue734-gas9295-release-readonly.mjs';
import {supportsPublishedFundNavGasVersion} from './issue860-fund-nav-release-compat.mjs';
import {APPROVED_DIVIDEND_GAS} from './run-dividend-source-refresh.mjs';

const old=prepareCloseQueueRelease().candidate;
const {candidate,manifest}=prepareTradeSnapshotRelease();
assert.equal(assertGasReleaseReady(old),'9.319');
assert.throws(()=>prepareTradeSnapshotRelease({baseline:old+'\n// source drift'}),/exact published/);
assert.equal(manifest.deploymentAuthorized,false);
assert.equal(assertGasReleaseReady(candidate),'9.320');
assert.throws(()=>assertGasReleaseReady(candidate+'\n// drift'),/SOURCE_NOT_APPROVED/);
const explicit={version:'9.320',eventName:'workflow_dispatch',runAttempt:'1',
  workflowRef:'cyyoung111-dev/portfolio/.github/workflows/gas-9320-trade-snapshot-release.yml@refs/heads/main'};
for(const fields of [{},{approved9320:true,runAttempt:'2'},{approved9320:true,eventName:'workflow_run'},
  {approved9320:true,workflowRef:'other'},{diagnosticOnly:true,dryRun:true}]){
  assert.throws(()=>assertIssue507ManualReleasePermission({...explicit,...fields}),/9320_EXPLICIT_MANUAL/);
}
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({...explicit,dryRun:true}));
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({...explicit,approved9320:true}));
assert.doesNotThrow(()=>assertTradeSnapshot9320LivePrerequisites({publishedSource:old,headSource:old,liveVerified:true}));
for(const fields of [{liveVerified:false},{headSource:candidate},{publishedSource:old+'\n// drift'}]){
 assert.throws(()=>assertTradeSnapshot9320LivePrerequisites({
  publishedSource:old,headSource:old,liveVerified:true,...fields}),/9320_PUBLISHED_SOURCE_OR_IDLE_GATE/);
}
const w=YAML.parse(readFileSync('.github/workflows/gas-9320-trade-snapshot-release.yml','utf8'));
assert.deepEqual(Object.keys(w.on),['workflow_dispatch']);
assert.equal(w.on.workflow_dispatch.inputs.operation.default,'preflight-only');
assert.deepEqual(w.on.workflow_dispatch.inputs.operation.options,['preflight-only','approved-publish']);
const job=w.jobs.release;
assert.match(job.if,/github\.ref == 'refs\/heads\/main'.*github\.run_attempt == 1/);
assert.equal(job.environment,'portfolio-production-gas');
assert.equal(job.concurrency.group,'gas-production-deploy');
assert.equal(job.concurrency['cancel-in-progress'],false);
const pub=job.steps.findIndex(s=>s.env?.GAS_9320_RELEASE_APPROVAL==='true');
const proof=job.steps.findIndex(s=>s.run==='node scripts/gas9298-release-readonly.mjs pre 9.320');
assert(proof>=0&&pub>proof);
assert.equal(job.steps[pub].if,"inputs.operation == 'approved-publish'");
assert.match(job.steps[pub].env.GAS_9320_LIVE_PREFLIGHT_VERIFIED,/close_gate\.outputs\.verified/);
assert.doesNotMatch(readFileSync('.github/workflows/gas-deploy.yml','utf8'),/GAS_9320_TRADE_SNAPSHOT|approved-publish/);

const split=src=>[...src.matchAll(/^(?:async )?function (\w+)\(/gm)];
const blocks=src=>{
  const starts=split(src);
  return new Map(starts.map((match,index)=>[match[1],src.slice(match.index,starts[index+1]?.index??src.length)]));
};
const a=blocks(old.replaceAll('9.319','9.320')),b=blocks(candidate);
assert.deepEqual([...b.keys()].filter(n=>!a.has(n)),['_tradeLedgerRowsFingerprint_']);
assert.deepEqual([...a.keys()].filter(n=>!b.has(n)),[]);
assert.deepEqual([...a.keys()].filter(n=>a.get(n)!==b.get(n)).sort(),
  ['_tradeLedgerContentFingerprint_','handleSyncTrades'].sort());

const ledger={status:'ok',tradeLedgerProtocolVersion:2,trades:[],ledgerRevision:'a'.repeat(64)};
const gate={status:'ok',gasVersion:'9.319',writerGate:{
  mode:'OPEN',repairAuthorized:false,activeCount:0,activeOwners:[],expiredUnconfirmedCount:0,timeoutRetirementCandidates:0,
}};
const status={mode:'READ_ONLY',gasVersion:'9.319',gasVersionReady:true,triggerReady:true,
  tradeLedgerWriteUnverified:false,pendingTradeSnapshotRebuildFrom:'-',tradeSnapshotDeferredCount:0,
  pendingCount:0,close:{stage:'COMPLETE',fundState:'COMPLETE'},overallStatus:'NORMAL',
};
const assess=(extra={},gateOverride=gate)=>assessGas9295ReleaseState({
  ledger,gate:gateOverride,status:{...status,...extra},expectedVersion:'9.319',
});
assert.equal(assess().status,'VERIFIED');
assert.throws(()=>assess({pendingTradeSnapshotRebuildFrom:'2026-01-01'}),/AUTOMATION_STATUS_UNVERIFIED/);
assert.throws(()=>assess({pendingCount:1}),/PENDING_FINANCIAL_RECOVERY/);
assert.throws(()=>assess({tradeSnapshotDeferredCount:1}),/PENDING_FINANCIAL_RECOVERY/);
assert.throws(()=>assess({tradeLedgerWriteUnverified:true}),/AUTOMATION_STATUS_UNVERIFIED/);
assert.throws(()=>assess({close:{stage:'PRICE'}}),/CLOSE_OR_WORKER_ACTIVE/);
assert.throws(()=>assess({gasVersion:'9.318'}),/VERSION_MISMATCH/);
assert.throws(()=>assess({}, {...gate,writerGate:{...gate.writerGate,activeCount:1,activeOwners:[{}]}}),/WRITER_ACTIVE/);

const web=readFileSync('src/web/features/settings/settings_fetch.js','utf8');
const compat=web.match(/const COMPATIBLE_GAS_VERSIONS = Object.freeze\(\[([^\]]+)\]/)?.[1];
assert(compat?.includes("'9.319'")&&compat.includes("'9.320'")&&compat.includes("'9.321'")&&!compat.includes("'9.322'"));
for(const kind of ['KB','HANWHA']){
  assert(supportsPublishedFundNavGasVersion(kind,'9.319'));
  assert(supportsPublishedFundNavGasVersion(kind,'9.320'));
  assert(supportsPublishedFundNavGasVersion(kind,'9.321'));
  assert(!supportsPublishedFundNavGasVersion(kind,'9.322'));
}
assert(APPROVED_DIVIDEND_GAS.has('9.319')&&APPROVED_DIVIDEND_GAS.has('9.320')&&APPROVED_DIVIDEND_GAS.has('9.321')&&!APPROVED_DIVIDEND_GAS.has('9.322'));
for(const [mode,version] of [['pre','9.319'],['post','9.320']]){
  let requestedVersion;
  await assert.rejects(readGas9298ReleaseProof({mode,candidateVersion:'9.320',
    readState:async v=>{requestedVersion=v;throw Error('stop after selected version');},
    readHash:async()=>assert.fail('readHash must not run without verified gate')}),/stop after selected version/);
  assert.equal(requestedVersion,version);
}
const postStatus={...status,gasVersion:'9.320'};
const postGate={...gate,gasVersion:'9.320'};
assert.equal(assessGas9295ReleaseState({ledger,gate:postGate,status:postStatus,expectedVersion:'9.320'}).status,'VERIFIED');
assert.throws(()=>assessGas9295ReleaseState({ledger,gate:postGate,
  status:{...postStatus,pendingTradeSnapshotRebuildFrom:'2026-01-02'},expectedVersion:'9.320'}),/AUTOMATION_STATUS_UNVERIFIED/);
const statusReader=async()=>({gasVersion:'9.320',close:{
  state:'COMPLETE',stage:'COMPLETE',priceOk:true,fundOk:true,runDate:'2026-12-04',fundAttemptDate:'2026-12-04',
  fundErrorPresent:false,fundWarningPresent:false,
}});
const closeArgs={url:'https://script.google.com/macros/s/TEST/exec',token:'FIXTURE_TOKEN',
  fetchImpl:async()=>assert.fail('9.320 status-only path must never call a replay'),statusReader};
const closeResult=await resumeClose({...closeArgs,readOnly:true});
assert.equal(closeResult.closeMarkerComplete,true);
assert.equal(closeResult.priceReplayAllowed,false);
assert.equal(closeResult.navReplayAllowed,false);
await assert.rejects(()=>resumeClose(closeArgs),/RESUME_VERSION/);
process.stdout.write(execFileSync(process.execPath,[
  'scripts/check-trade-snapshot-source-proof-preview.mjs','--release-9320',
],{encoding:'utf8'}));
console.log('정확한 9.320 소스·변경 범위·기존 배포 차단·NAV/배당/웹 호환 검증 통과');
