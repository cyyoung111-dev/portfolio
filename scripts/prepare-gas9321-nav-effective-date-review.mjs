// Offline diagnostic review only. Not imported by the publisher or live preflight.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotSplitScheduledCandidate} from './prepare-snapshot-split-scheduled-candidate.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const BASE_BLOB='abe5d9968bc20f359eebf03b238befad0e22dd0f';
const REVIEW_BLOB='051ed68248f535eb8a31d7975580566a9f0107bb';
const BEFORE='sourceDate: best.sourceDate, carried: best.sourceDate < date };';
const AFTER='sourceDate: best.sourceDate, valueDate: best.valueDate, carried: best.sourceDate < date };';

function observer9321(){
  const observer=prepareSnapshotSplitScheduledCandidate().candidate;
  assert.equal((observer.match(/9\.320/g)||[]).length,15,'NAV diagnostic observer version drift');
  return observer.replaceAll('9.320','9.321');
}

export function prepareNavEffectiveDate9321Review({base=observer9321()}={}){
  assert.equal(gitBlob(base),BASE_BLOB,'exact preflight-reviewed observer is required');
  assert.equal(base.split(BEFORE).length,2,'single indexed NAV return anchor required');
  const candidate=base.replace(BEFORE,AFTER);
  assert.equal(gitBlob(candidate),REVIEW_BLOB,'exact diagnostic review output is required');
  new vm.Script(candidate,{filename:'nav-effective-date-9321-review.gs'});
  assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_(?:UNREVIEWED_VERSION|SOURCE_NOT_APPROVED)/);
  return {
    candidate,
    manifest:Object.freeze({kind:'NAV_EFFECTIVE_DATE_9321_OFFLINE_REVIEW',baseBlob:BASE_BLOB,
      candidateBlob:REVIEW_BLOB,reviewVersion:'9.321',publishAuthorized:false,
      activationAuthorized:false,liveCalls:0,gasWrites:0,financeWrites:0})
  };
}
