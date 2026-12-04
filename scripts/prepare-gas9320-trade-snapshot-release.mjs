// Immutable offline candidate. This must not open a deployment or write path.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {CANDIDATE_BLOB as BASE_BLOB,gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareTradeSnapshotSourceProofPreview} from './prepare-trade-snapshot-source-proof-preview.mjs';

export const CANDIDATE_BLOB='b8fb57d5abfdb2adf39bb2b330a1d770d35d5c3e';
export function prepareTradeSnapshotRelease({baseline=prepareCloseQueueRelease().candidate}={}){
  assert.equal(gitBlob(baseline),BASE_BLOB,'exact published 9.319 predecessor required');
  const {source}=prepareTradeSnapshotSourceProofPreview({baseline});
  assert.equal([...source.matchAll(/9\.319/g)].length,15,'version-label anchors changed');
  const candidate=source.replaceAll('9.319','9.320');
  assert.equal(gitBlob(candidate),CANDIDATE_BLOB,'exact 9.320 candidate bytes required');
  new vm.Script(candidate,{filename:'apps_script.9.320.candidate.gs'});
  return {candidate,manifest:Object.freeze({
    kind:'TRADE_SNAPSHOT_RELEASE_CANDIDATE',baselineVersion:'9.319',baselineBlob:BASE_BLOB,
    candidateVersion:'9.320',candidateBlob:CANDIDATE_BLOB,
    candidateSha256:createHash('sha256').update(candidate,'utf8').digest('hex'),
    existingRecoveryMarkersMustRemain:true,requiresFreshLivePreflight:true,deploymentAuthorized:false,
    liveCalls:0,financialWrites:0,gasDeployments:0,
  })};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(prepareTradeSnapshotRelease().manifest,null,2));
