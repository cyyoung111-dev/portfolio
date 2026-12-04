import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';
import {resumeClose} from './run-incomplete-close-resume.mjs';
import {readGas9298ReleaseProof} from './gas9298-release-readonly.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';
import {assessGas9295ReleaseState} from './issue734-gas9295-release-readonly.mjs';
import {supportsPublishedFundNavGasVersion} from './issue860-fund-nav-release-compat.mjs';
import {APPROVED_DIVIDEND_GAS} from './run-dividend-source-refresh.mjs';

const old=prepareCloseQueueRelease().candidate;
const {candidate,manifest}=prepareTradeSnapshotRelease();
assert.equal(assertGasReleaseReady(old),'9.319');
assert.throws(()=>prepareTradeSnapshotRelease({baseline:old+'\n// source drift'}),/exact published/);
assert.equal(manifest.deploymentAuthorized,false);
assert.throws(()=>assertGasReleaseReady(candidate),/UNREVIEWED_VERSION: 9\.320/);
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
assert(compat?.includes("'9.319'")&&compat.includes("'9.320'")&&!compat.includes("'9.321'"));
for(const kind of ['KB','HANWHA']){
  assert(supportsPublishedFundNavGasVersion(kind,'9.319'));
  assert(supportsPublishedFundNavGasVersion(kind,'9.320'));
  assert(!supportsPublishedFundNavGasVersion(kind,'9.321'));
}
assert(APPROVED_DIVIDEND_GAS.has('9.319')&&APPROVED_DIVIDEND_GAS.has('9.320')&&!APPROVED_DIVIDEND_GAS.has('9.321'));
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
