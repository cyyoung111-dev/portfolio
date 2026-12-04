// REVIEW ONLY. This source deliberately cannot be deployed under the pinned 9.320 release.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {CANDIDATE_BLOB,prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

const workerPattern=/^function _assessTradeSnapshotWorkerDate_\([^]*?^\}/m;
export function prepareWorkerNoopReview({baseline=prepareTradeSnapshotRelease().candidate}={}){
  assert.equal(gitBlob(baseline),CANDIDATE_BLOB,'exact reviewed 9.320 required');
  const worker=baseline.match(workerPattern)?.[0] ?? '';
  assert.equal(createHash('sha256').update(worker).digest('hex'),'88139059acc713974a02225bb751c4e74f46fdb9a988d40aa024fb0ae24eab21','review worker has drifted');
  const anchor="  if (beforeEmpty) return {state:'VALID'};\n  phase('DATE_REBUILD');";
  const replacement=`  if (beforeEmpty) return {state:'VALID'};
  // For an already-correct domestic close, preserve original provenance/timestamp
  // and avoid invoking the sheet-wide rebuild and its second expensive read.
  var verifiedDomesticNoop = before.status === 'VALID' &&
    Array.isArray(before.duplicateKeys) && before.duplicateKeys.length === 0 &&
    Array.isArray(before.sourceDataErrors) && before.sourceDataErrors.length === 0 &&
    Array.isArray(before.foreignFxStates) && before.foreignFxStates.length === 0 &&
    Array.isArray(before.storedRows) && Array.isArray(before.expectedRows) &&
    before.expectedRows.length > 0 && before.storedRows.length === before.expectedRows.length &&
    before.storedRowCount === before.storedRows.length && before.expectedRowCount === before.expectedRows.length;
  if (verifiedDomesticNoop) {
    var signatures = Object.create(null);
    var strictDomestic = function(row) {
      return Array.isArray(row) && _normalizeDate(row[0]) === target &&
        /^[0-9A-Z]{6}$/.test(String(row[1] || '')) && !_isFundCode(row[1]) &&
        ['KRX_CONFIRMED_CLOSE','NH_REGULAR_CLOSE'].indexOf(row[10]) !== -1 &&
        row.slice(3,10).length === 7 && row.slice(3,10).every(function(cell) {
          return typeof cell === 'number' && isFinite(cell);
        });
    };
    var validExpected = before.expectedRows.every(function(row) {
      if (!strictDomestic(row) || signatures[row[1]]) return false;
      signatures[row[1]] = _snapshotComparableSignature(row);
      return true;
    });
    if (validExpected && before.storedRows.every(function(row) {
      if (!strictDomestic(row) || signatures[row[1]] !== _snapshotComparableSignature(row)) return false;
      delete signatures[row[1]];
      return true;
    }) && Object.keys(signatures).length === 0) return {state:'VALID'};
  }
  phase('DATE_REBUILD');`;
  assert.equal(worker.split(anchor).length,2,'review anchor must be unique');
  const reviewedWorker=worker.replace(anchor,replacement);
  assert.equal(baseline.split(worker).length,2,'review function must be unique');
  const candidate=baseline.replace(worker,reviewedWorker);
  assert.notEqual(gitBlob(candidate),CANDIDATE_BLOB);
  new vm.Script(candidate,{filename:'snapshot-worker-noop.review.gs'});
  return {candidate, manifest:{reviewOnly:true,deploymentAuthorized:false, financialWrites:0,
    baselineBlob:CANDIDATE_BLOB, reviewBlob:gitBlob(candidate)}};
}
